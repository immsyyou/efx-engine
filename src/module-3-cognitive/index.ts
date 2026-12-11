/**
 * Module 3 — Cognitive Engine.
 *
 * EFX design step 3 (cognitive analysis and confidence).
 *
 * Produces:
 *   - a CSP-Core payload
 *   - a composite cognitive score S(t) in [0, 1]
 *   - an aggregate confidence in [0.3, 1.0]
 *
 * Determinism guarantee: same `PreprocessedFrame` ⇒ same outputs,
 * bit-for-bit (no `Math.random`, no `Date.now`, no time-dependent code).
 */

import type { CspCore } from "../types.js";
import type { PreprocessedFrame } from "../module-2-preprocessing/index.js";
import { buildCsp } from "./csp.js";
import { computeConfidence } from "./confidence.js";

export interface CognitiveOutput {
  csp: CspCore;
  /** Composite cognitive score in [0, 1]. */
  score: number;
  /** Confidence in [0.3, 1.0]. */
  confidence: number;
}

/**
 * Pure cognitive evaluation.
 *
 * S(t) formula (deterministic, bounded to [0, 1]):
 *
 *   raw       = 0.45 * stress + 0.30 * fatigue + 0.25 * (1 - focus)
 *   coherence = 1 - |stress - fatigue|
 *   S(t)      = clamp01(raw * (0.85 + 0.15 * coherence))
 */
export function evaluateCognitive(
  frame: PreprocessedFrame,
): CognitiveOutput {
  const csp = buildCsp(frame);
  const { stress, focus, fatigue } = csp.axes;
  const score = scoreFromAxes(stress, focus, fatigue);
  const confidence = computeConfidence({
    smoothedConfidence: frame.smoothedConfidence,
    sampleCounts: frame.sampleCounts,
    smoothed: frame.smoothed,
  });
  return { csp, score, confidence };
}

/**
 * S(t) rule (unchanged, extracted for reuse by the 0.2.0-fidele engine):
 *   raw = 0.45*stress + 0.30*fatigue + 0.25*(1 - focus)
 *   S   = clamp01(raw * (0.85 + 0.15 * (1 - |stress - fatigue|)))
 */
export function scoreFromAxes(stress: number, focus: number, fatigue: number): number {
  const raw = 0.45 * stress + 0.30 * fatigue + 0.25 * (1 - focus);
  const coherence = 1 - Math.abs(stress - fatigue);
  return clamp01(raw * (0.85 + 0.15 * coherence));
}

function clamp01(x: number): number {
  if (!Number.isFinite(x)) return 0;
  if (x < 0) return 0;
  if (x > 1) return 1;
  return x;
}
