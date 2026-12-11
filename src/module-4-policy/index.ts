/**
 * Module 4 — Policy Engine (SAP).
 *
 * EFX design step 4 (rule-based policies).
 *
 * Evaluates a list of policies in strict priority order. First match
 * wins. Adds:
 *   - a stability gate to avoid flicker (`stability.ts`)
 *   - rollback detection from non-default modes back to normal
 *     (`rollback.ts`)
 *
 * Pure / deterministic given a fixed clock argument.
 */

import type { CspCore, SapPolicy, AdaptationAction } from "../types.js";
import { StabilityGate, DEFAULT_STABILITY } from "./stability.js";
import { RollbackTracker, NORMAL_MODE } from "./rollback.js";
import type { StabilityConfig } from "./stability.js";

export { DEFAULT_STABILITY } from "./stability.js";
export type { StabilityConfig } from "./stability.js";
export { NORMAL_MODE } from "./rollback.js";

export interface PolicyDecision {
  mode: string;
  policyId: string;
  actions: ReadonlyArray<AdaptationAction>;
  claims: ReadonlyArray<string>;
  reevaluated: boolean;
  rollback: boolean;
}

const DEFAULT_POLICY: SapPolicy = Object.freeze({
  id: "default",
  priority: Number.MAX_SAFE_INTEGER,
  when: () => true,
  actions: Object.freeze([
    { channel: "ui", kind: "baseline", magnitude: 0 },
  ] as const),
  description: "Default — no adaptation applied.",
  claims: Object.freeze(["claim 1 (data acquisition)"]),
});

/**
 * Reference set of SAP policies (v0.1 engine). The `claims` field keeps the
 * historical numbering of the 2025 EFX design items.
 */
export const defaultPolicies: ReadonlyArray<SapPolicy> = Object.freeze([
  {
    id: "safety_critical",
    priority: 1,
    description:
      "Combined high stress + fatigue → minimal-safety interface.",
    when: ({ stress, fatigue }) => stress + fatigue > 1.4,
    actions: Object.freeze([
      { channel: "ui", kind: "minimal_layout", magnitude: 1 },
      { channel: "ui", kind: "increase_font", magnitude: 0.33 },
      { channel: "ui", kind: "increase_contrast", magnitude: 0.15 },
      { channel: "ui", kind: "hide_notifications", magnitude: 1 },
      { channel: "haptic", kind: "calm", magnitude: 0.6 },
    ] as const),
    claims: Object.freeze([
      "claim 4 (stability mechanism)",
      "claim 11 (conformance level 3)",
    ]),
  },
  {
    id: "comfort_fatigue",
    priority: 2,
    description: "High fatigue → larger font + softer rhythm.",
    when: ({ stress, fatigue }) => fatigue > 0.7 && stress <= 0.7,
    actions: Object.freeze([
      { channel: "ui", kind: "increase_font", magnitude: 0.2 },
      { channel: "ui", kind: "reduce_density", magnitude: 0.3 },
      { channel: "ui", kind: "soften_contrast", magnitude: 0.2 },
      { channel: "audio", kind: "soften", magnitude: 0.4 },
    ] as const),
    claims: Object.freeze([
      "claim 2 (cognitive analysis)",
      "claim 5 (adaptation layer)",
    ]),
  },
  {
    id: "focus_stress",
    priority: 3,
    description: "High stress → hide sidebar, mute notifications.",
    when: ({ stress, fatigue }) => stress > 0.7 && fatigue <= 0.7,
    actions: Object.freeze([
      { channel: "ui", kind: "hide_sidebar", magnitude: 1 },
      { channel: "ui", kind: "increase_font", magnitude: 0.1 },
      { channel: "ui", kind: "increase_contrast", magnitude: 0.15 },
      { channel: "audio", kind: "mute_nonessential", magnitude: 1 },
    ] as const),
    claims: Object.freeze([
      "claim 3 (confidence weighting)",
      "claim 4 (stability mechanism)",
    ]),
  },
  DEFAULT_POLICY,
]);

export interface PolicyEngineOptions {
  policies?: ReadonlyArray<SapPolicy>;
  stability?: StabilityConfig;
}

export class PolicyEngine {
  private readonly policies: ReadonlyArray<SapPolicy>;
  private readonly stability: StabilityGate;
  private readonly rollback: RollbackTracker;
  private lastDecision: PolicyDecision;

  constructor(opts?: PolicyEngineOptions) {
    const list = opts?.policies ?? defaultPolicies;
    this.policies = [...list].sort((a, b) => a.priority - b.priority);
    this.stability = new StabilityGate(opts?.stability ?? DEFAULT_STABILITY);
    this.rollback = new RollbackTracker();
    this.lastDecision = {
      mode: NORMAL_MODE,
      policyId: "default",
      actions: DEFAULT_POLICY.actions,
      claims: DEFAULT_POLICY.claims ?? [],
      reevaluated: false,
      rollback: false,
    };
  }

  /** Reset the policy engine to its initial state. */
  reset(): void {
    this.stability.reset();
    this.rollback.reset();
    this.lastDecision = {
      mode: NORMAL_MODE,
      policyId: "default",
      actions: DEFAULT_POLICY.actions,
      claims: DEFAULT_POLICY.claims ?? [],
      reevaluated: false,
      rollback: false,
    };
  }

  /**
   * Evaluate the policy set with the stability gate.
   *
   * Returns the previous decision (`reevaluated=false`) if the gate is
   * closed; otherwise a freshly computed decision.
   */
  evaluate(csp: CspCore, score: number, seq: number): PolicyDecision {
    if (!this.stability.shouldReevaluate(score, csp.ts_ms)) {
      // Hold previous decision; the rollback flag is sticky-false here.
      return { ...this.lastDecision, reevaluated: false, rollback: false };
    }
    const matched = this.matchFirst(csp);
    // Map policy id to a stable mode label.
    const mode = matched.id === "default" ? NORMAL_MODE : matched.id;
    const ev = this.rollback.transition(mode, seq);
    const decision: PolicyDecision = {
      mode,
      policyId: matched.id,
      actions: matched.actions,
      claims: matched.claims ?? [],
      reevaluated: true,
      rollback: ev !== null,
    };
    this.stability.record(score, csp.ts_ms);
    this.lastDecision = decision;
    return decision;
  }

  /** First policy whose `when` returns true. */
  private matchFirst(csp: CspCore): SapPolicy {
    for (const p of this.policies) {
      if (p.when(csp.axes)) return p;
    }
    // Defensive — defaultPolicies always contains a tautological tail.
    return DEFAULT_POLICY;
  }
}
