/**
 * EFX 0.2.0-fidele — Module 3, analyse cognitive
 * (texte 2025 : p4:12-14 « Modalities are dynamically weighted based on signal
 * confidence; missing modalities are handled through imputation or re-weighting » ;
 * rev. 1(c) p4:29-30 ; rev. 7 p4:36-37 ; rev. 10 p5:6-7 « sensor confidence »).
 *
 *  - confiance par modalité (ui, bio, context) et confiance capteur C_s(t) au tick
 *    courant, NON lissée, pondérée par les poids de fusion ;
 *  - axes stress / fatigue par `confidenceWeightedFusion` (src/mechanisms/fusion.ts) sur les
 *    tables de poids EXISTANTES (csp.ts AXIS_WEIGHTS) × confiance de chaque signal ;
 *    focus et S(t) par les règles EXISTANTES (csp.ts focusFromAxes, index.ts scoreFromAxes) ;
 *  - modalités manquantes : repondération (une caractéristique absente ou de confiance
 *    nulle sort de la somme). AUCUNE imputation ;
 *  - contributions exposées (score × poids × confiance, comme le prototype du
 *    14-10-2025, PolicyEngine.ts:262-268) ;
 *  - modèle d'IA : interface optionnelle `StateModel`, combinée aux règles par une
 *    règle explicite, DÉSACTIVÉE par défaut. Aucun modèle entraîné n'est fourni.
 */

import type { CspCore, Modality } from "../types.js";
import { AXIS_WEIGHTS, focusFromAxes } from "../module-3-cognitive/csp.js";
import { scoreFromAxes } from "../module-3-cognitive/index.js";
import { confidenceWeightedFusion } from "../mechanisms/fusion.js";
import type { SignalState } from "./preprocessing.js";

/**
 * Part de chaque axe dans S(t) brut, déduite de la règle existante :
 * raw = 0,45·stress + 0,30·fatigue + 0,25·(1 − focus) avec 1 − focus = 0,55·stress + 0,45·fatigue
 *     = 0,5875·stress + 0,4125·fatigue.
 */
export const S_AXIS_SHARE = Object.freeze({ stress: 0.45 + 0.25 * 0.55, fatigue: 0.3 + 0.25 * 0.45 });

/** Poids de fusion global d'une caractéristique (pour C_s) : Σ_axe part_axe × poids_axe. */
export function fusionWeight(feature: string): number {
  const ws = (AXIS_WEIGHTS.stress as Record<string, number>)[feature] ?? 0;
  const wf = (AXIS_WEIGHTS.fatigue as Record<string, number>)[feature] ?? 0;
  return S_AXIS_SHARE.stress * ws + S_AXIS_SHARE.fatigue * wf;
}

export interface FeatureState {
  feature: string;
  modality: Modality;
  /** Signal source retenu (le plus récent ; égalité : ordre alphabétique). */
  sourceKey: string | null;
  /** Autres signaux de la même caractéristique, non retenus à ce tick. */
  superseded: string[];
  value: number | null;
  confidence: number;
  fusionWeight: number;
  expected: boolean;
}

export interface ModalityConfidence {
  modality: Modality;
  /** Σ g·c / Σ g sur les caractéristiques attendues pondérées ; null si aucune n'est pondérée. */
  confidence: number | null;
  /** Σ g·c (poids effectif de la modalité dans C_s). */
  effectiveWeight: number;
  useful: boolean;
}

/** Regroupe les signaux par caractéristique. */
export function resolveFeatures(states: readonly SignalState[], expectedKeys: ReadonlySet<string>): FeatureState[] {
  const byFeature = new Map<string, SignalState[]>();
  for (const s of states) {
    const arr = byFeature.get(s.feature) ?? [];
    arr.push(s);
    byFeature.set(s.feature, arr);
  }
  const out: FeatureState[] = [];
  for (const feature of [...byFeature.keys()].sort()) {
    const arr = byFeature.get(feature)!;
    const present = arr.filter((s) => s.present).sort((a, b) => (a.ageMs! - b.ageMs!) || (a.key < b.key ? -1 : 1));
    const chosen = present[0];
    out.push({
      feature,
      modality: arr[0]!.modality,
      sourceKey: chosen ? chosen.key : null,
      superseded: present.slice(1).map((s) => s.key),
      value: chosen ? chosen.smoothed : null,
      confidence: chosen ? chosen.confidence.signal : 0,
      fusionWeight: fusionWeight(feature),
      expected: arr.some((s) => expectedKeys.has(s.key)),
    });
  }
  return out;
}

export interface SensorConfidence {
  /** C_s(t) ∈ [0,1], ou 0 si aucune caractéristique attendue n'est pondérée. */
  Cs: number;
  totalWeight: number;
  effectiveWeight: number;
  modalities: ModalityConfidence[];
  usefulModalities: number;
}

/** Confiance par modalité et confiance capteur C_s au tick courant (non lissée). */
export function sensorConfidence(features: readonly FeatureState[]): SensorConfidence {
  const mods: Modality[] = ["bio", "context", "ui"];
  let total = 0;
  let eff = 0;
  const modalities: ModalityConfidence[] = [];
  for (const m of mods) {
    const fs = features.filter((f) => f.modality === m && f.expected && f.fusionWeight > 0);
    const g = fs.reduce((x, f) => x + f.fusionWeight, 0);
    const gc = fs.reduce((x, f) => x + f.fusionWeight * f.confidence, 0);
    total += g;
    eff += gc;
    if (features.some((f) => f.modality === m)) {
      modalities.push({ modality: m, confidence: g > 0 ? gc / g : null, effectiveWeight: gc, useful: gc > 0 });
    }
  }
  return { Cs: total > 0 ? eff / total : 0, totalWeight: total, effectiveWeight: eff, modalities, usefulModalities: modalities.filter((x) => x.useful).length };
}

export interface Contribution {
  feature: string;
  sourceKey: string;
  value: number;
  confidence: number;
  /** Par axe : poids de table, poids effectif après confiance et repondération, score×poids×confiance. */
  stress: { weight: number; effectiveWeight: number; contribution: number } | null;
  fatigue: { weight: number; effectiveWeight: number; contribution: number } | null;
  /** Part dans S(t) brut = Σ_axe part_axe × poids effectif × valeur. */
  shareOfRawS: number;
}

export interface ModelInput {
  t: number;
  features: Record<string, { value: number; confidence: number }>;
  axes: { stress: number; focus: number; fatigue: number };
}

/**
 * Modèle d'état optionnel (rev. 1(c) « AI model combined with deterministic rules »).
 * AUCUN modèle entraîné n'est fourni par ce dépôt. `kind: "placeholder"` désigne un
 * modèle factice de test ; le moteur le refuse sauf autorisation explicite.
 */
export interface StateModel {
  readonly id: string;
  readonly kind: "trained" | "placeholder";
  readonly label: string;
  /** score et confiance dans [0,1] ; null = le modèle s'abstient. */
  predict(input: ModelInput): { score: number; confidence: number } | null;
}

export interface CognitiveResult {
  csp: CspCore | null;
  axisUnavailable: Array<"stress" | "fatigue">;
  Srules: number | null;
  rawS: number | null;
  model: { id: string; kind: string; label: string; score: number | null; confidence: number | null; lambda: number } | null;
  S: number | null;
  contributions: Contribution[];
}

/**
 * Règle de combinaison explicite : S = (1 − λ)·S_règles + λ·S_modèle,
 * λ = modelWeight × confiance du modèle (λ = 0 si pas de modèle ou s'il s'abstient).
 */
export function combine(Srules: number, modelScore: number | null, modelConfidence: number | null, modelWeight: number): { S: number; lambda: number } {
  if (modelScore === null || modelConfidence === null) return { S: Srules, lambda: 0 };
  const lambda = Math.max(0, Math.min(1, modelWeight * modelConfidence));
  return { S: Math.max(0, Math.min(1, (1 - lambda) * Srules + lambda * modelScore)), lambda };
}

export function evaluateFidele(t: number, features: readonly FeatureState[], model?: StateModel, modelWeight = 0): CognitiveResult {
  const avail = features.filter((f) => f.value !== null && f.sourceKey !== null);
  const fuse = (axis: "stress" | "fatigue") => {
    const table = AXIS_WEIGHTS[axis] as Record<string, number>;
    const contribs = avail.filter((f) => (table[f.feature] ?? 0) > 0).map((f) => ({ key: f.feature, value: f.value!, weight: table[f.feature]!, confidence: f.confidence }));
    return confidenceWeightedFusion(contribs);
  };
  const fs = fuse("stress");
  const ff = fuse("fatigue");
  const axisUnavailable: Array<"stress" | "fatigue"> = [];
  if (fs.abstained) axisUnavailable.push("stress");
  if (ff.abstained) axisUnavailable.push("fatigue");
  const contributions: Contribution[] = [];
  for (const f of avail) {
    const ws = (AXIS_WEIGHTS.stress as Record<string, number>)[f.feature] ?? 0;
    const wf = (AXIS_WEIGHTS.fatigue as Record<string, number>)[f.feature] ?? 0;
    const effS = !fs.abstained ? fs.effectiveWeights[f.feature] ?? 0 : 0;
    const effF = !ff.abstained ? ff.effectiveWeights[f.feature] ?? 0 : 0;
    contributions.push({
      feature: f.feature, sourceKey: f.sourceKey!, value: f.value!, confidence: f.confidence,
      stress: ws > 0 ? { weight: ws, effectiveWeight: effS, contribution: f.value! * ws * f.confidence } : null,
      fatigue: wf > 0 ? { weight: wf, effectiveWeight: effF, contribution: f.value! * wf * f.confidence } : null,
      shareOfRawS: S_AXIS_SHARE.stress * effS * f.value! + S_AXIS_SHARE.fatigue * effF * f.value!,
    });
  }
  if (fs.abstained || ff.abstained) {
    return { csp: null, axisUnavailable, Srules: null, rawS: null, model: null, S: null, contributions };
  }
  const stress = fs.value;
  const fatigue = ff.value;
  const focus = focusFromAxes(stress, fatigue);
  const Srules = scoreFromAxes(stress, focus, fatigue);
  const rawS = 0.45 * stress + 0.3 * fatigue + 0.25 * (1 - focus);
  const csp: CspCore = { profile: "CSP-Core", ts_ms: t, axes: { stress, focus, fatigue } };
  let modelOut: CognitiveResult["model"] = null;
  let S = Srules;
  if (model) {
    const input: ModelInput = { t, features: Object.fromEntries(avail.map((f) => [f.feature, { value: f.value!, confidence: f.confidence }])), axes: { stress, focus, fatigue } };
    const p = model.predict(input);
    const ok = p !== null && Number.isFinite(p.score) && Number.isFinite(p.confidence) && p.score >= 0 && p.score <= 1 && p.confidence >= 0 && p.confidence <= 1;
    const c = combine(Srules, ok ? p!.score : null, ok ? p!.confidence : null, modelWeight);
    S = c.S;
    modelOut = { id: model.id, kind: model.kind, label: model.label, score: ok ? p!.score : null, confidence: ok ? p!.confidence : null, lambda: c.lambda };
  }
  return { csp, axisUnavailable, Srules, rawS, model: modelOut, S, contributions };
}
