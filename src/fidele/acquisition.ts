/**
 * EFX 0.2.0-fidele — Module 1, acquisition (texte 2025 : p4:8-9 ; rev. 1(a) p4:25-27).
 *
 * - chaque échantillon porte son propre horodatage (`ts_ms` de l'échantillon ;
 *   à défaut, celui du lot : compatibilité 0.1.0) ;
 * - registre de signaux déclaré (modalité, unité, plage physique, sens) :
 *   les valeurs BRUTES en unités physiques sont acceptées (ex. bpm) ;
 * - tout échantillon refusé l'est AVEC un motif (jamais ignoré en silence) :
 *   malformed | unknown-signal | non-finite | out-of-physical-range |
 *   invalid-confidence | invalid-timestamp.
 *
 * Pur et déterministe.
 */

import type { Modality, SignalInput } from "../types.js";
import type { SignalSpec } from "./profile.js";

export type RejectReason =
  | "malformed"
  | "unknown-signal"
  | "non-finite"
  | "out-of-physical-range"
  | "invalid-confidence"
  | "invalid-timestamp";

export interface Rejection {
  key: string;
  ts_ms: number | null;
  reason: RejectReason;
  value: number | null;
  detail: string;
}

export interface AcceptedSample {
  key: string;
  modality: Modality;
  feature: string;
  ts_ms: number;
  /** Valeur brute, unité du registre. */
  raw: number;
  /** Confiance déclarée par la source (défaut 1). */
  declaredConfidence: number;
}

export interface AcquisitionReport {
  accepted: AcceptedSample[];
  rejected: Rejection[];
}

export class SignalRegistry {
  private readonly specs: Map<string, SignalSpec>;
  constructor(specs: readonly SignalSpec[]) {
    this.specs = new Map(specs.map((s) => [`${s.modality}:${s.name}`, s]));
  }
  get(key: string): SignalSpec | undefined { return this.specs.get(key); }
  keys(): string[] { return [...this.specs.keys()].sort(); }
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;

/** Acquisition d'un lot. Lève une erreur seulement si le LOT est malformé. */
export function acquireSamples(input: SignalInput, registry: SignalRegistry): AcquisitionReport {
  if (!isObj(input) || !Array.isArray((input as SignalInput).signals)) {
    throw new Error("EFX-ACQ-001: input must be { ts_ms, signals[] }");
  }
  const batchTs = input.ts_ms;
  const batchTsOk = Number.isSafeInteger(batchTs) && batchTs > 0;
  const accepted: AcceptedSample[] = [];
  const rejected: Rejection[] = [];
  for (const s of input.signals as unknown[]) {
    if (!isObj(s)) {
      rejected.push({ key: "<non-object>", ts_ms: null, reason: "malformed", value: null, detail: "sample is not an object" });
      continue;
    }
    const key = `${String(s["modality"])}:${String(s["name"])}`;
    const ts = s["ts_ms"] === undefined ? batchTs : s["ts_ms"];
    if (!(typeof ts === "number" && Number.isSafeInteger(ts) && ts > 0)) {
      rejected.push({ key, ts_ms: null, reason: "invalid-timestamp", value: null, detail: `ts_ms must be a positive integer (sample or batch)${batchTsOk ? "" : "; batch ts_ms invalid"}` });
      continue;
    }
    const spec = registry.get(key);
    if (!spec) {
      rejected.push({ key, ts_ms: ts, reason: "unknown-signal", value: typeof s["value"] === "number" ? (s["value"] as number) : null, detail: "signal not declared in the registry" });
      continue;
    }
    const v = s["value"];
    if (typeof v !== "number" || !Number.isFinite(v)) {
      rejected.push({ key, ts_ms: ts, reason: "non-finite", value: null, detail: "value must be a finite number" });
      continue;
    }
    const [lo, hi] = spec.physical;
    if (v < lo || v > hi) {
      rejected.push({ key, ts_ms: ts, reason: "out-of-physical-range", value: v, detail: `outside physical range [${lo}, ${hi}] ${spec.unit}` });
      continue;
    }
    const c = s["confidence"] === undefined ? 1 : s["confidence"];
    if (typeof c !== "number" || !Number.isFinite(c) || c < 0 || c > 1) {
      rejected.push({ key, ts_ms: ts, reason: "invalid-confidence", value: v, detail: "confidence must be in [0, 1]" });
      continue;
    }
    accepted.push({ key, modality: spec.modality, feature: spec.feature, ts_ms: ts, raw: v, declaredConfidence: c });
  }
  return { accepted, rejected };
}
