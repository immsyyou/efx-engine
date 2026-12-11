/*
 * ÉCARTS DE PORTAGE (délibérés) :
 *  - les classes cognitives C0-C3 (classes.ts, PRD du 16-12-2025, postérieures au texte
 *    du 11-08-2025) ne sont PAS portées : option `classes` et champ `cls` retirés ;
 *  - ce module est une couche autonome (porte θ + niveaux) utilisable avec n'importe quel
 *    estimateur. Le moteur fidèle `EfxEngine` (src/fidele/engine.ts) n'en dépend pas :
 *    il appelle directement abstention.ts et levels.ts dans son chemin de décision unique.
 */
import { checkConfidence, validateAbstentionConfig, type AbstentionConfig } from "./abstention.js";
import { AdaptationLevelPolicy, type AdaptationLevel, type LevelConfig, type LevelRollback, type LevelTransition } from "./levels.js";

/**
 * Stand-alone EFX mechanisms layer:
 *
 *   estimation (S(t), confidence, CSP-Core axes, ts)
 *     → θ gate → levels 0–3 with hysteresis and rollback
 *
 * It turns an estimation into an adaptation level, with abstention when the
 * confidence is too low and an explicit opt-out for the person.
 */
export type MechanismsConfig = {
  abstention: AbstentionConfig;
  levels: LevelConfig;
};

export type EngineView = { ts_ms: number; score: number; confidence: number; csp: { axes: { stress: number; focus: number; fatigue: number } } };

export type MechanismOutput = {
  level: AdaptationLevel;
  heldLevel: AdaptationLevel;
  transition: LevelTransition;
  abstained: boolean;
  abstainReason?: "confidence-below-theta" | "confidence-invalid";
  /** True while the person has disabled automatic adaptations. */
  userDisabled?: boolean;
  rollback?: LevelRollback;
};

export class EfxMechanisms {
  private readonly abst: AbstentionConfig;
  private readonly levels: AdaptationLevelPolicy;
  private lastTs: number;
  private closed = false;
  private userDisabled = false;

  constructor(cfg: MechanismsConfig, startedAt: number) {
    this.abst = validateAbstentionConfig(cfg.abstention);
    this.levels = new AdaptationLevelPolicy(cfg.levels, startedAt);
    this.lastTs = startedAt;
  }

  private time(ts: number): void {
    if (this.closed) throw new Error("MECH-PIPE-001: session closed");
    if (!Number.isFinite(ts) || ts < this.lastTs) throw new Error("MECH-PIPE-002: time must be non-decreasing within a session");
    this.lastTs = ts;
  }

  observe(d: EngineView): MechanismOutput {
    this.time(d.ts_ms);
    if (this.userDisabled) {
      // The person's explicit choice for this session: automatic adaptations stay off.
      const s = this.levels.userOff(d.ts_ms);
      const out: MechanismOutput = { level: 0, heldLevel: 0, transition: "user-off", abstained: false, userDisabled: true, ...(s.rollback ? { rollback: s.rollback } : {}) };
      return out;
    }
    const a = checkConfidence(d.confidence, this.abst);
    const s = this.levels.step(d.score, d.ts_ms, a.abstain);
    const out: MechanismOutput = { level: s.level, heldLevel: s.heldLevel, transition: s.transition, abstained: a.abstain };
    if (a.abstain) out.abstainReason = a.reason;
    if (s.rollback) out.rollback = s.rollback;
    return out;
  }

  /** The person asks to go back to the standard interface (X-6). */
  revert(ts: number): MechanismOutput {
    this.time(ts);
    const s = this.levels.revert(ts);
    return { level: s.level, heldLevel: s.heldLevel, transition: s.transition, abstained: false, ...(s.rollback ? { rollback: s.rollback } : {}) };
  }

  /**
   * Explicit choice of the person for THIS session. "off" disables
   * automatic adaptations until an explicit "on"; "on" resumes from level 0
   * (minimum duration applies before any escalation).
   */
  setUserChoice(choice: "adaptations-off" | "adaptations-on", ts: number): MechanismOutput {
    this.time(ts);
    if (choice !== "adaptations-off" && choice !== "adaptations-on") throw new Error("MECH-PIPE-003: unknown choice");
    this.userDisabled = choice === "adaptations-off";
    const s = this.levels.userOff(ts);
    return { level: 0, heldLevel: 0, transition: "user-off", abstained: false, userDisabled: this.userDisabled, ...(s.rollback ? { rollback: s.rollback } : {}) };
  }

  get adaptationsDisabledByUser(): boolean { return this.userDisabled; }

  close(): void { this.closed = true; this.userDisabled = false; }
}
