/**
 * Mechanism M-FUSION — confidence-weighted fusion of modality contributions.
 *
 * Origin: EFX technical description of 11/08/2025, item 1(c): "the contribution
 * of each modality being dynamically weighted by a confidence estimation";
 * Detailed Description §3: "missing modalities are handled through imputation
 * or re-weighting". Matrix T-08 (lost), T-09.
 *
 * Historical code: none applies confidence to the contributions.
 *  - LOV `scoring.ts` (2025-08-13) `fuse()`: renormalises static weights over
 *    PRESENT modalities, computes a per-modality confidence but does not use it
 *    to weight S(t);
 *  - canonical engine `csp.ts`: same (static AXIS_WEIGHTS, renormalised).
 * This module therefore implements the most direct reading of the claim,
 *    value = Σ wᵢ·cᵢ·vᵢ / Σ wᵢ·cᵢ ,
 * and NOTHING else (no imputation: an absent modality is re-weighted away).
 *
 * NOT wired into the chain: the canonical engine computes its axes internally
 * and does not expose its per-signal weights. Wiring needs an owner decision
 * (D-B6): either a new engine version, or a complementary estimator fed with
 * the same signals.
 */
export type Contribution = { key: string; value: number; weight: number; confidence: number };

export type FusionResult =
  | { abstained: false; value: number; effectiveWeights: Record<string, number> }
  | { abstained: true; reason: "no-confident-contribution" };

const in01 = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= 1;

export function confidenceWeightedFusion(contributions: ReadonlyArray<Contribution>): FusionResult {
  const seen = new Set<string>();
  let num = 0;
  let den = 0;
  const raw: Array<[string, number]> = [];
  for (const c of contributions) {
    if (!c || typeof c.key !== "string" || seen.has(c.key)) throw new Error("MECH-FUSION-001: contributions need unique keys");
    if (!in01(c.value) || !in01(c.confidence) || typeof c.weight !== "number" || !Number.isFinite(c.weight) || c.weight < 0) {
      throw new Error("MECH-FUSION-002: value and confidence in [0, 1], weight finite and >= 0");
    }
    seen.add(c.key);
    const w = c.weight * c.confidence;
    num += w * c.value;
    den += w;
    raw.push([c.key, w]);
  }
  // No confident contribution: abstain rather than invent a value (X-3).
  if (den === 0) return { abstained: true, reason: "no-confident-contribution" };
  const effectiveWeights: Record<string, number> = {};
  for (const [k, w] of raw.sort((a, b) => (a[0] < b[0] ? -1 : 1))) effectiveWeights[k] = w / den;
  return { abstained: false, value: Math.min(1, Math.max(0, num / den)), effectiveWeights };
}
