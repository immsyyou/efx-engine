/*
 * Tests of the EFX mechanisms: confidence abstention (θ), confidence-weighted
 * fusion, controlled adjustment, latency objective and session discipline.
 */
import { describe, it, expect } from "vitest";
import { checkConfidence, validateAbstentionConfig, thetaIsEffectiveWithEngine, ENGINE_CONFIDENCE_FLOOR } from "../abstention.js";
import { EfxMechanisms, type MechanismsConfig } from "../pipeline.js";
import { confidenceWeightedFusion } from "../fusion.js";
import { ControlledAdjuster } from "../learning.js";
import { LatencyMonitor } from "../latency.js";
import { LOV_2025_08_13_THRESHOLDS } from "../profiles.js";

const T0 = 1_700_000_000_000;
// Test-only θ and durations (arbitrary test inputs, not proposals).
const CFG: MechanismsConfig = { abstention: { theta: 0.6 }, levels: { ...LOV_2025_08_13_THRESHOLDS, minDurationMs: 0, onAbstain: "reset-state" } };
const view = (score: number, confidence: number, ts: number, axes = { stress: 0.5, focus: 0.5, fatigue: 0.5 }) => ({ ts_ms: ts, score, confidence, csp: { axes } });
const prng = (seed: number) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

describe("abstention θ (item 10)", () => {
  it("θ has no default and must be in (0, 1]", () => {
    for (const bad of [undefined, {}, { theta: 0 }, { theta: 1.5 }, { theta: NaN }]) expect(() => validateAbstentionConfig(bad as any)).toThrow(/MECH-ABST-001/);
    expect(() => new EfxMechanisms({ ...CFG, abstention: undefined as any }, T0)).toThrow(/MECH-ABST-001/);
  });

  it("below θ: no adaptation and a traced abstention (X-1); invalid confidence fails closed", () => {
    const m = new EfxMechanisms(CFG, T0);
    expect(m.observe(view(0.9, 0.9, T0 + 1)).level).toBe(1);
    const a = m.observe(view(0.9, 0.59, T0 + 2));
    expect(a).toMatchObject({ level: 0, abstained: true, abstainReason: "confidence-below-theta", transition: "abstain", rollback: { from: 1, to: 0, cause: "abstain" } });
    expect(checkConfidence(NaN, { theta: 0.5 })).toEqual({ abstain: true, reason: "confidence-invalid" });
  });

  it("a lower confidence never gives a higher level from the same state (X-2, 2000 random states)", () => {
    const rnd = prng(42);
    for (let k = 0; k < 2000; k++) {
      const history = Array.from({ length: 1 + Math.floor(rnd() * 12) }, () => [rnd(), 0.3 + rnd() * 0.7] as const);
      const S = rnd(), c = 0.3 + rnd() * 0.7, lower = 0.3 + rnd() * (c - 0.3);
      const onAbstain = rnd() < 0.5 ? "reset-state" as const : "hold-state" as const;
      const run = (conf: number) => {
        const m = new EfxMechanisms({ ...CFG, levels: { ...CFG.levels, onAbstain } }, T0);
        history.forEach(([s, cc], i) => m.observe(view(s, cc, T0 + (i + 1) * 100)));
        return m.observe(view(S, conf, T0 + 10_000)).level;
      };
      expect(run(lower)).toBeLessThanOrEqual(run(c));
    }
  });

  it("with the canonical engine (confidence floored at 0.3) a θ ≤ 0.3 could never trigger: reported, not silent", () => {
    expect(ENGINE_CONFIDENCE_FLOOR).toBe(0.3);
    expect(thetaIsEffectiveWithEngine(0.3)).toBe(false);
    expect(thetaIsEffectiveWithEngine(0.31)).toBe(true);
  });
});


describe("confidence-weighted fusion (item 1(c)) — module only, not wired (D-B6)", () => {
  const base = [{ key: "ui", value: 0.9, weight: 0.5, confidence: 1 }, { key: "context", value: 0.1, weight: 0.5, confidence: 1 }];
  it("lowering a modality's confidence lowers its contribution", () => {
    const r1 = confidenceWeightedFusion(base) as any;
    const r2 = confidenceWeightedFusion([{ ...base[0]!, confidence: 0.2 }, base[1]!]) as any;
    expect(r1.value).toBeCloseTo(0.5, 12);
    expect(r2.effectiveWeights.ui).toBeLessThan(r1.effectiveWeights.ui);
    expect(r2.value).toBeLessThan(r1.value);
  });
  it("an absent or zero-confidence modality is re-weighted away; nothing confident -> abstention, no invented value (X-3)", () => {
    expect((confidenceWeightedFusion([base[0]!]) as any).value).toBeCloseTo(0.9, 12);
    expect((confidenceWeightedFusion([base[0]!, { ...base[1]!, confidence: 0 }]) as any).value).toBeCloseTo(0.9, 12);
    expect(confidenceWeightedFusion(base.map((b) => ({ ...b, confidence: 0 })))).toEqual({ abstained: true, reason: "no-confident-contribution" });
    expect(confidenceWeightedFusion([])).toEqual({ abstained: true, reason: "no-confident-contribution" });
  });
  it("rejects invalid or duplicate inputs", () => {
    expect(() => confidenceWeightedFusion([{ ...base[0]!, value: 2 }])).toThrow(/MECH-FUSION-002/);
    expect(() => confidenceWeightedFusion([base[0]!, base[0]!])).toThrow(/MECH-FUSION-001/);
  });
});

describe("controlled adjustment (item 1(f)) — infrastructure, no built-in rule (D-B7)", () => {
  const levels = CFG.levels;
  const testRule = (fb: { kind: string }) => (fb.kind === "revert" ? 0.02 : -0.01); // test-only rule
  it("is off unless explicitly configured, accepts explicit feedback only, stays bounded, logged and undoable", () => {
    expect(() => new ControlledAdjuster(undefined as any)).toThrow(/MECH-LEARN-001/);
    expect(() => new ControlledAdjuster({ maxOffset: 0.05 } as any)).toThrow(/MECH-LEARN-001/);
    const a = new ControlledAdjuster({ maxOffset: 0.05, rule: testRule });
    expect(() => a.feedback({ kind: "guessed-frustration" } as any, levels)).toThrow(/MECH-LEARN-003/);
    for (let i = 0; i < 10; i++) a.feedback({ kind: "revert", ts: T0 + i }, levels);
    expect(a.currentOffset).toBe(0.05); // bounded
    expect(a.adjusted(levels).enter).toEqual([0.4, 0.65, 0.85]);
    expect(a.history().filter((r) => r.applied)).toHaveLength(3);
    a.undo();
    expect(a.currentOffset).toBe(0.04);
  });
  it("refuses an adjustment that would break the level invariants, and forgets everything at session end", () => {
    const a = new ControlledAdjuster({ maxOffset: 0.5, rule: () => 0.3 });
    expect(a.feedback({ kind: "revert", ts: T0 }, levels)).toMatchObject({ applied: false, reason: "invariants" }); // 0.8 + 0.3 > 1
    expect(a.currentOffset).toBe(0);
    a.feedback({ kind: "revert", ts: T0 }, { ...levels }); // rule() = 0.3 refused again; force a small valid one below
    const b = new ControlledAdjuster({ maxOffset: 0.05, rule: () => 0.01 });
    b.feedback({ kind: "revert", ts: T0 }, levels);
    expect(b.currentOffset).toBe(0.01);
    b.close();
    expect(b.currentOffset).toBe(0); // nothing kept after the session
    expect(b.history()).toEqual([]);
    a.close();
    expect(a.history()).toEqual([]);
    expect(() => a.feedback({ kind: "accept", ts: T0 }, levels)).toThrow(/MECH-LEARN-002/);
  });
});

describe("latency objective P95 < L (L undefined: D-B8)", () => {
  it("computes nearest-rank percentiles and checks an explicit budget only", () => {
    const m = new LatencyMonitor();
    for (let i = 1; i <= 100; i++) m.record(i);
    expect(m.report()).toEqual({ n: 100, p50: 50, p95: 95, max: 100 });
    const small = new LatencyMonitor();
    for (let i = 1; i <= 10; i++) small.record(i * 10);
    expect(small.report()).toMatchObject({ n: 10, p50: 50, p95: 100 }); // nearest rank: ceil(0.95 * 10) = 10th value
    expect(m.report(96)).toMatchObject({ withinBudget: true });
    expect(m.report(95)).toMatchObject({ withinBudget: false });
    expect(() => m.report(0)).toThrow(/MECH-LAT-003/);
    expect(() => m.record(NaN)).toThrow(/MECH-LAT-002/);
  });
});

describe("session discipline", () => {
  it("time must not go backwards; a closed session refuses input", () => {
    const m = new EfxMechanisms(CFG, T0);
    m.observe(view(0.1, 0.9, T0 + 10));
    expect(() => m.observe(view(0.1, 0.9, T0 + 9))).toThrow(/MECH-PIPE-002/);
    m.close();
    expect(() => m.observe(view(0.1, 0.9, T0 + 20))).toThrow(/MECH-PIPE-001/);
  });
});
