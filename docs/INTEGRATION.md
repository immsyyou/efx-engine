# Integration guide

## Install

```sh
npm install @immsy/efx-engine
```

Two runtime dependencies, both pure JavaScript: `@noble/ed25519` and
`@noble/hashes` (hashing, canonical encoding and the audit ledger).

## 1. Write a profile

`EfxEngine` (0.2) refuses to start without an explicit `EngineProfile`. Start
from `DEMO_PROFILE_NON_RATIFIE` and replace every value with your own:

- **acquisition.registry**: the signals you will send (modality, name, unit,
  physical range, normalisation range, direction, feature);
- **confidence / abstention**: minimum number of useful modalities, θ, and
  what happens on abstention (`reset-state`, `hold-state` or `freeze`);
- **levels**: entry and exit thresholds of levels 1–3 and the minimum
  duration between transitions;
- **adaptations.table**: for each level, the adaptations your host knows how
  to apply (identifier, channel, kind, magnitude, maximum duration, label);
- **latency budget** and cooldowns.

`validateProfile(profile)` checks the invariants (increasing thresholds, exit
below entry, ranges, magnitudes in [0, 1]) and throws with a precise message.

## 2. Run one engine per session

```ts
import { EfxEngine, FakeClock, RealClock } from "@immsy/efx-engine";

const engine = new EfxEngine({ profile: myProfile, clock: new RealClock() });

// Every tick (for example once per second):
const decision = engine.process({ ts_ms: Date.now(), signals });
// or, to separate ingestion from decision:
engine.push({ ts_ms: Date.now(), signals });
const d = engine.decide(Date.now());
```

Each `signals[]` entry is `{ modality, name, value, ts_ms?, confidence? }`,
with `value` in the **physical unit declared in the registry**. Undeclared
signals and impossible values are rejected and counted, never silently used.

## 3. Apply the decision

A `FideleDecision` contains, among others:

| Field | Meaning |
|---|---|
| `level`, `transition` | current level 0–3 and what changed |
| `abstained`, `abstainReason` | true when the engine refused to adapt (low confidence, too few modalities) |
| `actions` | active adaptations, bounded, with `meta.intent` = your adaptation identifier |
| `applied`, `removed` | adaptations added or withdrawn at this tick, with their cause |
| `score`, `confidence`, `csp` | the estimate behind the decision |
| `latency` | per-tick latency and budget check |
| `trace`, `traceHash` | full trace of the decision and its hash |

Your host applies `actions` and withdraws what appears in `removed`. When
`abstained` is true, the host keeps (or returns to) its standard interface.

## 4. Report outcomes (optional)

```ts
engine.reportOutcome({ ts_ms: Date.now(), kind: "not-helped" });
```

Kinds: `error`, `hesitation`, `task-success`, `task-failure`, `helped`,
`not-helped`. If enabled in the profile, the engine evaluates each adaptation
episode before/after and may adjust thresholds by a bounded, logged rule
(`adjustmentHistory()`, `undoLastAdjustment(ts)`).

## 5. Session end

`engine.close()` ends the session. Adjustments are forgotten at session end:
the engine keeps no long-term profile of the person.

## Stand-alone level policy

If you already have your own estimator, use the mechanisms layer:

```ts
import { mechanisms } from "@immsy/efx-engine";

const m = new mechanisms.EfxMechanisms(
  { abstention: { theta: 0.6 }, levels: { enter: [0.35, 0.6, 0.8], exit: [0.3, 0.55, 0.75], minDurationMs: 2000, onAbstain: "reset-state" } },
  Date.now(),
);
const out = m.observe({ ts_ms: Date.now(), score: 0.72, confidence: 0.9, csp: { axes: { stress: 0.6, focus: 0.4, fatigue: 0.5 } } });
m.setUserChoice("adaptations-off", Date.now()); // the person turns adaptations off for this session
```

The values above are examples, not recommendations.

## Deterministic testing

Pass a `FakeClock` (and, for latency, a `latencyClock` function) to make every
run reproducible: same inputs, same decisions, same trace hashes.

## Audit ledger

`engine.auditLedger()` returns a SHA-256 hash chain of the decisions.
`verify()` re-derives every hash and detects tampering. `snapshot()` lets you
persist it; passing a snapshot back to `new AuditLedger(...)` re-verifies it on
import.

## What this library is NOT

- not an LLM client, and it makes no network call;
- not a sensor driver: you bring the sensors;
- not a UI renderer: you apply the adaptations;
- not a safety function: never let it control safety-relevant behaviour.
