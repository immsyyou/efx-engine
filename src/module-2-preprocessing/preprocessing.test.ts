import { describe, it, expect } from "vitest";
import { Preprocessor, keyOf, preprocessOnce } from "./index.js";
import { SlidingWindow } from "./window.js";

describe("Module 2 — Preprocessing", () => {
  it("EMA initialises to the first sample value", () => {
    const p = new Preprocessor({ alpha: 0.5, capacity: 4 });
    const out = p.process({
      ts_ms: 1,
      signals: [{ modality: "ui", name: "x", value: 0.8, confidence: 1 }],
      rejected: [],
    });
    expect(out.smoothed[keyOf("ui", "x")]).toBe(0.8);
  });

  it("EMA converges towards a stable input", () => {
    const p = new Preprocessor({ alpha: 0.4, capacity: 8 });
    let v = 0;
    for (let i = 1; i <= 20; i++) {
      const r = p.process({
        ts_ms: i,
        signals: [{ modality: "ui", name: "x", value: 1.0, confidence: 1 }],
        rejected: [],
      });
      v = r.smoothed[keyOf("ui", "x")] ?? 0;
    }
    expect(v).toBeGreaterThan(0.99);
    expect(v).toBeLessThanOrEqual(1.0);
  });

  it("output is deterministic across two identical runs", () => {
    const make = () => new Preprocessor({ alpha: 0.4, capacity: 4 });
    const seq = [0.1, 0.4, 0.7, 0.55, 0.6, 0.65];
    const a = make();
    const b = make();
    const outsA = seq.map((v, i) =>
      a.process({
        ts_ms: i + 1,
        signals: [{ modality: "bio", name: "h", value: v, confidence: 1 }],
        rejected: [],
      }),
    );
    const outsB = seq.map((v, i) =>
      b.process({
        ts_ms: i + 1,
        signals: [{ modality: "bio", name: "h", value: v, confidence: 1 }],
        rejected: [],
      }),
    );
    expect(outsA).toEqual(outsB);
  });

  it("rejects invalid alpha", () => {
    expect(() => new Preprocessor({ alpha: 0 })).toThrow();
    expect(() => new Preprocessor({ alpha: 1.5 })).toThrow();
  });

  it("sample counts track sliding window growth", () => {
    const p = new Preprocessor({ alpha: 0.5, capacity: 3 });
    for (let i = 1; i <= 5; i++) {
      p.process({
        ts_ms: i,
        signals: [{ modality: "ui", name: "x", value: 0.5, confidence: 1 }],
        rejected: [],
      });
    }
    const final = p.process({
      ts_ms: 6,
      signals: [{ modality: "ui", name: "x", value: 0.5, confidence: 1 }],
      rejected: [],
    });
    expect(final.sampleCounts[keyOf("ui", "x")]).toBe(3);
  });

  it("preprocessOnce returns a fully-populated frame", () => {
    const f = preprocessOnce(42, [
      { modality: "ui", name: "x", value: 0.5, confidence: 1 },
      { modality: "bio", name: "y", value: 0.7, confidence: 0.5 },
    ]);
    expect(f.ts_ms).toBe(42);
    expect(Object.keys(f.smoothed)).toEqual(["bio:y", "ui:x"]);
  });
});

describe("SlidingWindow", () => {
  it("enforces capacity", () => {
    const w = new SlidingWindow(3);
    for (let i = 0; i < 10; i++) {
      w.push("k", { ts_ms: i, value: 0, confidence: 1 });
    }
    expect(w.snapshot("k")).toHaveLength(3);
  });

  it("rejects invalid capacity", () => {
    expect(() => new SlidingWindow(0)).toThrow();
    expect(() => new SlidingWindow(5000)).toThrow();
  });
});
