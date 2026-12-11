/**
 * @immsy/efx-engine — public API surface.
 *
 * 0.2.0-fidele : `EfxEngine` is now the engine faithful to the 11-08-2025 text
 * (src/fidele/engine.ts, single decision path). The 0.1.0 orchestrator remains
 * available, unchanged, as `EfxEngineV01` (deprecated; kept for comparison and
 * compatibility — it is NOT used by `EfxEngine`).
 *
 * The library exports:
 *   - `EfxEngine`               : the 0.2.0-fidele orchestrator (6-module pipeline)
 *   - `EfxEngineV01`            : the 0.1.0 orchestrator (deprecated)
 *   - `RealClock`, `FakeClock`  : clock implementations
 *   - `defaultPolicies`         : a reference SAP policy set
 *   - `AuditLedger`             : the WORM audit ledger
 *   - All public types from `./types`
 */
export type {
  Modality,
  RawSignal,
  SignalInput,
  CspCore,
  SapPolicy,
  AdaptationAction,
  AdaptationChannel,
  AdaptationDecision,
  AuditEvent,
  Clock,
} from "./types.js";

/** @deprecated 0.1.0 orchestrator (mode rules without hysteresis). Use `EfxEngine`. */
export { EfxEngine as EfxEngineV01 } from "./core/engine.js";
export * from "./fidele/index.js";
export * as mechanisms from "./mechanisms/index.js";
export { RealClock, FakeClock } from "./core/time.js";
export { AuditLedger } from "./core/audit.js";
export { defaultPolicies } from "./module-4-policy/index.js";
