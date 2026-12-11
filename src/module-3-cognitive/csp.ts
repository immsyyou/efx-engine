/**
 * Module 3 — CSP-Core builder.
 *
 * CSP-Core: the engine's bounded three-axis state structure.
 *
 * Pure / deterministic. Given the same preprocessed frame, the CSP
 * payload is bit-for-bit identical.
 */

import type { CspCore } from "../types.js";
import type { PreprocessedFrame } from "../module-2-preprocessing/index.js";
import { keyOf } from "../module-2-preprocessing/index.js";

/**
 * Per-signal weights into each cognitive axis. Weights sum to 1.0 per
 * axis (sums verified by tests).
 *
 * Missing signals are simply not used; weights are renormalized over
 * the present subset (graceful missing-modality handling).
 */
export const AXIS_WEIGHTS = Object.freeze({
  stress: Object.freeze({
    [keyOf("bio", "heart_rate_norm")]: 0.30,
    [keyOf("bio", "gsr_norm")]: 0.25,
    [keyOf("bio", "respiration_norm")]: 0.15,
    [keyOf("ui", "error_rate")]: 0.15,
    [keyOf("ui", "input_hesitation")]: 0.05,
    [keyOf("context", "task_load")]: 0.05,
    [keyOf("context", "time_pressure")]: 0.05,
  }),
  fatigue: Object.freeze({
    [keyOf("bio", "eye_blink_rate")]: 0.25,
    [keyOf("bio", "hrv_norm")]: 0.20,
    [keyOf("ui", "input_hesitation")]: 0.15,
    [keyOf("ui", "dwell_time")]: 0.15,
    [keyOf("bio", "respiration_norm")]: 0.10,
    [keyOf("context", "task_load")]: 0.10,
    [keyOf("ui", "scroll_velocity")]: 0.05,
  }),
});

/**
 * Build a CSP-Core payload from a preprocessed frame.
 *
 * Focus is derived deterministically: focus ≈ 1 - 0.55*stress - 0.45*fatigue,
 * clamped to [0, 1].
 */
export function buildCsp(frame: PreprocessedFrame): CspCore {
  const stress = weightedAxis(frame.smoothed, AXIS_WEIGHTS.stress);
  const fatigue = weightedAxis(frame.smoothed, AXIS_WEIGHTS.fatigue);
  const focus = focusFromAxes(stress, fatigue);
  return {
    profile: "CSP-Core",
    ts_ms: frame.ts_ms,
    axes: { stress, focus, fatigue },
  };
}

/**
 * Focus rule (unchanged, extracted for reuse by the 0.2.0-fidele engine):
 * focus = clamp01(1 - 0.55*stress - 0.45*fatigue).
 */
export function focusFromAxes(stress: number, fatigue: number): number {
  return clamp01(1 - 0.55 * stress - 0.45 * fatigue);
}

/**
 * Compute one axis as a weight-renormalised sum over the keys
 * actually present in the frame. If no key is present, returns 0.
 */
function weightedAxis(
  smoothed: Record<string, number>,
  weights: Record<string, number>,
): number {
  let num = 0;
  let den = 0;
  for (const [k, w] of Object.entries(weights)) {
    const v = smoothed[k];
    if (typeof v === "number") {
      num += w * v;
      den += w;
    }
  }
  if (den === 0) return 0;
  return clamp01(num / den);
}

function clamp01(x: number): number {
  if (!Number.isFinite(x)) return 0;
  if (x < 0) return 0;
  if (x > 1) return 1;
  return x;
}

/**
 * Verify, at module-load time, that each axis weight family sums
 * within 1e-9 of 1.0. This guards against accidental edits.
 */
function _checkWeights(): void {
  for (const [axis, weights] of Object.entries(AXIS_WEIGHTS)) {
    let sum = 0;
    for (const v of Object.values(weights)) sum += v as number;
    if (Math.abs(sum - 1) > 1e-9) {
      throw new Error(
        `csp.ts: weights for axis "${axis}" sum to ${sum}, expected 1.0`,
      );
    }
  }
}
_checkWeights();
