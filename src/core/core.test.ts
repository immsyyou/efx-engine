import { describe, it, expect } from "vitest";
import { EfxEngine } from "./engine.js";
import { FakeClock, RealClock } from "./time.js";
import { AuditLedger } from "./audit.js";
import {
  hashHex,
  canonicalEncode,
  keypairFromSeed,
  signMessage,
  verifyMessage,
  deriveKey,
  toHex,
  fromHex,
} from "./crypto.js";

describe("Core / time", () => {
  it("FakeClock returns the configured start and advances correctly", () => {
    const c = new FakeClock(1_000);
    expect(c.now()).toBe(1_000);
    c.advance(500);
    expect(c.now()).toBe(1_500);
  });

  it("FakeClock rejects bad inputs", () => {
    const c = new FakeClock();
    expect(() => c.advance(-1)).toThrow();
    expect(() => c.set(0)).toThrow();
    expect(() => c.set(1.5)).toThrow();
  });

  it("RealClock returns a positive integer", () => {
    const r = new RealClock();
    expect(Number.isInteger(r.now())).toBe(true);
    expect(r.now()).toBeGreaterThan(0);
  });
});

describe("Core / crypto", () => {
  it("hex round-trip", () => {
    const data = new Uint8Array([1, 2, 255, 16, 0]);
    expect(fromHex(toHex(data))).toEqual(data);
  });

  it("hashHex is stable for the same input", () => {
    expect(hashHex("hello")).toBe(hashHex("hello"));
    expect(hashHex("hello")).not.toBe(hashHex("world"));
  });

  it("canonicalEncode produces sorted keys", () => {
    const a = canonicalEncode({ b: 1, a: 2 });
    const b = canonicalEncode({ a: 2, b: 1 });
    expect(a).toEqual(b);
  });

  it("Ed25519 sign/verify round-trip", async () => {
    const seed = new Uint8Array(32);
    for (let i = 0; i < 32; i++) seed[i] = i;
    const kp = await keypairFromSeed(seed);
    const msg = new TextEncoder().encode("efx test message");
    const sig = await signMessage(kp.privateKey, msg);
    expect(await verifyMessage(kp.publicKey, msg, sig)).toBe(true);
    // Tamper test
    const wrong = new TextEncoder().encode("efx wrong message");
    expect(await verifyMessage(kp.publicKey, wrong, sig)).toBe(false);
  });

  it("Same seed produces same keypair (deterministic)", async () => {
    const seed = new Uint8Array(32);
    for (let i = 0; i < 32; i++) seed[i] = 7;
    const a = await keypairFromSeed(seed);
    const b = await keypairFromSeed(seed);
    expect(a.publicKey).toEqual(b.publicKey);
  });

  it("HKDF-SHA256 produces deterministic output", () => {
    const ikm = new Uint8Array([0, 1, 2, 3]);
    const salt = new Uint8Array([4, 5, 6, 7]);
    const info = new Uint8Array([8, 9]);
    const a = deriveKey(ikm, salt, info, 32);
    const b = deriveKey(ikm, salt, info, 32);
    expect(a).toEqual(b);
    expect(a.length).toBe(32);
  });
});

describe("Core / audit ledger (WORM)", () => {
  it("appends and verifies a chain", () => {
    const led = new AuditLedger();
    led.append(100, { kind: "DECISION", seq: 1, mode: "normal", policyId: "default", score: 0.1, confidence: 0.8 });
    led.append(200, { kind: "DECISION", seq: 2, mode: "focus_stress", policyId: "focus_stress", score: 0.7, confidence: 0.9 });
    const v = led.verify();
    expect(v.ok).toBe(true);
  });

  it("rejects forged chains on import", () => {
    const led = new AuditLedger();
    const e1 = led.append(100, { kind: "DECISION", seq: 1, mode: "n", policyId: "default", score: 0, confidence: 1 });
    const snap = [{ ...e1, thisHash: "0".repeat(64) }];
    expect(() => new AuditLedger(snap)).toThrow();
  });

  it("snapshot is independent (mutation does not affect the ledger)", () => {
    const led = new AuditLedger();
    led.append(100, { kind: "DECISION", seq: 1, mode: "normal", policyId: "default", score: 0, confidence: 1 });
    const snap = led.snapshot();
    snap[0]!.payload.score = 99;
    expect(led.snapshot()[0]!.payload.score).toBe(0);
  });
});

describe("EfxEngine — orchestration", () => {
  it("produces a decision with finite latency and bounded numbers", () => {
    const eng = new EfxEngine({ clock: new FakeClock(1_000_000) });
    const d = eng.process({
      ts_ms: 1_000_000,
      signals: [
        { modality: "bio", name: "heart_rate_norm", value: 0.5 },
        { modality: "bio", name: "gsr_norm", value: 0.5 },
        { modality: "bio", name: "eye_blink_rate", value: 0.5 },
      ],
    });
    expect(d.score).toBeGreaterThanOrEqual(0);
    expect(d.score).toBeLessThanOrEqual(1);
    expect(d.confidence).toBeGreaterThanOrEqual(0.3);
    expect(d.confidence).toBeLessThanOrEqual(1);
    expect(Number.isFinite(d.latencyMs)).toBe(true);
    expect(d.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it("monotonic seq increments per process()", () => {
    const eng = new EfxEngine({ clock: new FakeClock() });
    const d1 = eng.process({
      ts_ms: 1, signals: [{ modality: "ui", name: "x", value: 0.1 }],
    });
    const d2 = eng.process({
      ts_ms: 2, signals: [{ modality: "ui", name: "x", value: 0.2 }],
    });
    expect(d2.seq).toBe(d1.seq + 1);
  });

  it("audit ledger contains bootstrap + per-tick entries and verifies", () => {
    const eng = new EfxEngine({ clock: new FakeClock() });
    for (let i = 1; i <= 5; i++) {
      eng.process({
        ts_ms: 1000 + i,
        signals: [{ modality: "ui", name: "x", value: i / 10 }],
      });
    }
    const led = eng.auditLedger();
    expect(led.size()).toBe(6); // 1 bootstrap + 5 decisions
    expect(led.verify().ok).toBe(true);
  });

  it("scenario produces a rollback marker on returning to normal", () => {
    const eng = new EfxEngine({
      clock: new FakeClock(),
      stability: { windowMs: 0, escalationDelta: 0 },
    });
    eng.process({
      ts_ms: 100,
      signals: [
        { modality: "bio", name: "heart_rate_norm", value: 0.9 },
        { modality: "bio", name: "gsr_norm", value: 0.9 },
      ],
    });
    const back = eng.process({
      ts_ms: 200,
      signals: [
        { modality: "bio", name: "heart_rate_norm", value: 0.1 },
        { modality: "bio", name: "gsr_norm", value: 0.1 },
      ],
    });
    expect(back.rollback).toBe(true);
  });

  it("feedback snapshot tracks observed decisions", () => {
    const eng = new EfxEngine({ clock: new FakeClock() });
    for (let i = 1; i <= 4; i++) {
      eng.process({
        ts_ms: i,
        signals: [{ modality: "ui", name: "x", value: 0.5 }],
      });
    }
    const snap = eng.feedbackSnapshot();
    expect(snap.ticks).toBe(4);
  });
});
