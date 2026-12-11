import { validateLevelConfig, type LevelConfig } from "./levels.js";

/**
 * Mechanism M-LEARN — CONTROLLED adjustment of level thresholds from explicit
 * feedback (infrastructure only).
 *
 * Origin: EFX technical description of 11/08/2025, item 1(f) "adjusting at least
 * one model parameter and/or thresholds based on personalized feedback";
 * item 12 (federated / local learning). Matrix T-39, T-40.
 * Historical code: none usable (LOV `FederatedCore` is a random simulation).
 *
 * What this module guarantees, whatever the learning rule:
 *  - OFF unless explicitly constructed with bounds AND a rule (no default);
 *  - only explicit feedback events are accepted (no inference);
 *  - every adjustment is bounded (|offset| ≤ maxOffset), logged and undoable;
 *  - the adjusted configuration keeps every invariant of levels.ts, otherwise
 *    the adjustment is refused;
 *  - session-scoped: close() forgets everything (no profile is kept).
 * What it does NOT provide: the learning RULE itself and its step / bounds —
 * owner decision D-B7 (and Q-8). Federated learning is not implemented.
 */
export type ExplicitFeedback = { kind: "revert" | "accept"; ts: number };

/** A rule returns the proposed change of the threshold offset (may be 0). */
export type AdjustmentRule = (fb: ExplicitFeedback, currentOffset: number) => number;

export type AdjusterConfig = { maxOffset: number; rule: AdjustmentRule };

export type AdjustmentRecord = { ts: number; kind: ExplicitFeedback["kind"]; before: number; after: number; applied: boolean; reason?: string };

export class ControlledAdjuster {
  private offset = 0;
  private log: AdjustmentRecord[] = [];
  private closed = false;
  private readonly maxOffset: number;
  private readonly rule: AdjustmentRule;

  constructor(cfg: AdjusterConfig) {
    if (!cfg || typeof cfg.rule !== "function" || typeof cfg.maxOffset !== "number" || !Number.isFinite(cfg.maxOffset) || cfg.maxOffset <= 0 || cfg.maxOffset > 0.5) {
      throw new Error("MECH-LEARN-001: explicit maxOffset in (0, 0.5] and a rule are required (owner decision D-B7)");
    }
    this.maxOffset = cfg.maxOffset;
    this.rule = cfg.rule;
  }

  /** Apply the current offset to a base configuration (all thresholds shifted together). */
  adjusted(base: LevelConfig): LevelConfig {
    const shift = (xs: readonly number[]) => xs.map((x) => Math.round((x + this.offset) * 1e6) / 1e6) as unknown as LevelConfig["enter"];
    return validateLevelConfig({ ...base, enter: shift(base.enter), exit: shift(base.exit) });
  }

  feedback(fb: ExplicitFeedback, base: LevelConfig): AdjustmentRecord {
    if (this.closed) throw new Error("MECH-LEARN-002: adjuster closed");
    if (!fb || (fb.kind !== "revert" && fb.kind !== "accept") || !Number.isFinite(fb.ts)) throw new Error("MECH-LEARN-003: only explicit feedback events are accepted");
    const before = this.offset;
    const delta = this.rule(fb, before);
    if (typeof delta !== "number" || !Number.isFinite(delta)) throw new Error("MECH-LEARN-004: rule must return a finite number");
    const after = Math.max(-this.maxOffset, Math.min(this.maxOffset, Math.round((before + delta) * 1e6) / 1e6));
    let rec: AdjustmentRecord;
    try {
      this.offset = after;
      this.adjusted(base); // invariants must still hold
      rec = { ts: fb.ts, kind: fb.kind, before, after, applied: after !== before };
    } catch {
      this.offset = before;
      rec = { ts: fb.ts, kind: fb.kind, before, after: before, applied: false, reason: "invariants" };
    }
    this.log.push(rec);
    return rec;
  }

  /** Undo the last applied adjustment (reversibility). */
  undo(): void {
    for (let i = this.log.length - 1; i >= 0; i--) {
      const r = this.log[i]!;
      if (r.applied) {
        this.offset = r.before;
        this.log.push({ ts: r.ts, kind: r.kind, before: r.after, after: r.before, applied: true, reason: "undo" });
        return;
      }
    }
  }

  get currentOffset(): number { return this.offset; }
  history(): AdjustmentRecord[] { return this.log.map((r) => ({ ...r })); }

  /** End of session: nothing is kept. */
  close(): void {
    this.closed = true;
    this.offset = 0;
    this.log = [];
  }
}
