/**
 * Module 4 — Stability mechanism (anti-flicker).
 *
 * EFX design step 4.
 *
 * The stability gate prevents the policy engine from re-deciding on
 * every tick. It opens (allowing re-decision) only when:
 *   - the score has moved by at least `escalationDelta`, OR
 *   - the configured `windowMs` has elapsed since the last decision.
 *
 * This is one of several possible implementation choices.
 */

export interface StabilityConfig {
  /** Re-decide if at least this many ms have passed. */
  windowMs: number;
  /** Re-decide immediately if the absolute score change exceeds this. */
  escalationDelta: number;
}

export const DEFAULT_STABILITY: Readonly<StabilityConfig> = Object.freeze({
  windowMs: 800,
  escalationDelta: 0.18,
});

export class StabilityGate {
  private readonly config: StabilityConfig;
  private lastDecisionAt: number;
  private lastScore: number;
  private hasDecided: boolean;

  constructor(config: StabilityConfig = DEFAULT_STABILITY) {
    if (config.windowMs < 0) {
      throw new Error("StabilityGate: windowMs must be >= 0");
    }
    if (config.escalationDelta < 0 || config.escalationDelta > 1) {
      throw new Error("StabilityGate: escalationDelta must be in [0, 1]");
    }
    this.config = config;
    this.lastDecisionAt = 0;
    this.lastScore = 0;
    this.hasDecided = false;
  }

  /**
   * Should we re-evaluate now?
   *
   * Always true on the very first tick; otherwise true iff escalation
   * delta is reached OR window has elapsed.
   */
  shouldReevaluate(score: number, ts_ms: number): boolean {
    if (!this.hasDecided) return true;
    const dScore = Math.abs(score - this.lastScore);
    if (dScore >= this.config.escalationDelta) return true;
    return ts_ms - this.lastDecisionAt >= this.config.windowMs;
  }

  /** Record a decision moment; call right after re-deciding. */
  record(score: number, ts_ms: number): void {
    this.lastScore = score;
    this.lastDecisionAt = ts_ms;
    this.hasDecided = true;
  }

  /** Reset internal state. */
  reset(): void {
    this.lastDecisionAt = 0;
    this.lastScore = 0;
    this.hasDecided = false;
  }
}
