/**
 * Module 2 — Preprocessing.
 *
 * Applies, deterministically:
 *   - Per-key sliding window (default capacity 16).
 *   - EMA (exponential moving average) smoothing per key.
 *   - Aggregation back into a normalized frame consumed by Module 3.
 *
 * EFX design step 2.
 */

import type { Modality } from "../types.js";
import type { AcquisitionResult, NormalizedSignal } from "../module-1-acquisition/index.js";
import { SlidingWindow } from "./window.js";

export interface PreprocessedFrame {
  ts_ms: number;
  /** Per-key smoothed value in [0, 1]. Key format: "modality:name". */
  smoothed: Record<string, number>;
  /** Per-key smoothed confidence in [0, 1]. */
  smoothedConfidence: Record<string, number>;
  /** Number of historical samples per key (used by §3 confidence). */
  sampleCounts: Record<string, number>;
}

/** EMA smoothing factor; lower = smoother. Must be in (0, 1]. */
const DEFAULT_ALPHA = 0.4;
const DEFAULT_CAPACITY = 16;

export interface PreprocessorOptions {
  /** Sliding window capacity per key. */
  capacity?: number;
  /** EMA factor. */
  alpha?: number;
}

export class Preprocessor {
  private readonly window: SlidingWindow;
  private readonly alpha: number;
  private readonly emaValue: Map<string, number>;
  private readonly emaConf: Map<string, number>;

  constructor(opts?: PreprocessorOptions) {
    this.window = new SlidingWindow(opts?.capacity ?? DEFAULT_CAPACITY);
    this.alpha = opts?.alpha ?? DEFAULT_ALPHA;
    if (this.alpha <= 0 || this.alpha > 1) {
      throw new Error("Preprocessor: alpha must be in (0, 1]");
    }
    this.emaValue = new Map();
    this.emaConf = new Map();
  }

  /** Reset all internal state. */
  reset(): void {
    this.window.reset();
    this.emaValue.clear();
    this.emaConf.clear();
  }

  /**
   * Process a single acquisition tick. Deterministic and side-effect-free
   * for the caller (internal EMA state is updated).
   */
  process(input: AcquisitionResult): PreprocessedFrame {
    const smoothed: Record<string, number> = {};
    const smoothedConfidence: Record<string, number> = {};
    const sampleCounts: Record<string, number> = {};

    for (const sig of input.signals) {
      const key = keyOf(sig.modality, sig.name);
      this.window.push(key, {
        ts_ms: input.ts_ms,
        value: sig.value,
        confidence: sig.confidence,
      });
      const newValue = ema(this.emaValue.get(key), sig.value, this.alpha);
      const newConf = ema(this.emaConf.get(key), sig.confidence, this.alpha);
      this.emaValue.set(key, newValue);
      this.emaConf.set(key, newConf);
      smoothed[key] = newValue;
      smoothedConfidence[key] = newConf;
      sampleCounts[key] = this.window.snapshot(key).length;
    }

    // Stable sort of output keys for determinism (object key order
    // affects iteration in some JSON serializers).
    const sortedKeys = Object.keys(smoothed).sort();
    const out: PreprocessedFrame = {
      ts_ms: input.ts_ms,
      smoothed: {},
      smoothedConfidence: {},
      sampleCounts: {},
    };
    for (const k of sortedKeys) {
      out.smoothed[k] = smoothed[k]!;
      out.smoothedConfidence[k] = smoothedConfidence[k]!;
      out.sampleCounts[k] = sampleCounts[k]!;
    }
    return out;
  }
}

export function keyOf(modality: Modality, name: string): string {
  return `${modality}:${name}`;
}

/** EMA update: new = alpha*x + (1-alpha)*prev. */
function ema(prev: number | undefined, x: number, alpha: number): number {
  if (prev === undefined) return x;
  return alpha * x + (1 - alpha) * prev;
}

/** Convenience: convert a NormalizedSignal[] tick into a one-shot frame. */
export function preprocessOnce(
  ts_ms: number,
  signals: NormalizedSignal[],
): PreprocessedFrame {
  const p = new Preprocessor();
  return p.process({ ts_ms, signals, rejected: [] });
}
