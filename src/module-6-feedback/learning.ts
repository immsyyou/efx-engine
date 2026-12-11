/**
 * Module 6 — Bounded local learning.
 *
 * EFX design step 6 (feedback loop) — explicitly NOT using any LLM
 * at runtime.
 *
 * This is a tiny rolling statistics estimator: it tracks the running
 * mean and variance of the cognitive score S(t) and the proportion of
 * each policy id observed. Bounded memory, no random.
 */

export interface RunningStats {
  /** Number of samples so far. */
  n: number;
  /** Running mean. */
  mean: number;
  /** Running M2 (Welford accumulator). */
  m2: number;
}

export class RollingScoreStats {
  private readonly capacity: number;
  private readonly samples: number[];
  private stats: RunningStats;

  constructor(capacity = 256) {
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 4096) {
      throw new Error("RollingScoreStats: capacity must be in [1, 4096]");
    }
    this.capacity = capacity;
    this.samples = [];
    this.stats = { n: 0, mean: 0, m2: 0 };
  }

  add(x: number): void {
    if (!Number.isFinite(x)) return;
    this.samples.push(x);
    if (this.samples.length > this.capacity) {
      this.samples.shift();
    }
    // Recompute Welford over the current window — deterministic.
    let n = 0;
    let mean = 0;
    let m2 = 0;
    for (const s of this.samples) {
      n++;
      const delta = s - mean;
      mean += delta / n;
      const delta2 = s - mean;
      m2 += delta * delta2;
    }
    this.stats = { n, mean, m2 };
  }

  /** Sample variance (Bessel-corrected). 0 if n < 2. */
  variance(): number {
    if (this.stats.n < 2) return 0;
    return this.stats.m2 / (this.stats.n - 1);
  }

  mean(): number {
    return this.stats.mean;
  }

  count(): number {
    return this.stats.n;
  }
}

export class PolicyHistogram {
  private readonly counts: Map<string, number>;

  constructor() {
    this.counts = new Map();
  }

  hit(policyId: string): void {
    this.counts.set(policyId, (this.counts.get(policyId) ?? 0) + 1);
  }

  /**
   * Sorted snapshot of per-policy counts. Order is stable
   * (alphabetical by id) for determinism.
   */
  snapshot(): Array<{ policyId: string; count: number; share: number }> {
    const total = [...this.counts.values()].reduce((s, x) => s + x, 0);
    return [...this.counts.entries()]
      .map(([policyId, count]) => ({
        policyId,
        count,
        share: total === 0 ? 0 : count / total,
      }))
      .sort((a, b) => (a.policyId < b.policyId ? -1 : a.policyId > b.policyId ? 1 : 0));
  }
}
