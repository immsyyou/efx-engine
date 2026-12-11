/**
 * Module 1 — Acquisition (Sensor Hub).
 *
 * EFX design step 1.
 *
 * Responsibility:
 *   - Accept a `SignalInput` from the host application.
 *   - Sanitize: reject malformed entries, clamp values to [0, 1].
 *   - Deduplicate by `(modality, name)` keeping the last seen entry.
 *   - Emit a `NormalizedSignal[]` to the Preprocessing module.
 */

import type { Modality, RawSignal, SignalInput } from "../types.js";

export interface NormalizedSignal {
  modality: Modality;
  name: string;
  /** Clamped to [0, 1]. */
  value: number;
  /** Clamped to [0, 1]. Defaults to 1 if not provided. */
  confidence: number;
}

export interface AcquisitionResult {
  ts_ms: number;
  signals: NormalizedSignal[];
  /** Names of inputs that were rejected (e.g. NaN, non-finite). */
  rejected: string[];
}

const VALID_MODALITIES: ReadonlySet<Modality> = new Set([
  "ui",
  "bio",
  "context",
]);

function clamp01(x: number): number {
  if (!Number.isFinite(x)) return 0;
  if (x < 0) return 0;
  if (x > 1) return 1;
  return x;
}

function isValidName(name: unknown): name is string {
  return typeof name === "string" && name.length > 0 && name.length <= 64;
}

/**
 * Normalize a raw input tick. Pure function: same inputs → same output.
 *
 * @param input The raw input from the host application.
 * @returns The normalized acquisition result, ready for preprocessing.
 */
export function acquire(input: SignalInput): AcquisitionResult {
  if (!Number.isInteger(input.ts_ms) || input.ts_ms <= 0) {
    throw new Error(
      `acquire: ts_ms must be a positive integer, got ${input.ts_ms}`,
    );
  }
  if (!Array.isArray(input.signals)) {
    throw new Error("acquire: signals must be an array");
  }

  const dedup = new Map<string, NormalizedSignal>();
  const rejected: string[] = [];

  for (const raw of input.signals) {
    if (!raw || typeof raw !== "object") {
      rejected.push("<non-object>");
      continue;
    }
    const r = raw as RawSignal;
    if (!VALID_MODALITIES.has(r.modality)) {
      rejected.push(`${String(r.modality)}/${String(r.name)}`);
      continue;
    }
    if (!isValidName(r.name)) {
      rejected.push(`${r.modality}/<invalid-name>`);
      continue;
    }
    if (typeof r.value !== "number" || !Number.isFinite(r.value)) {
      rejected.push(`${r.modality}/${r.name}`);
      continue;
    }
    const value = clamp01(r.value);
    const confidence = clamp01(
      typeof r.confidence === "number" ? r.confidence : 1,
    );
    const key = `${r.modality}:${r.name}`;
    // Deduplicate by keeping the last occurrence — host explicit choice.
    dedup.set(key, { modality: r.modality, name: r.name, value, confidence });
  }

  // Sort by (modality, name) for determinism downstream.
  const signals = [...dedup.values()].sort((a, b) => {
    if (a.modality < b.modality) return -1;
    if (a.modality > b.modality) return 1;
    if (a.name < b.name) return -1;
    if (a.name > b.name) return 1;
    return 0;
  });

  return { ts_ms: input.ts_ms, signals, rejected };
}
