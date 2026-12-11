/**
 * Core / engine — orchestrator of the 6 modules.
 *
 * The six steps of the EFX design (technical description of 11/08/2025).
 *
 * Flow (per `process()` call):
 *
 *   SignalInput
 *     → Module 1 acquire     (sanitise, dedup, clamp)
 *     → Module 2 preprocess  (sliding window, EMA)
 *     → Module 3 cognitive   (CSP, S(t), confidence)
 *     → Module 4 policy      (SAP + stability + rollback)
 *     → Module 5 adaptation  (envelope, bounded actions)
 *     → Module 6 feedback    (KPIs)
 *     → audit ledger append  (WORM)
 *
 * Output: `AdaptationDecision` (typed, bounded, deterministic).
 */

import type {
  AdaptationDecision,
  Clock,
  SapPolicy,
  SignalInput,
} from "../types.js";
import { RealClock } from "./time.js";
import { acquire } from "../module-1-acquisition/index.js";
import { Preprocessor } from "../module-2-preprocessing/index.js";
import type { PreprocessorOptions } from "../module-2-preprocessing/index.js";
import { evaluateCognitive } from "../module-3-cognitive/index.js";
import { PolicyEngine } from "../module-4-policy/index.js";
import type {
  PolicyEngineOptions,
  StabilityConfig,
} from "../module-4-policy/index.js";
import { buildAdaptationDecision } from "../module-5-adaptation/index.js";
import type { Envelope } from "../module-5-adaptation/index.js";
import { FeedbackLoop } from "../module-6-feedback/index.js";
import type { FeedbackSnapshot } from "../module-6-feedback/index.js";
import { AuditLedger } from "./audit.js";

export interface EfxEngineOptions {
  clock?: Clock;
  preprocessing?: PreprocessorOptions;
  policies?: ReadonlyArray<SapPolicy>;
  stability?: StabilityConfig;
  envelope?: Envelope;
  /** Rolling capacity for feedback statistics. Default 256. */
  feedbackCapacity?: number;
  /** Pre-existing audit ledger (for resume). */
  ledger?: AuditLedger;
}

export class EfxEngine {
  private readonly clock: Clock;
  private readonly preprocessor: Preprocessor;
  private readonly policy: PolicyEngine;
  private readonly envelope: Envelope | undefined;
  private readonly feedback: FeedbackLoop;
  private readonly ledger: AuditLedger;
  private seq: number;

  constructor(opts?: EfxEngineOptions) {
    this.clock = opts?.clock ?? new RealClock();
    this.preprocessor = new Preprocessor(opts?.preprocessing);
    const policyOpts: PolicyEngineOptions = {};
    if (opts?.policies !== undefined) policyOpts.policies = opts.policies;
    if (opts?.stability !== undefined) policyOpts.stability = opts.stability;
    this.policy = new PolicyEngine(policyOpts);
    this.envelope = opts?.envelope;
    this.feedback = new FeedbackLoop(opts?.feedbackCapacity);
    this.ledger = opts?.ledger ?? new AuditLedger();
    this.seq = 0;
    // Bootstrap event so the chain always starts non-empty.
    this.ledger.append(this.clock.now(), {
      kind: "BOOTSTRAP",
      seq: 0,
      mode: "normal",
      policyId: "default",
      score: 0,
      confidence: 0,
    });
  }

  /** Run one tick of the pipeline. Pure given the same inputs + state. */
  process(input: SignalInput): AdaptationDecision {
    const t0 = monotonicHighRes();

    // Module 1 — acquire.
    const acquired = acquire(input);
    // Module 2 — preprocess.
    const frame = this.preprocessor.process(acquired);
    // Module 3 — cognitive.
    const cog = evaluateCognitive(frame);
    // Module 4 — policy.
    this.seq++;
    const policyDecision = this.policy.evaluate(cog.csp, cog.score, this.seq);
    // Module 5 — adaptation.
    const latencyMs = Math.max(0, monotonicHighRes() - t0);
    const decision = buildAdaptationDecision({
      seq: this.seq,
      ts_ms: input.ts_ms,
      csp: cog.csp,
      score: cog.score,
      confidence: cog.confidence,
      latencyMs,
      decision: policyDecision,
      ...(this.envelope !== undefined ? { envelope: this.envelope } : {}),
    });
    // Module 6 — feedback.
    this.feedback.observe(decision);
    // Audit.
    this.ledger.append(input.ts_ms, {
      kind: decision.rollback ? "ROLLBACK" : "DECISION",
      seq: decision.seq,
      mode: decision.mode,
      policyId: decision.policyId,
      score: round6(decision.score),
      confidence: round6(decision.confidence),
    });
    return decision;
  }

  /** Snapshot of feedback KPIs. */
  feedbackSnapshot(): FeedbackSnapshot {
    return this.feedback.snapshot();
  }

  /** Audit ledger accessor (read-only operations recommended). */
  auditLedger(): AuditLedger {
    return this.ledger;
  }

  /** Current monotonic sequence number. */
  currentSeq(): number {
    return this.seq;
  }
}

/**
 * Monotonic high-resolution time in milliseconds (float).
 * Used only for latency measurement. NEVER used as a decision input.
 */
function monotonicHighRes(): number {
  if (typeof performance !== "undefined" && typeof performance.now === "function") {
    return performance.now();
  }
  return Date.now();
}

/** Round to 6 decimals so the audit chain hash is stable across float reps. */
function round6(x: number): number {
  return Math.round(x * 1e6) / 1e6;
}
