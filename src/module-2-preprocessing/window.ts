/**
 * Module 2 — Preprocessing / sliding window.
 *
 * Implements a fixed-capacity ring buffer keyed by `(modality, name)`
 * for temporal aggregation. Pure, deterministic. No randomness.
 *
 * EFX design step 2 (preprocessing).
 */

export interface WindowedSample {
  ts_ms: number;
  value: number;
  confidence: number;
}

export class SlidingWindow {
  private readonly capacity: number;
  private readonly buffers: Map<string, WindowedSample[]>;

  constructor(capacity: number) {
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 4096) {
      throw new Error(
        `SlidingWindow: capacity must be an integer in [1, 4096]`,
      );
    }
    this.capacity = capacity;
    this.buffers = new Map();
  }

  /** Push a sample for the given key. O(1). */
  push(key: string, sample: WindowedSample): void {
    let buf = this.buffers.get(key);
    if (!buf) {
      buf = [];
      this.buffers.set(key, buf);
    }
    buf.push(sample);
    while (buf.length > this.capacity) {
      buf.shift();
    }
  }

  /** Return a (copied) snapshot of the buffer for one key, or `[]`. */
  snapshot(key: string): WindowedSample[] {
    const b = this.buffers.get(key);
    return b ? [...b] : [];
  }

  /** Names of all keys currently held. */
  keys(): string[] {
    return [...this.buffers.keys()].sort();
  }

  /** Reset all buffers. */
  reset(): void {
    this.buffers.clear();
  }
}
