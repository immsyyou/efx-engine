/**
 * Module 3 — Confidence weighting.
 *
 * EFX design step 3 (confidence).
 *
 * The function `computeConfidence` derives a confidence score in
 * [0.3, 1.0] from:
 *   - per-signal smoothed confidence values
 *   - cross-signal coherence (signals from different modalities
 *     pointing in the same direction)
 *   - sample-count maturity (more historical samples = more confidence)
 *
 * Pure / deterministic.
 */

/** Lower bound on confidence so the engine never silently disables. */
const MIN_CONFIDENCE = 0.3;

/** How many samples per key to consider "mature". */
const MATURITY_TARGET = 8;

export interface ConfidenceInput {
  /** Per-key smoothed confidence values in [0, 1]. */
  smoothedConfidence: Record<string, number>;
  /** Per-key sample counts. */
  sampleCounts: Record<string, number>;
  /** Per-key smoothed values (used for coherence). */
  smoothed: Record<string, number>;
}

/**
 * Compute an aggregate confidence in [MIN_CONFIDENCE, 1.0].
 *
 * Decomposition (informational, all deterministic):
 *   baseline   = average of per-signal smoothed confidences
 *   coherence  = 1 - mean absolute pairwise deviation around the global
 *                mean of smoothed values
 *   maturity   = average of clamp(samples / MATURITY_TARGET, 0, 1)
 *
 * Final value is a weighted blend:
 *   raw = 0.55*baseline + 0.30*coherence + 0.15*maturity
 *   confidence = clamp(raw, MIN_CONFIDENCE, 1.0)
 */
export function computeConfidence(input: ConfidenceInput): number {
  const confValues = Object.values(input.smoothedConfidence);
  const counts = Object.values(input.sampleCounts);
  const smoothed = Object.values(input.smoothed);

  if (confValues.length === 0) {
    return MIN_CONFIDENCE;
  }

  const baseline = avg(confValues);
  const coherence = coherenceScore(smoothed);
  const maturity = avg(counts.map((c) => clamp01(c / MATURITY_TARGET)));

  const raw = 0.55 * baseline + 0.30 * coherence + 0.15 * maturity;
  return clamp(raw, MIN_CONFIDENCE, 1);
}

function avg(xs: number[]): number {
  if (xs.length === 0) return 0;
  let s = 0;
  for (const x of xs) s += x;
  return s / xs.length;
}

function coherenceScore(values: number[]): number {
  if (values.length === 0) return 0;
  if (values.length === 1) return 1;
  const mean = avg(values);
  let sumDev = 0;
  for (const v of values) sumDev += Math.abs(v - mean);
  const meanDev = sumDev / values.length;
  // meanDev is bounded by 0.5 for inputs in [0,1] (max spread).
  return clamp01(1 - meanDev * 2);
}

function clamp(x: number, lo: number, hi: number): number {
  if (!Number.isFinite(x)) return lo;
  if (x < lo) return lo;
  if (x > hi) return hi;
  return x;
}

function clamp01(x: number): number {
  return clamp(x, 0, 1);
}
