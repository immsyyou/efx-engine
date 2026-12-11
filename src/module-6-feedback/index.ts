/**
 * Module 6 — Feedback Loop.
 *
 * EFX design step 6.
 *
 * Maintains bounded rolling KPIs and exposes them as a snapshot. No
 * LLM, no remote calls; pure local state.
 */

import type { AdaptationDecision } from "../types.js";
import { RollingScoreStats, PolicyHistogram } from "./learning.js";

export interface FeedbackSnapshot {
  ticks: number;
  reevaluations: number;
  rollbacks: number;
  /** Average S(t) on the rolling window. */
  scoreMean: number;
  /** Sample variance of S(t) on the rolling window. */
  scoreVariance: number;
  /** Average reported latency (ms). */
  latencyMeanMs: number;
  /** Per-policy histogram. */
  policies: Array<{ policyId: string; count: number; share: number }>;
}

export class FeedbackLoop {
  private readonly scoreStats: RollingScoreStats;
  private readonly histogram: PolicyHistogram;
  private ticks: number;
  private reevaluations: number;
  private rollbacks: number;
  private latencySum: number;

  constructor(rollingCapacity = 256) {
    this.scoreStats = new RollingScoreStats(rollingCapacity);
    this.histogram = new PolicyHistogram();
    this.ticks = 0;
    this.reevaluations = 0;
    this.rollbacks = 0;
    this.latencySum = 0;
  }

  /** Observe a single decision. Bounded memory, no allocation per call. */
  observe(decision: AdaptationDecision): void {
    this.ticks++;
    if (decision.reevaluated) this.reevaluations++;
    if (decision.rollback) this.rollbacks++;
    this.scoreStats.add(decision.score);
    this.histogram.hit(decision.policyId);
    this.latencySum += decision.latencyMs;
  }

  /** Snapshot of the current KPIs. */
  snapshot(): FeedbackSnapshot {
    return {
      ticks: this.ticks,
      reevaluations: this.reevaluations,
      rollbacks: this.rollbacks,
      scoreMean: this.scoreStats.mean(),
      scoreVariance: this.scoreStats.variance(),
      latencyMeanMs: this.ticks === 0 ? 0 : this.latencySum / this.ticks,
      policies: this.histogram.snapshot(),
    };
  }

  reset(): void {
    this.ticks = 0;
    this.reevaluations = 0;
    this.rollbacks = 0;
    this.latencySum = 0;
    // RollingScoreStats / PolicyHistogram don't expose reset; rebuild via new.
    Object.assign(this, {
      scoreStats: new RollingScoreStats(),
      histogram: new PolicyHistogram(),
    });
  }
}
