/**
 * Mechanism M-LAT — latency objective "P95 < L ms".
 *
 * Origin: EFX technical description of 11/08/2025, Detailed Description §5
 * ("within latency constraints (e.g., P95 < L ms)"), items 1(d), 7.
 * Matrix T-27. L is NOT defined in the application: no default here (D-B8).
 *
 * Measurements are wall-clock and therefore NEVER part of decisions, proofs or
 * the deterministic demo digest.
 */
export type LatencyReport = { n: number; p50: number; p95: number; max: number; budgetMs?: number; withinBudget?: boolean };

export class LatencyMonitor {
  private readonly samples: number[] = [];
  constructor(private readonly capacity = 10_000) {
    if (!Number.isSafeInteger(capacity) || capacity < 1) throw new Error("MECH-LAT-001: capacity must be a positive integer");
  }

  record(ms: number): void {
    if (!Number.isFinite(ms) || ms < 0) throw new Error("MECH-LAT-002: latency must be a finite, non-negative number");
    this.samples.push(ms);
    if (this.samples.length > this.capacity) this.samples.shift();
  }

  /** Nearest-rank percentile. */
  static percentile(sorted: readonly number[], p: number): number {
    if (sorted.length === 0) return NaN;
    const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
    return sorted[rank - 1]!;
  }

  report(budgetMs?: number): LatencyReport {
    const s = [...this.samples].sort((a, b) => a - b);
    const r: LatencyReport = { n: s.length, p50: LatencyMonitor.percentile(s, 50), p95: LatencyMonitor.percentile(s, 95), max: s.length ? s[s.length - 1]! : NaN };
    if (budgetMs !== undefined) {
      if (!Number.isFinite(budgetMs) || budgetMs <= 0) throw new Error("MECH-LAT-003: budget must be a positive number");
      r.budgetMs = budgetMs;
      r.withinBudget = s.length > 0 && r.p95 < budgetMs;
    }
    return r;
  }
}
