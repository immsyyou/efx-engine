/**
 * Mechanism M-ABST — abstention below a confidence threshold θ.
 *
 * Origin: EFX technical description of 11/08/2025, item 10: "no adaptation is
 * applied if sensor confidence is below a threshold θ". Matrix T-16 / X-1.
 * Historical code: none found (the canonical engine instead floors its
 * confidence at 0.3 "so the engine never silently disables").
 *
 * θ has NO default value: the application does not give one and it is an
 * owner decision (D-B1). The caller must pass it explicitly.
 */

/** Lower bound of the canonical engine's confidence (`confidence.ts`, MIN_CONFIDENCE). */
export const ENGINE_CONFIDENCE_FLOOR = 0.3;

export type AbstentionConfig = { theta: number };

export type AbstentionResult =
  | { abstain: false }
  | { abstain: true; reason: "confidence-below-theta" | "confidence-invalid" };

export function validateAbstentionConfig(cfg: AbstentionConfig): AbstentionConfig {
  if (!cfg || typeof cfg.theta !== "number" || !Number.isFinite(cfg.theta) || cfg.theta <= 0 || cfg.theta > 1) {
    throw new Error("MECH-ABST-001: theta must be explicitly set in (0, 1] (no default: owner decision D-B1)");
  }
  return { theta: cfg.theta };
}

/**
 * With the canonical engine, a θ at or below its 0.3 floor can never trigger:
 * the caller is told instead of being silently ineffective.
 */
export function thetaIsEffectiveWithEngine(theta: number): boolean {
  return theta > ENGINE_CONFIDENCE_FLOOR;
}

export function checkConfidence(confidence: number, cfg: AbstentionConfig): AbstentionResult {
  if (typeof confidence !== "number" || !Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
    return { abstain: true, reason: "confidence-invalid" }; // fail closed
  }
  return confidence < cfg.theta ? { abstain: true, reason: "confidence-below-theta" } : { abstain: false };
}
