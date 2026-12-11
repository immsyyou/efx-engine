# Architecture — @immsy/efx-engine

> This document describes the **0.1 rule-based pipeline** (`EfxEngineV01`).
> The 0.2 engine (`EfxEngine`, `src/fidele/`) follows the same six steps with
> a signal registry, confidence-weighted fusion, abstention below θ and levels
> 0–3: see the README and `docs/INTEGRATION.md`.

## 1. Big picture

```
SignalInput
   │
   ▼
┌─────────────────────────────────────────────────────────────────┐
│ Module 1 — Acquisition  (sanitise · clamp · dedup · order)      │
└─────────────────────────────────────────────────────────────────┘
   │  NormalizedSignal[]
   ▼
┌─────────────────────────────────────────────────────────────────┐
│ Module 2 — Preprocessing  (sliding window · EMA smoothing)      │
└─────────────────────────────────────────────────────────────────┘
   │  PreprocessedFrame
   ▼
┌─────────────────────────────────────────────────────────────────┐
│ Module 3 — Cognitive      (CSP-Core · S(t) · confidence)        │
└─────────────────────────────────────────────────────────────────┘
   │  CognitiveOutput
   ▼
┌─────────────────────────────────────────────────────────────────┐
│ Module 4 — Policy         (SAP · stability · rollback)          │
└─────────────────────────────────────────────────────────────────┘
   │  PolicyDecision
   ▼
┌─────────────────────────────────────────────────────────────────┐
│ Module 5 — Adaptation     (envelope · bounded actions)          │
└─────────────────────────────────────────────────────────────────┘
   │  AdaptationDecision
   ├──────────────────────────────────────────────► host app
   ▼
┌─────────────────────────────────────────────────────────────────┐
│ Module 6 — Feedback Loop  (rolling KPIs · histogram)            │
└─────────────────────────────────────────────────────────────────┘
   │
   └─► AuditLedger (WORM, hash chain)
```

## 2. Determinism contract

The pipeline is **pure** with respect to its public inputs:

```ts
const a = new EfxEngine();
const b = new EfxEngine();
for (const tick of inputs) {
  expect(a.process(tick)).toEqual(b.process(tick));
}
```

This is verified by:

- `module-3-cognitive/cognitive.test.ts` (1000-run determinism)
- `module-4-policy/policy.test.ts`       (1000-run determinism)
- `conformance/L1-tests.ts` SAP-T1       (1000-run signature equality)

Side effects (audit append, feedback observe) are deterministic
functions of the same inputs and update internal state in a defined
order.

The only true non-determinism in the system is `latencyMs`, which is
measured with `performance.now()` and excluded from the audit hash by
rounding `score` and `confidence` to 6 decimals before hashing.

## 3. Module ownership

| Module | Concern                          | File                                          |
|-------:|----------------------------------|-----------------------------------------------|
| 1      | Multimodal signal acquisition    | `src/module-1-acquisition/`                   |
| 2      | Temporal smoothing & windowing   | `src/module-2-preprocessing/`                 |
| 3      | Cognitive scoring (S(t))         | `src/module-3-cognitive/`                     |
| 4      | Policy evaluation, stability     | `src/module-4-policy/`                        |
| 5      | Bounded adaptation envelope      | `src/module-5-adaptation/`                    |
| 6      | KPIs and bounded local learning  | `src/module-6-feedback/`                      |
| core   | Engine, audit ledger, crypto     | `src/core/`                                   |
| conf.  | L1 self-checks                   | `src/conformance/`                            |

## 4. Dependency graph

```
core/engine.ts ─┬─► module-1-acquisition
                ├─► module-2-preprocessing
                ├─► module-3-cognitive ─► module-2 (PreprocessedFrame)
                ├─► module-4-policy
                ├─► module-5-adaptation ─► module-4 (PolicyDecision)
                ├─► module-6-feedback
                └─► core/audit ─► core/crypto
```

The cognitive module never sees raw `RawSignal[]`; it only operates on
the structured `PreprocessedFrame`. The policy module never sees raw
signals; it operates on `CspCore.axes` only.

## 5. Boundedness

Every numeric output in the public API is bounded by construction:

- All CSP axes ∈ `[0, 1]` (clamped at acquisition + axis computation).
- `score` ∈ `[0, 1]`, `confidence` ∈ `[0.3, 1.0]` (cognitive).
- `magnitude` of every `AdaptationAction` ∈ `[0, 1]` (envelope).
- `policies[]` and `actions[]` are deterministically sorted.

## 6. Where the LLM is not

No LLM is invoked at runtime. The conformance test
`EFX-T5` actively patches `globalThis.fetch` to a throwing implementation
for the duration of a 50-tick simulation, then restores it. If the
engine ever made a network call (e.g. to a remote LLM), the test would
fail loudly.

## 7. Audit ledger

`AuditLedger` is a SHA-256 hash chain:

```
event.thisHash = sha256(`${index}|${prevHash}|${ts_ms}|${canonical(payload)}`)
```

Where `canonical(payload)` is JSON with keys sorted alphabetically. The
engine appends:

- 1 `BOOTSTRAP` event at construction time
- 1 `DECISION` or `ROLLBACK` event per call to `process()`

`AuditLedger.verify()` walks the chain and re-derives each hash to
detect tampering.
