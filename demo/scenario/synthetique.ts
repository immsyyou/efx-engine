/**
 * GÉNÉRATEUR DE SIGNAUX SYNTHÉTIQUES — démonstration EFX 0.2.0-fidele.
 *
 * CE N'EST PAS UN COMPOSANT DU MOTEUR ET CE NE SONT PAS DES DONNÉES RÉELLES.
 * Il simule des capteurs à cadences différentes, en unités physiques brutes,
 * pilotés par une « difficulté » d ∈ [0,1], avec bruit pseudo-aléatoire
 * déterministe (graine). Aucun capteur réel, aucune personne réelle.
 */

import type { Modality, RawSignal } from "../../src/types.js";

export interface StreamSpec {
  modality: Modality;
  name: string;
  periodMs: number;
  phaseMs: number;
  /** Valeur brute en fonction de la difficulté d. */
  value: (d: number, noise: () => number) => number;
}

export interface ModalityControl {
  /** Confiance déclarée par la source simulée, [0,1]. */
  confidence: number;
  /** false : capteur débranché. */
  connected: boolean;
  /** Si true, au débranchement la source émet un dernier échantillon de confiance 0 (perte signalée). */
  signalLoss: boolean;
}

export type Controls = Record<Modality, ModalityControl>;

export const defaultControls = (): Controls => ({
  ui: { confidence: 1, connected: true, signalLoss: true },
  bio: { confidence: 1, connected: true, signalLoss: true },
  context: { confidence: 1, connected: true, signalLoss: true },
});

/** PRNG mulberry32 (déterministe). */
export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (x: number, d = 3) => Math.round(x * 10 ** d) / 10 ** d;

/** Flux synthétiques différenciés (cadences, phases, unités, bruits distincts). */
export const STREAMS: readonly StreamSpec[] = [
  // UI — télémétrie agrégée à 1 Hz, phases décalées
  { modality: "ui", name: "error_rate", periodMs: 1000, phaseMs: 0, value: (d, n) => Math.min(1, Math.max(0, 0.03 + 0.8 * d + 0.05 * n())) },
  { modality: "ui", name: "input_hesitation_ms", periodMs: 1000, phaseMs: 300, value: (d, n) => Math.max(0, 450 + 3600 * d + 300 * n()) },
  { modality: "ui", name: "dwell_time_s", periodMs: 1000, phaseMs: 650, value: (d, n) => Math.max(0, 3 + 26 * d + 1.5 * n()) },
  // BIO — capteurs physiologiques, cadences différentes
  { modality: "bio", name: "heart_rate_bpm", periodMs: 250, phaseMs: 40, value: (d, n) => 66 + 80 * d + 3 * n() },
  { modality: "bio", name: "gsr_us", periodMs: 500, phaseMs: 120, value: (d, n) => Math.max(0.2, 2 + 17 * d + 0.7 * n()) },
  { modality: "bio", name: "eye_blink_per_min", periodMs: 1000, phaseMs: 470, value: (d, n) => Math.max(0, 11 + 28 * d + 1.5 * n()) },
  { modality: "bio", name: "hrv_rmssd_ms", periodMs: 1000, phaseMs: 820, value: (d, n) => Math.max(2, 72 - 62 * d + 3 * n()) },
  // CONTEXTE — déclaré par l'hôte, lent (0,2 Hz)
  { modality: "context", name: "task_load", periodMs: 5000, phaseMs: 900, value: (d, n) => Math.min(1, Math.max(0, 0.25 + 0.7 * d + 0.03 * n())) },
  { modality: "context", name: "time_pressure", periodMs: 5000, phaseMs: 2900, value: (d, n) => Math.min(1, Math.max(0, 0.2 + 0.75 * d + 0.03 * n())) },
];

export class SyntheticSensors {
  private readonly rnd: () => number;
  private readonly wasConnected: Record<Modality, boolean> = { ui: true, bio: true, context: true };
  private readonly injected: RawSignal[] = [];
  constructor(seed: number, private readonly streams: readonly StreamSpec[] = STREAMS) {
    this.rnd = prng(seed);
  }

  /** Bruit centré dans [-1, 1]. */
  private noise = (): number => this.rnd() * 2 - 1;

  /** Injecte un échantillon ponctuel (artefact, valeur hors plage…) émis au prochain appel couvrant ts. */
  inject(s: RawSignal & { ts_ms: number }): void { this.injected.push(s); }

  /**
   * Échantillons horodatés émis dans ]tPrev, t], à difficulté d constante sur l'intervalle.
   */
  samplesBetween(tPrev: number, t: number, d: number, controls: Controls): RawSignal[] {
    const out: RawSignal[] = [];
    for (const s of this.streams) {
      const c = controls[s.modality];
      if (!c.connected) {
        // perte signalée par le pilote : un dernier échantillon de confiance 0 par flux, à t
        if (this.wasConnected[s.modality] && c.signalLoss) {
          out.push({ modality: s.modality, name: s.name, value: round(s.value(d, this.noise)), confidence: 0, ts_ms: t });
        }
        continue;
      }
      const first = Math.floor((tPrev - s.phaseMs) / s.periodMs) + 1;
      for (let k = first; s.phaseMs + k * s.periodMs <= t; k++) {
        const ts = s.phaseMs + k * s.periodMs;
        if (ts <= tPrev || ts <= 0) continue;
        out.push({ modality: s.modality, name: s.name, value: round(s.value(d, this.noise)), confidence: c.confidence, ts_ms: ts });
      }
    }
    for (const m of ["ui", "bio", "context"] as const) this.wasConnected[m] = controls[m].connected;
    for (let i = this.injected.length - 1; i >= 0; i--) {
      const s = this.injected[i]!;
      if (s.ts_ms! > tPrev && s.ts_ms! <= t) { out.push(s); this.injected.splice(i, 1); }
    }
    return out.sort((a, b) => a.ts_ms! - b.ts_ms! || (a.name < b.name ? -1 : 1));
  }
}
