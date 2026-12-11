import { describe, it, expect } from "vitest";
import { applyEnvelope, DEFAULT_ENVELOPE, buildAdaptationDecision } from "./index.js";
import type { AdaptationAction, CspCore } from "../types.js";

describe("Module 5 — Adaptation envelope", () => {
  it("clamps magnitudes to [0, 1]", () => {
    const actions: AdaptationAction[] = [
      { channel: "ui", kind: "dim", magnitude: 1.5 },
      { channel: "ui", kind: "boost", magnitude: -0.2 },
      { channel: "audio", kind: "soften", magnitude: 0.7 },
    ];
    const out = applyEnvelope(actions);
    expect(out.find((a) => a.kind === "dim")?.magnitude).toBe(1);
    expect(out.find((a) => a.kind === "boost")?.magnitude).toBe(0);
    expect(out.find((a) => a.kind === "soften")?.magnitude).toBe(0.7);
  });

  it("drops non-finite magnitudes", () => {
    const out = applyEnvelope([
      { channel: "ui", kind: "a", magnitude: NaN },
      { channel: "ui", kind: "b", magnitude: Infinity },
      { channel: "ui", kind: "c", magnitude: 0.5 },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]?.kind).toBe("c");
  });

  it("sorts by (channel, kind) for determinism", () => {
    const out = applyEnvelope([
      { channel: "ui", kind: "z", magnitude: 0.1 },
      { channel: "audio", kind: "a", magnitude: 0.2 },
      { channel: "ui", kind: "a", magnitude: 0.3 },
    ]);
    expect(out.map((a) => `${a.channel}:${a.kind}`)).toEqual([
      "audio:a",
      "ui:a",
      "ui:z",
    ]);
  });

  it("truncates to maxActions", () => {
    const inputs: AdaptationAction[] = [];
    for (let i = 0; i < 20; i++) {
      inputs.push({
        channel: "ui",
        kind: `k${i.toString().padStart(2, "0")}`,
        magnitude: 0.5,
      });
    }
    const out = applyEnvelope(inputs, { maxActions: 5 });
    expect(out).toHaveLength(5);
  });

  it("DEFAULT_ENVELOPE caps at 8 actions", () => {
    expect(DEFAULT_ENVELOPE.maxActions).toBe(8);
  });

  it("buildAdaptationDecision composes the expected fields", () => {
    const csp: CspCore = {
      profile: "CSP-Core",
      ts_ms: 1234,
      axes: { stress: 0.5, focus: 0.5, fatigue: 0.5 },
    };
    const dec = buildAdaptationDecision({
      seq: 42,
      ts_ms: 1234,
      csp,
      score: 0.6,
      confidence: 0.8,
      latencyMs: 1.2,
      decision: {
        mode: "focus_stress",
        policyId: "focus_stress",
        actions: [{ channel: "ui", kind: "hide_sidebar", magnitude: 1 }],
        claims: ["claim 4"],
        reevaluated: true,
        rollback: false,
      },
    });
    expect(dec.seq).toBe(42);
    expect(dec.mode).toBe("focus_stress");
    expect(dec.actions).toHaveLength(1);
    expect(dec.actions[0]?.kind).toBe("hide_sidebar");
  });
});
