/**
 * Module 4 — Rollback detection.
 *
 * Detects, deterministically, the transition from a non-default mode
 * back to the default ("normal") mode. The host can use this to apply
 * a "fade out" instead of a hard switch.
 *
 * EFX design step 4 (stability mechanism includes rollback strategies).
 */

export const NORMAL_MODE = "normal";

export interface RollbackEvent {
  from: string;
  to: typeof NORMAL_MODE;
  /** Sequence number of the tick at which the rollback was emitted. */
  seq: number;
}

export class RollbackTracker {
  private currentMode: string;

  constructor() {
    this.currentMode = NORMAL_MODE;
  }

  /**
   * Update the tracked mode and return a RollbackEvent iff this
   * transition is a rollback (from non-normal to normal).
   */
  transition(newMode: string, seq: number): RollbackEvent | null {
    const old = this.currentMode;
    this.currentMode = newMode;
    if (old !== NORMAL_MODE && newMode === NORMAL_MODE) {
      return { from: old, to: NORMAL_MODE, seq };
    }
    return null;
  }

  reset(): void {
    this.currentMode = NORMAL_MODE;
  }

  get mode(): string {
    return this.currentMode;
  }
}
