/**
 * Module 5 — Adaptation layer.
 *
 * EFX design step 5.
 *
 * Turns a `PolicyDecision` into a typed `AdaptationDecision` ready to
 * be dispatched to the host application. Enforces the envelope.
 */

import type {
  AdaptationDecision,
  CspCore,
  AdaptationAction,
} from "../types.js";
import { applyEnvelope, DEFAULT_ENVELOPE } from "./envelope.js";
import type { Envelope } from "./envelope.js";
import type { PolicyDecision } from "../module-4-policy/index.js";

export { DEFAULT_ENVELOPE, applyEnvelope };
export type { Envelope };

export interface AdaptationContext {
  seq: number;
  ts_ms: number;
  csp: CspCore;
  score: number;
  confidence: number;
  latencyMs: number;
  decision: PolicyDecision;
  envelope?: Envelope;
}

/**
 * Build the final `AdaptationDecision` payload.
 * Pure given a fixed context.
 */
export function buildAdaptationDecision(
  ctx: AdaptationContext,
): AdaptationDecision {
  const actions: ReadonlyArray<AdaptationAction> = applyEnvelope(
    ctx.decision.actions,
    ctx.envelope ?? DEFAULT_ENVELOPE,
  );
  return {
    seq: ctx.seq,
    ts_ms: ctx.ts_ms,
    csp: ctx.csp,
    score: ctx.score,
    confidence: ctx.confidence,
    mode: ctx.decision.mode,
    policyId: ctx.decision.policyId,
    actions,
    reevaluated: ctx.decision.reevaluated,
    rollback: ctx.decision.rollback,
    latencyMs: ctx.latencyMs,
  };
}
