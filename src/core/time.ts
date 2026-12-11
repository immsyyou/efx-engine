/**
 * Core / time — monotonic clock implementations.
 *
 * The engine never reads `Date.now()` directly; it goes through a
 * `Clock`. Production code uses `RealClock`; tests use `FakeClock` for
 * bit-for-bit deterministic outputs.
 */

import type { Clock } from "../types.js";

export class RealClock implements Clock {
  now(): number {
    return Date.now();
  }
}

export class FakeClock implements Clock {
  private current: number;

  constructor(start = 1_000_000) {
    this.current = start;
  }

  now(): number {
    return this.current;
  }

  /** Advance the fake clock by `ms` milliseconds. */
  advance(ms: number): void {
    if (!Number.isFinite(ms) || ms < 0) {
      throw new Error("FakeClock.advance: ms must be a non-negative finite number");
    }
    this.current += ms;
  }

  /** Set the absolute current time. */
  set(ms: number): void {
    if (!Number.isInteger(ms) || ms <= 0) {
      throw new Error("FakeClock.set: ms must be a positive integer");
    }
    this.current = ms;
  }
}
