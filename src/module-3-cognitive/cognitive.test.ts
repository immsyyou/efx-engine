import { describe, it, expect } from "vitest";
import { evaluateCognitive } from "./index.js";
import { buildCsp } from "./csp.js";
import { computeConfidence } from "./confidence.js";
import { keyOf, preprocessOnce } from "../module-2-preprocessing/index.js";

function makeFrame(values: Record<string, number>, conf = 1, count = 4) {
  return {
    ts_ms: 1000,
    smoothed: values,
    smoothedConfidence: Object.fromEntries(
      Object.keys(values).map((k) => [k, conf]),
    ),
    sampleCounts: Object.fromEntries(
      Object.keys(values).map((k) => [k, count]),
    ),
  };
}

describe("Module 3 — Cognitive Engine", () => {
  it("evaluateCognitive produces CSP-Core with all axes in [0, 1]", () => {
    const frame = makeFrame({
      [keyOf("bio", "heart_rate_norm")]: 0.5,
      [keyOf("bio", "gsr_norm")]: 0.5,
      [keyOf("bio", "respiration_norm")]: 0.5,
      [keyOf("bio", "hrv_norm")]: 0.5,
      [keyOf("bio", "eye_blink_rate")]: 0.5,
    });
    const out = evaluateCognitive(frame);
    expect(out.csp.profile).toBe("CSP-Core");
    expect(out.csp.ts_ms).toBe(1000);
    for (const v of Object.values(out.csp.axes)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
    expect(out.score).toBeGreaterThanOrEqual(0);
    expect(out.score).toBeLessThanOrEqual(1);
  });

  it("is deterministic over 1000 identical evaluations", () => {
    const frame = makeFrame({
      [keyOf("bio", "heart_rate_norm")]: 0.72,
      [keyOf("bio", "gsr_norm")]: 0.55,
      [keyOf("ui", "error_rate")]: 0.3,
      [keyOf("context", "task_load")]: 0.6,
    });
    const reference = evaluateCognitive(frame);
    for (let i = 0; i < 1000; i++) {
      const out = evaluateCognitive(frame);
      expect(out).toEqual(reference);
    }
  });

  it("handles missing modalities without crashing", () => {
    const frame = makeFrame({
      [keyOf("ui", "click_rate")]: 0.5,
    });
    const out = evaluateCognitive(frame);
    expect(out.csp.axes.stress).toBe(0); // no stress signal present
    expect(out.csp.axes.fatigue).toBe(0); // no fatigue signal present
    expect(out.csp.axes.focus).toBe(1); // 1 - 0 - 0
  });

  it("higher biometric stress signals → higher stress axis", () => {
    const low = evaluateCognitive(
      makeFrame({
        [keyOf("bio", "heart_rate_norm")]: 0.1,
        [keyOf("bio", "gsr_norm")]: 0.1,
      }),
    );
    const high = evaluateCognitive(
      makeFrame({
        [keyOf("bio", "heart_rate_norm")]: 0.9,
        [keyOf("bio", "gsr_norm")]: 0.9,
      }),
    );
    expect(high.csp.axes.stress).toBeGreaterThan(low.csp.axes.stress);
    expect(high.score).toBeGreaterThan(low.score);
  });

  it("focus is inversely related to stress + fatigue", () => {
    const calm = evaluateCognitive(
      makeFrame({
        [keyOf("bio", "heart_rate_norm")]: 0.1,
        [keyOf("bio", "gsr_norm")]: 0.1,
        [keyOf("bio", "eye_blink_rate")]: 0.1,
      }),
    );
    const tired = evaluateCognitive(
      makeFrame({
        [keyOf("bio", "heart_rate_norm")]: 0.9,
        [keyOf("bio", "gsr_norm")]: 0.9,
        [keyOf("bio", "eye_blink_rate")]: 0.9,
      }),
    );
    expect(calm.csp.axes.focus).toBeGreaterThan(tired.csp.axes.focus);
  });

  it("end-to-end via preprocessOnce produces a valid CSP", () => {
    const frame = preprocessOnce(1234, [
      { modality: "bio", name: "heart_rate_norm", value: 0.7, confidence: 1 },
      { modality: "bio", name: "gsr_norm", value: 0.6, confidence: 1 },
      { modality: "bio", name: "eye_blink_rate", value: 0.4, confidence: 1 },
      { modality: "ui", name: "error_rate", value: 0.2, confidence: 1 },
    ]);
    const out = evaluateCognitive(frame);
    expect(out.csp.ts_ms).toBe(1234);
    expect(out.confidence).toBeGreaterThanOrEqual(0.3);
    expect(out.confidence).toBeLessThanOrEqual(1);
  });
});

describe("computeConfidence", () => {
  it("returns minimum confidence with no signals", () => {
    const c = computeConfidence({
      smoothedConfidence: {},
      sampleCounts: {},
      smoothed: {},
    });
    expect(c).toBe(0.3);
  });

  it("returns higher confidence for coherent, mature, well-trusted signals", () => {
    const a = computeConfidence({
      smoothedConfidence: { "ui:x": 1, "bio:y": 1 },
      sampleCounts: { "ui:x": 8, "bio:y": 8 },
      smoothed: { "ui:x": 0.5, "bio:y": 0.5 },
    });
    const b = computeConfidence({
      smoothedConfidence: { "ui:x": 0.3, "bio:y": 0.3 },
      sampleCounts: { "ui:x": 1, "bio:y": 1 },
      smoothed: { "ui:x": 0, "bio:y": 1 },
    });
    expect(a).toBeGreaterThan(b);
  });
});

describe("buildCsp", () => {
  it("renormalises weights when only a subset of signals is present", () => {
    const csp = buildCsp(
      makeFrame({ [keyOf("bio", "heart_rate_norm")]: 1.0 }),
    );
    // Only HR signal present with weight 0.30 of stress; renorm → 1.0
    expect(csp.axes.stress).toBe(1.0);
  });
});
