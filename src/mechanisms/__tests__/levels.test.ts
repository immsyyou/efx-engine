/*
 * Tests of the adaptation-level policy (double thresholds, minimum duration,
 * one level at a time, automatic rollback, abstention behaviour).
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { AdaptationLevelPolicy, validateLevelConfig, type LevelConfig } from "../levels.js";
import { LOV_2025_08_13_THRESHOLDS } from "../profiles.js";

// Test-only configurations. Values are arbitrary test inputs, not proposals.
const T0 = 1_700_000_000_000;
const cfg = (o: Partial<LevelConfig> = {}): LevelConfig => ({ ...LOV_2025_08_13_THRESHOLDS, minDurationMs: 1000, onAbstain: "reset-state", ...o });

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("configuration: no default value, invariants enforced", () => {
  it("refuses a missing or inconsistent configuration (thresholds are an owner decision)", () => {
    expect(() => new AdaptationLevelPolicy(undefined as any, T0)).toThrow(/MECH-LEVEL-001/);
    expect(() => validateLevelConfig(cfg({ exit: [0.35, 0.55, 0.75] }))).toThrow(/double threshold/);
    expect(() => validateLevelConfig(cfg({ enter: [0.6, 0.35, 0.8] }))).toThrow(/increase/);
    expect(() => validateLevelConfig(cfg({ minDurationMs: -1 }))).toThrow(/minDurationMs/);
    expect(() => validateLevelConfig(cfg({ onAbstain: undefined as any }))).toThrow(/onAbstain/);
    expect(() => validateLevelConfig(cfg({ enter: [0.35, 0.6, 1.2] }))).toThrow(/\[0, 1\]/);
  });
});

describe("double threshold, minimum duration, one level at a time", () => {
  it("no oscillation around a threshold (X-4): noise inside the hysteresis band yields one transition", () => {
    const p = new AdaptationLevelPolicy(cfg({ minDurationMs: 0 }), T0);
    const transitions: string[] = [];
    for (let i = 0; i < 200; i++) {
      const S = 0.35 + 0.02 * Math.sin(i); // oscillates in [0.33, 0.37] around enter[0] = 0.35, above exit[0] = 0.30
      const s = p.step(S, T0 + i * 100, false);
      if (s.transition === "enter" || s.transition === "exit") transitions.push(`${s.transition}:${s.level}`);
    }
    expect(transitions).toEqual(["enter:1"]);
  });

  it("goes up and down one level at a time; descent withdraws exactly the levels above (automatic rollback, X-5)", () => {
    const p = new AdaptationLevelPolicy(cfg({ minDurationMs: 0 }), T0);
    const seq = [0.95, 0.95, 0.95, 0.95, 0.1, 0.1, 0.1, 0.1].map((S, i) => p.step(S, T0 + i * 10, false));
    expect(seq.map((s) => s.level)).toEqual([1, 2, 3, 3, 2, 1, 0, 0]);
    expect(seq.filter((s) => s.rollback).map((s) => s.rollback)).toEqual([
      { from: 3, to: 2, rolledBack: [3], cause: "exit" },
      { from: 2, to: 1, rolledBack: [2], cause: "exit" },
      { from: 1, to: 0, rolledBack: [1], cause: "exit" },
    ]);
  });

  it("respects the minimum duration before any transition", () => {
    const p = new AdaptationLevelPolicy(cfg({ minDurationMs: 2000 }), T0);
    expect(p.step(0.9, T0 + 1999, false).level).toBe(0);
    expect(p.step(0.9, T0 + 2000, false).level).toBe(1);
    expect(p.step(0.9, T0 + 3999, false).level).toBe(1);
    expect(p.step(0.9, T0 + 4000, false).level).toBe(2);
  });

  it("abstention applies no adaptation; 'reset-state' and 'hold-state' differ only in what is resumed", () => {
    for (const onAbstain of ["reset-state", "hold-state"] as const) {
      const p = new AdaptationLevelPolicy(cfg({ minDurationMs: 0, onAbstain }), T0);
      p.step(0.9, T0 + 1, false); p.step(0.9, T0 + 2, false);
      const a = p.step(0.9, T0 + 3, true);
      expect(a).toMatchObject({ level: 0, transition: "abstain", rollback: { from: 2, to: 0, rolledBack: [2, 1], cause: "abstain" } });
      const back = p.step(0.65, T0 + 4, false); // between exit[1] and enter[2]
      expect(back.level).toBe(onAbstain === "reset-state" ? 1 : 2);
    }
  });

  it("revert (the person's request) returns to 0 immediately and blocks re-escalation for the minimum duration", () => {
    const p = new AdaptationLevelPolicy(cfg({ minDurationMs: 500 }), T0);
    p.step(0.9, T0 + 500, false);
    expect(p.revert(T0 + 600)).toMatchObject({ level: 0, transition: "revert", rollback: { from: 1, to: 0, cause: "revert" } });
    expect(p.step(0.9, T0 + 1099, false).level).toBe(0);
    expect(p.step(0.9, T0 + 1100, false).level).toBe(1);
  });

  it("fails closed on invalid S(t)", () => {
    const p = new AdaptationLevelPolicy(cfg(), T0);
    for (const S of [NaN, -0.1, 1.1, Infinity]) expect(() => p.step(S, T0, false)).toThrow(/MECH-LEVEL-003/);
  });
});
