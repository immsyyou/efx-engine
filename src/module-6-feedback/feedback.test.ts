import { describe, it, expect } from "vitest";
import { FeedbackLoop } from "./index.js";
import { RollingScoreStats, PolicyHistogram } from "./learning.js";
import type { AdaptationDecision, CspCore } from "../types.js";

function decision(
  overrides: Partial<AdaptationDecision> = {},
): AdaptationDecision {
  const csp: CspCore = {
    profile: "CSP-Core",
    ts_ms: 100,
    axes: { stress: 0.5, focus: 0.5, fatigue: 0.5 },
  };
  return {
    seq: 1,
    ts_ms: 100,
    csp,
    score: 0.5,
    confidence: 0.8,
    mode: "normal",
    policyId: "default",
    actions: [],
    reevaluated: true,
    rollback: false,
    latencyMs: 1,
    ...overrides,
  };
}

describe("Module 6 — Feedback Loop", () => {
  it("counts ticks, reevaluations, rollbacks", () => {
    const fb = new FeedbackLoop();
    fb.observe(decision({ reevaluated: true }));
    fb.observe(decision({ reevaluated: false }));
    fb.observe(decision({ reevaluated: true, rollback: true }));
    const s = fb.snapshot();
    expect(s.ticks).toBe(3);
    expect(s.reevaluations).toBe(2);
    expect(s.rollbacks).toBe(1);
  });

  it("averages scores and latency correctly", () => {
    const fb = new FeedbackLoop();
    fb.observe(decision({ score: 0.0, latencyMs: 1 }));
    fb.observe(decision({ score: 1.0, latencyMs: 3 }));
    const s = fb.snapshot();
    expect(s.scoreMean).toBeCloseTo(0.5, 6);
    expect(s.latencyMeanMs).toBeCloseTo(2, 6);
  });

  it("emits a stable policy histogram", () => {
    const fb = new FeedbackLoop();
    fb.observe(decision({ policyId: "focus_stress" }));
    fb.observe(decision({ policyId: "focus_stress" }));
    fb.observe(decision({ policyId: "comfort_fatigue" }));
    fb.observe(decision({ policyId: "default" }));
    const s = fb.snapshot();
    expect(s.policies).toEqual([
      { policyId: "comfort_fatigue", count: 1, share: 0.25 },
      { policyId: "default", count: 1, share: 0.25 },
      { policyId: "focus_stress", count: 2, share: 0.5 },
    ]);
  });
});

describe("RollingScoreStats", () => {
  it("rejects invalid capacity", () => {
    expect(() => new RollingScoreStats(0)).toThrow();
    expect(() => new RollingScoreStats(5000)).toThrow();
  });

  it("variance is zero for n < 2", () => {
    const s = new RollingScoreStats(4);
    expect(s.variance()).toBe(0);
    s.add(0.5);
    expect(s.variance()).toBe(0);
  });

  it("computes a non-zero variance for non-constant input", () => {
    const s = new RollingScoreStats(4);
    s.add(0);
    s.add(1);
    expect(s.variance()).toBeGreaterThan(0);
  });

  it("ignores non-finite values", () => {
    const s = new RollingScoreStats(4);
    s.add(NaN);
    s.add(Infinity);
    expect(s.count()).toBe(0);
  });
});

describe("PolicyHistogram", () => {
  it("snapshot is alphabetically sorted by policyId", () => {
    const h = new PolicyHistogram();
    h.hit("z");
    h.hit("a");
    h.hit("a");
    const snap = h.snapshot();
    expect(snap[0]?.policyId).toBe("a");
    expect(snap[1]?.policyId).toBe("z");
  });
});
