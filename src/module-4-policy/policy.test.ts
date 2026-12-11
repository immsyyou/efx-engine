import { describe, it, expect } from "vitest";
import {
  PolicyEngine,
  defaultPolicies,
  DEFAULT_STABILITY,
  NORMAL_MODE,
} from "./index.js";
import { StabilityGate } from "./stability.js";
import { RollbackTracker } from "./rollback.js";
import type { CspCore } from "../types.js";

function csp(stress: number, focus: number, fatigue: number, ts = 1): CspCore {
  return {
    profile: "CSP-Core",
    ts_ms: ts,
    axes: { stress, focus, fatigue },
  };
}

describe("Module 4 — Policy Engine", () => {
  it("normal axes → default policy", () => {
    const eng = new PolicyEngine();
    const d = eng.evaluate(csp(0.2, 0.8, 0.2), 0.2, 1);
    expect(d.policyId).toBe("default");
    expect(d.mode).toBe(NORMAL_MODE);
    expect(d.reevaluated).toBe(true);
  });

  it("high stress → focus_stress policy", () => {
    const eng = new PolicyEngine();
    const d = eng.evaluate(csp(0.8, 0.5, 0.3), 0.7, 1);
    expect(d.policyId).toBe("focus_stress");
    expect(d.mode).toBe("focus_stress");
  });

  it("high fatigue → comfort_fatigue policy", () => {
    const eng = new PolicyEngine();
    const d = eng.evaluate(csp(0.3, 0.5, 0.8), 0.6, 1);
    expect(d.policyId).toBe("comfort_fatigue");
  });

  it("high stress + high fatigue → safety_critical (priority 1)", () => {
    const eng = new PolicyEngine();
    const d = eng.evaluate(csp(0.9, 0.2, 0.8), 0.85, 1);
    expect(d.policyId).toBe("safety_critical");
    expect(d.actions.some((a) => a.kind === "minimal_layout")).toBe(true);
  });

  it("stability gate holds the decision within window", () => {
    const eng = new PolicyEngine({
      stability: { windowMs: 1000, escalationDelta: 0.5 },
    });
    const d1 = eng.evaluate(csp(0.85, 0.2, 0.2, 100), 0.7, 1);
    expect(d1.reevaluated).toBe(true);
    // Small change, within window
    const d2 = eng.evaluate(csp(0.86, 0.2, 0.2, 200), 0.71, 2);
    expect(d2.reevaluated).toBe(false);
    expect(d2.policyId).toBe(d1.policyId);
  });

  it("large score swing escalates regardless of window", () => {
    const eng = new PolicyEngine({
      stability: { windowMs: 1000, escalationDelta: 0.1 },
    });
    eng.evaluate(csp(0.2, 0.8, 0.2, 100), 0.2, 1);
    const d = eng.evaluate(csp(0.85, 0.2, 0.2, 150), 0.8, 2);
    expect(d.reevaluated).toBe(true);
    expect(d.policyId).toBe("focus_stress");
  });

  it("rollback flag triggers when going from non-default back to default", () => {
    const eng = new PolicyEngine({
      stability: { windowMs: 0, escalationDelta: 0.0 },
    });
    const stressed = eng.evaluate(csp(0.85, 0.3, 0.2, 100), 0.8, 1);
    expect(stressed.mode).toBe("focus_stress");
    const back = eng.evaluate(csp(0.2, 0.8, 0.2, 200), 0.2, 2);
    expect(back.mode).toBe(NORMAL_MODE);
    expect(back.rollback).toBe(true);
  });

  it("defaultPolicies are sorted strictly by priority", () => {
    const ps = [...defaultPolicies];
    for (let i = 1; i < ps.length; i++) {
      expect(ps[i]!.priority).toBeGreaterThan(ps[i - 1]!.priority);
    }
  });

  it("deterministic over 1000 identical evaluations", () => {
    const inputs = csp(0.85, 0.3, 0.2, 100);
    const refEng = new PolicyEngine();
    const reference = refEng.evaluate(inputs, 0.75, 1);
    for (let i = 0; i < 1000; i++) {
      const eng = new PolicyEngine();
      const d = eng.evaluate(inputs, 0.75, 1);
      expect(d).toEqual(reference);
    }
  });
});

describe("StabilityGate", () => {
  it("first call always allows re-decide", () => {
    const g = new StabilityGate(DEFAULT_STABILITY);
    expect(g.shouldReevaluate(0.5, 100)).toBe(true);
  });

  it("rejects invalid params", () => {
    expect(() => new StabilityGate({ windowMs: -1, escalationDelta: 0.1 })).toThrow();
    expect(() => new StabilityGate({ windowMs: 100, escalationDelta: 2 })).toThrow();
  });
});

describe("RollbackTracker", () => {
  it("emits a rollback event on non-normal → normal", () => {
    const r = new RollbackTracker();
    r.transition("focus_stress", 1);
    const ev = r.transition("normal", 2);
    expect(ev).not.toBeNull();
    expect(ev?.from).toBe("focus_stress");
  });

  it("does not emit on normal → normal", () => {
    const r = new RollbackTracker();
    expect(r.transition("normal", 1)).toBeNull();
  });

  it("does not emit on non-normal → non-normal", () => {
    const r = new RollbackTracker();
    r.transition("focus_stress", 1);
    expect(r.transition("comfort_fatigue", 2)).toBeNull();
  });
});
