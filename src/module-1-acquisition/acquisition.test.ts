import { describe, it, expect } from "vitest";
import { acquire } from "./index.js";
import { isKnownSignal, KNOWN_SIGNALS } from "./sources.js";

describe("Module 1 — Acquisition", () => {
  it("accepts a well-formed input and clamps values to [0, 1]", () => {
    const result = acquire({
      ts_ms: 1000,
      signals: [
        { modality: "ui", name: "click_rate", value: 1.5 },
        { modality: "bio", name: "heart_rate_norm", value: -0.2 },
        { modality: "context", name: "task_load", value: 0.42 },
      ],
    });
    expect(result.signals).toHaveLength(3);
    // Output is sorted by (modality, name):
    //   [0] bio:heart_rate_norm  → clamped from -0.2 → 0
    //   [1] context:task_load    → 0.42 (untouched)
    //   [2] ui:click_rate        → clamped from 1.5 → 1
    expect(result.signals[0]?.modality).toBe("bio");
    expect(result.signals[0]?.value).toBe(0);
    expect(result.signals[1]?.modality).toBe("context");
    expect(result.signals[1]?.value).toBe(0.42);
    expect(result.signals[2]?.modality).toBe("ui");
    expect(result.signals[2]?.value).toBe(1);
  });

  it("rejects ts_ms <= 0 or non-integer", () => {
    expect(() => acquire({ ts_ms: 0, signals: [] })).toThrow(/ts_ms/);
    expect(() => acquire({ ts_ms: -1, signals: [] })).toThrow(/ts_ms/);
    expect(() => acquire({ ts_ms: 3.14, signals: [] })).toThrow(/ts_ms/);
  });

  it("rejects unknown modalities and invalid entries", () => {
    const r = acquire({
      ts_ms: 100,
      signals: [
        { modality: "xx" as never, name: "abc", value: 0.5 },
        { modality: "ui", name: "", value: 0.5 },
        { modality: "ui", name: "click_rate", value: NaN },
        { modality: "bio", name: "hr", value: 0.5 },
      ],
    });
    expect(r.signals).toHaveLength(1);
    expect(r.signals[0]?.modality).toBe("bio");
    expect(r.rejected.length).toBeGreaterThan(0);
  });

  it("deduplicates by (modality, name) keeping the last entry", () => {
    const r = acquire({
      ts_ms: 100,
      signals: [
        { modality: "ui", name: "click_rate", value: 0.1 },
        { modality: "ui", name: "click_rate", value: 0.9 },
      ],
    });
    expect(r.signals).toHaveLength(1);
    expect(r.signals[0]?.value).toBe(0.9);
  });

  it("output is deterministically ordered (modality, name)", () => {
    const r1 = acquire({
      ts_ms: 100,
      signals: [
        { modality: "context", name: "task_load", value: 0.5 },
        { modality: "ui", name: "click_rate", value: 0.5 },
        { modality: "bio", name: "heart_rate_norm", value: 0.5 },
      ],
    });
    const r2 = acquire({
      ts_ms: 100,
      signals: [
        { modality: "ui", name: "click_rate", value: 0.5 },
        { modality: "bio", name: "heart_rate_norm", value: 0.5 },
        { modality: "context", name: "task_load", value: 0.5 },
      ],
    });
    expect(r1.signals.map((s) => `${s.modality}:${s.name}`)).toEqual(
      r2.signals.map((s) => `${s.modality}:${s.name}`),
    );
    expect(r1.signals[0]?.modality).toBe("bio");
    expect(r1.signals[1]?.modality).toBe("context");
    expect(r1.signals[2]?.modality).toBe("ui");
  });

  it("confidence defaults to 1 and is clamped", () => {
    const r = acquire({
      ts_ms: 100,
      signals: [
        { modality: "ui", name: "a", value: 0.5 },
        { modality: "ui", name: "b", value: 0.5, confidence: 2 },
        { modality: "ui", name: "c", value: 0.5, confidence: -0.5 },
      ],
    });
    const byName = Object.fromEntries(r.signals.map((s) => [s.name, s]));
    expect(byName.a?.confidence).toBe(1);
    expect(byName.b?.confidence).toBe(1);
    expect(byName.c?.confidence).toBe(0);
  });

  it("sources taxonomy is non-empty for each modality", () => {
    expect(KNOWN_SIGNALS.ui.length).toBeGreaterThan(0);
    expect(KNOWN_SIGNALS.bio.length).toBeGreaterThan(0);
    expect(KNOWN_SIGNALS.context.length).toBeGreaterThan(0);
    expect(isKnownSignal("ui", "click_rate")).toBe(true);
    expect(isKnownSignal("ui", "totally_new_signal")).toBe(false);
  });
});
