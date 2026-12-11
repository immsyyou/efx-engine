/**
 * EFX 0.2.0-fidele — Module 2, prétraitement et normalisation
 * (texte 2025 : p4:10-11 « filters noise, aligns timestamps, normalizes signal
 * ranges, aggregates data over a sliding window » ; rev. 1(b) p4:28 ; rev. 9 p5:4-5
 * « aggregation window W seconds uses exponential moving average smoothing »).
 *
 * Pour chaque signal et chaque instant de décision t :
 *  1. normalisation min-max sur la plage déclarée (sens appliqué), ou écart à la
 *     ligne de base de session (option documentée) ;
 *  2. filtrage du bruit : non finis et hors plage déjà rejetés au module 1 (comptés
 *     comme artefacts) ; filtre de Hampel sur la fenêtre (valeurs aberrantes
 *     remplacées par la médiane) ;
 *  3. fenêtre W en MILLISECONDES : agrégation temporelle réelle sur [t−W, t]
 *     (moyenne, pondérée par la confiance déclarée, des échantillons filtrés horodatés
 *     dans la fenêtre) ;
 *  4. alignement temporel sur t : sans échantillon dans la fenêtre, échantillon-et-
 *     maintien du dernier échantillon si son ancienneté ≤ max(maxAgeMs, 2 périodes
 *     attendues), sinon absent ;
 *  5. lissage EMA (α par décision) de la valeur agrégée ;
 *  6. confiance du signal = déclarée (dernier échantillon) × fraîcheur × couverture
 *     × qualité (1 − part d'artefacts).
 *
 * Déterministe : ne lit aucune horloge ; t est fourni par l'appelant.
 */

import type { Modality } from "../types.js";
import type { AcceptedSample, Rejection } from "./acquisition.js";
import type { EngineProfile, SignalSpec } from "./profile.js";
import type { SignalRegistry } from "./acquisition.js";

export interface SignalState {
  key: string;
  modality: Modality;
  feature: string;
  unit: string;
  /** Dernière valeur brute utilisée (unité du registre), null si absent. */
  lastRaw: number | null;
  /** Échantillons dans [t−W, t]. */
  nWindow: number;
  /** true : aucun échantillon dans la fenêtre, dernier échantillon maintenu. */
  held: boolean;
  /** Ancienneté (ms) de l'échantillon le plus récent utilisé, null si absent. */
  ageMs: number | null;
  /** Moyenne normalisée [0,1] sur la fenêtre après Hampel (ou valeur maintenue). */
  aggregated: number | null;
  /** Valeur lissée EMA, null si absent. */
  smoothed: number | null;
  /** Artefacts : Hampel + rejets hors plage dans la fenêtre. */
  artefacts: number;
  /** Cadence mesurée sur la fenêtre (Hz). */
  measuredHz: number;
  expectedHz: number;
  rateOk: boolean;
  baseline: number | null;
  confidence: { declared: number; freshness: number; coverage: number; quality: number; signal: number };
  present: boolean;
}

interface KeyBuffer {
  spec: SignalSpec;
  samples: AcceptedSample[]; // triés par ts croissant
  artefactTs: number[]; // rejets hors plage (horodatés)
  baselineAcc: number[];
  baseline: number | null;
  ema: number | null;
  everSeen: boolean;
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

/** Normalisation d'une valeur brute selon le registre (exportée pour les tests). */
export function normalizeValue(spec: SignalSpec, raw: number, baseline: number | null = null): number {
  const [lo, hi] = spec.normRange ?? spec.physical;
  if (baseline !== null) {
    // Option « ligne de base de session » : seul l'écart au repos (dans le sens de la
    // charge) compte, rapporté à l'étendue de la plage de normalisation.
    return clamp01((spec.direction * (raw - baseline)) / (hi - lo));
  }
  const n = clamp01((raw - lo) / (hi - lo));
  return spec.direction === 1 ? n : 1 - n;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** Filtre de Hampel : remplace les valeurs à plus de k·1,4826·MAD de la médiane. */
export function hampel(values: number[], k: number, minSamples: number): { filtered: number[]; outliers: number } {
  if (values.length < minSamples) return { filtered: [...values], outliers: 0 };
  const med = median(values);
  const mad = median(values.map((v) => Math.abs(v - med)));
  if (mad === 0) return { filtered: [...values], outliers: 0 }; // dispersion nulle : pas de détection
  const lim = k * 1.4826 * mad;
  let outliers = 0;
  const filtered = values.map((v) => {
    if (Math.abs(v - med) > lim) { outliers++; return med; }
    return v;
  });
  return { filtered, outliers };
}

export class Preprocessor2 {
  private readonly buffers = new Map<string, KeyBuffer>();
  constructor(private readonly profile: EngineProfile, private readonly registry: SignalRegistry) {}

  ingest(accepted: readonly AcceptedSample[], rejected: readonly Rejection[]): void {
    for (const s of accepted) {
      const b = this.buffer(s.key);
      if (!b) continue;
      // insertion triée (les flux peuvent arriver désordonnés) ; même ts : le dernier remplace
      const arr = b.samples;
      let i = arr.length;
      while (i > 0 && arr[i - 1]!.ts_ms > s.ts_ms) i--;
      if (i > 0 && arr[i - 1]!.ts_ms === s.ts_ms) arr[i - 1] = s;
      else arr.splice(i, 0, s);
      b.everSeen = true;
      if (b.baseline === null && this.profile.preprocessing.normalization === "session-baseline") {
        b.baselineAcc.push(s.raw);
        if (b.baselineAcc.length >= this.profile.preprocessing.baselineSamples) {
          b.baseline = b.baselineAcc.reduce((x, y) => x + y, 0) / b.baselineAcc.length;
        }
      }
    }
    for (const r of rejected) {
      if (r.reason === "out-of-physical-range" && r.ts_ms !== null) {
        const b = this.buffer(r.key);
        if (b) b.artefactTs.push(r.ts_ms);
      }
    }
  }

  private buffer(key: string): KeyBuffer | undefined {
    let b = this.buffers.get(key);
    if (!b) {
      const spec = this.registry.get(key);
      if (!spec) return undefined;
      b = { spec, samples: [], artefactTs: [], baselineAcc: [], baseline: null, ema: null, everSeen: false };
      this.buffers.set(key, b);
    }
    return b;
  }

  /** Clés vues au moins une fois dans la session (triées). */
  seenKeys(): string[] {
    return [...this.buffers.entries()].filter(([, b]) => b.everSeen).map(([k]) => k).sort();
  }

  /** Calcule l'état aligné de chaque signal connu à l'instant t, puis élague. */
  alignAt(t: number): SignalState[] {
    const pp = this.profile.preprocessing;
    const W = pp.W_ms;
    const out: SignalState[] = [];
    for (const key of [...this.buffers.keys()].sort()) {
      const b = this.buffers.get(key)!;
      const spec = b.spec;
      const hz = spec.expectedHz ?? this.profile.acquisition.F_hz;
      const period = 1000 / hz;
      // maintien borné : max(maxAgeMs, 2 périodes attendues) — un flux lent (contexte à
      // 0,2 Hz) n'est pas déclaré absent entre deux échantillons normaux.
      const holdLimit = Math.max(pp.maxAgeMs, 2 * period);
      const inWin = b.samples.filter((s) => s.ts_ms >= t - W && s.ts_ms <= t);
      const artefactsRange = b.artefactTs.filter((x) => x >= t - W && x <= t).length;
      const baseline = pp.normalization === "session-baseline" ? b.baseline : null;
      let aggregated: number | null = null;
      let held = false;
      let ageMs: number | null = null;
      let lastRaw: number | null = null;
      let outliers = 0;
      let declared = 0;
      let nUsed = 0;
      if (inWin.length > 0) {
        const norm = inWin.map((s) => normalizeValue(spec, s.raw, baseline));
        const h = hampel(norm, pp.hampelK, pp.hampelMinSamples);
        outliers = h.outliers;
        // moyenne pondérée par la confiance déclarée de chaque échantillon
        const sc = inWin.reduce((x, s) => x + s.declaredConfidence, 0);
        aggregated = sc > 0
          ? h.filtered.reduce((x, v, i) => x + v * inWin[i]!.declaredConfidence, 0) / sc
          : h.filtered.reduce((x, y) => x + y, 0) / h.filtered.length;
        const last = inWin[inWin.length - 1]!;
        ageMs = t - last.ts_ms;
        lastRaw = last.raw;
        // confiance déclarée = état ACTUEL de la source (dernier échantillon) :
        // un capteur qui signale une perte (confiance 0) est pris en compte au même tick
        declared = last.declaredConfidence;
        nUsed = inWin.length;
      } else {
        // alignement : échantillon-et-maintien borné par maxAgeMs
        let last: AcceptedSample | undefined;
        for (let i = b.samples.length - 1; i >= 0; i--) if (b.samples[i]!.ts_ms <= t) { last = b.samples[i]; break; }
        if (last && t - last.ts_ms <= holdLimit) {
          aggregated = normalizeValue(spec, last.raw, baseline);
          held = true;
          ageMs = t - last.ts_ms;
          lastRaw = last.raw;
          declared = last.declaredConfidence;
          nUsed = 1;
        }
      }
      const present = aggregated !== null;
      let smoothed: number | null = null;
      if (present) {
        b.ema = b.ema === null ? aggregated! : pp.alpha * aggregated! + (1 - pp.alpha) * b.ema;
        smoothed = b.ema;
      } else {
        b.ema = null; // le signal a disparu : l'EMA repart de zéro à son retour
      }
      // fraîcheur : 1 tant que l'ancienneté ≤ une période attendue, puis décroissance
      // linéaire jusqu'à 0 à la limite de maintien.
      let freshness = 0;
      if (ageMs !== null) freshness = ageMs <= period ? 1 : clamp01(1 - (ageMs - period) / (holdLimit - period));
      const expectedN = Math.max(1, (hz * W) / 1000);
      const coverage = present ? Math.min(1, nUsed / expectedN) : 0;
      const totalForQuality = inWin.length + artefactsRange;
      const artefacts = outliers + artefactsRange;
      const quality = totalForQuality === 0 ? (present ? 1 : 0) : clamp01(1 - artefacts / totalForQuality);
      const signal = present ? declared * freshness * coverage * quality : 0;
      const measuredHz = inWin.length / (W / 1000);
      out.push({
        key, modality: spec.modality, feature: spec.feature, unit: spec.unit, lastRaw, nWindow: inWin.length, held, ageMs,
        aggregated, smoothed, artefacts, measuredHz, expectedHz: hz, rateOk: measuredHz >= hz, baseline,
        confidence: { declared, freshness, coverage, quality, signal }, present,
      });
      // élagage : un échantillon antérieur à t − max(W, limite de maintien) ne peut plus
      // servir (les instants de décision sont non décroissants).
      const keep = t - Math.max(W, holdLimit);
      b.samples = b.samples.filter((s) => s.ts_ms >= keep);
      b.artefactTs = b.artefactTs.filter((x) => x >= keep);
    }
    return out;
  }

  reset(): void { this.buffers.clear(); }
}
