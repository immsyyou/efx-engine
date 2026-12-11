/**
 * Public types for the EFX™ engine.
 *
 * Every numeric value of a cognitive axis or adaptation magnitude is
 * bounded to [0.0, 1.0] by construction.
 */

/** Source modality of a raw signal. */
export type Modality = "ui" | "bio" | "context";

/** Raw signal entering the pipeline (Acquisition layer). */
export interface RawSignal {
  /** Source modality. */
  modality: Modality;
  /** Stable name of the signal (e.g. "click_rate", "heart_rate_norm"). */
  name: string;
  /**
   * Normalized value in [0, 1]. Out-of-range values are clamped by the
   * Acquisition module.
   */
  value: number;
  /**
   * Confidence in [0, 1] of this single sample. Optional; defaults to 1.
   * Used by the cognitive module for confidence-weighted aggregation.
   */
  confidence?: number;
  /**
   * 0.2.0-fidele: timestamp (ms) of THIS sample. Defaults to the batch
   * `SignalInput.ts_ms` (0.1.0 compatibility). Ignored by the 0.1.0 engine.
   */
  ts_ms?: number;
}

/** Single processing tick input. */
export interface SignalInput {
  /** Monotonic timestamp in milliseconds. Must be strictly positive. */
  ts_ms: number;
  /** List of raw signals captured at this tick. */
  signals: RawSignal[];
}

/** CSP-Core structure: bounded three-axis state. */
export interface CspCore {
  profile: "CSP-Core";
  /** Strictly positive monotonic timestamp (ms). */
  ts_ms: number;
  /** Three mandatory axes, each in [0, 1]. */
  axes: {
    stress: number;
    focus: number;
    fatigue: number;
  };
  /** Optional extended axes; values in [0, 1] when present. */
  extended?: Record<string, number>;
}

/** A SAP policy rule. */
export interface SapPolicy {
  /** Unique identifier; lower priority is evaluated first. */
  id: string;
  /** Lower number means higher precedence. Default ordering field. */
  priority: number;
  /**
   * Pure predicate over the three mandatory CSP axes.
   * MUST be deterministic.
   */
  when: (axes: CspCore["axes"]) => boolean;
  /** Adaptation actions emitted when the predicate matches. */
  actions: ReadonlyArray<AdaptationAction>;
  /** Human-readable description (informative). */
  description?: string;
  /**
   * Historical EFX design item numbers exercised by this policy (informative).
   * Used by examples and the conformance dashboard.
   */
  claims?: ReadonlyArray<string>;
}

/** Channel where an adaptation is applied. */
export type AdaptationChannel = "ui" | "audio" | "haptic" | "light";

/** A single bounded adaptation action. */
export interface AdaptationAction {
  channel: AdaptationChannel;
  /** Action kind, free-form short string (e.g. "simplify", "dim"). */
  kind: string;
  /**
   * Magnitude in [0, 1]. The Adaptation module enforces the bound.
   * Higher = stronger adaptation.
   */
  magnitude: number;
  /** Optional human-readable metadata. */
  meta?: Record<string, string | number | boolean>;
}

/** Outcome of a single engine tick. */
export interface AdaptationDecision {
  /** Monotonic sequence number from the engine. */
  seq: number;
  /** Monotonic timestamp (ms) at which the decision was produced. */
  ts_ms: number;
  /** The CSP-Core payload that drove this decision. */
  csp: CspCore;
  /** Composite cognitive score S(t) in [0, 1]. */
  score: number;
  /** Aggregated confidence in [0, 1]. */
  confidence: number;
  /** Currently active mode label (one per policy family). */
  mode: string;
  /** Policy id that was matched (or "default"). */
  policyId: string;
  /** Bounded list of actions to apply. */
  actions: ReadonlyArray<AdaptationAction>;
  /** True if the engine re-evaluated policies on this tick. */
  reevaluated: boolean;
  /** True if this tick rolled the system back from a non-default mode. */
  rollback: boolean;
  /** Internal processing latency in milliseconds. */
  latencyMs: number;
}

/** A WORM audit ledger event. */
export interface AuditEvent {
  /** Monotonic index in the ledger. */
  index: number;
  /** Monotonic timestamp (ms). */
  ts_ms: number;
  /** Hash of the previous event (chain integrity). */
  prevHash: string;
  /** Hash of this event including prevHash. */
  thisHash: string;
  /** Compact payload describing the event. */
  payload: {
    /**
     * 0.2.0-fidele adds ABSTENTION / ADJUSTMENT / OUTCOME. Legacy kinds unchanged.
     */
    kind: "DECISION" | "ROLLBACK" | "FEEDBACK" | "BOOTSTRAP" | "ABSTENTION" | "ADJUSTMENT" | "OUTCOME";
    seq: number;
    mode: string;
    policyId: string;
    /** null only in 0.2.0-fidele when S(t) could not be computed (abstention). */
    score: number | null;
    confidence: number;
    /** 0.2.0-fidele: SHA-256 of the full decision trace (absent in legacy events). */
    traceHash?: string;
    /** 0.2.0-fidele: adaptation level 0-3 applied at this tick. */
    level?: number;
    /** 0.2.0-fidele: cause (abstention reason, rollback causes, adjustment). */
    cause?: string;
  };
}

/**
 * Monotonic clock interface for deterministic tests.
 * Default implementation reads `Date.now()`; tests inject a fake clock.
 */
export interface Clock {
  now(): number;
}
