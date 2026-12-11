# EFX™ engine (`@immsy/efx-engine`)

*Designed by **Ramona Adriana Olteanu**.* · [Version française](./README.fr.md)

**A deterministic engine that adapts a human–machine interface to the
momentary state of the person using it.**

EFX turns heterogeneous, time-stamped signals (interaction telemetry,
optional physiological sensors, context) into a **graded adaptation
level (0–3)** and a bounded set of adaptations for the host application to
apply: simplify a screen, enlarge text, slow down a voice prompt, offer
help, reduce notifications, and so on.

It is domain-neutral: the engine does not know whether the host is a web
page, a kiosk, a vehicle display, an industrial workstation or a voice
assistant. The host decides which signals it provides and which
adaptations each level means.

## Why EFX

Most interfaces behave the same way whether the person using them is rested
or exhausted, focused or overloaded. Interfaces that do adapt often do it
opaquely, without bounds and without a way back. EFX is an open, deterministic
building block for the opposite approach: **adapt only when the evidence is
reliable, one step at a time, within explicit bounds, always reversibly, and
with a trace of every decision.**

## Potential applications

EFX is designed for any human–machine interface. Possible areas include public
kiosks and self-service terminals, accessibility and inclusive interfaces,
workstations and control rooms, in-vehicle infotainment and other
non-safety displays, industrial HMIs, voice assistants, immersive (XR)
environments, and learning or training software.

These are **intended uses, not validated deployments**: EFX has only been
exercised on synthetic data and simulated interfaces.

> **Status: research prototype.** All tests and demonstrations use
> **synthetic data**. No real sensor, no user study, no certification.
> The bundled demonstration profile is **not validated** for any real use.
> See [Limitations](#limitations).
>
> Package version 0.2.0. Each decision reports the engine identifier
> `0.2.0-fidele` (`decision.version`), kept unchanged so that the demonstration
> traces stay byte-for-byte reproducible.

---

## Installation

```sh
npm install @immsy/efx-engine
```

Requirements: Node.js 18 or later, or any modern browser (an ES module and a
browser bundle can be built with `npm run bundle:all`). From source:

```sh
git clone https://github.com/immsyyou/efx-engine.git
cd efx-engine
npm ci
npm run build
npm test
```

## Quick start

```ts
import { EfxEngine, DEMO_PROFILE_NON_RATIFIE, FakeClock } from "@immsy/efx-engine";

const t0 = 1_700_000_000_000;
const engine = new EfxEngine({ profile: DEMO_PROFILE_NON_RATIFIE, clock: new FakeClock(t0) });

let t = t0;
for (let i = 0; i < 12; i++) {
  t += 1000;
  const load = i < 4 ? 0.1 : 0.9; // synthetic difficulty
  const d = engine.process({
    ts_ms: t,
    signals: [
      { modality: "bio", name: "heart_rate_bpm",      value: 65 + 70 * load,     ts_ms: t - 500 },
      { modality: "bio", name: "gsr_us",              value: 2 + 15 * load,      ts_ms: t - 500 },
      { modality: "ui",  name: "input_hesitation_ms", value: 300 + 3000 * load,  ts_ms: t - 300 },
      { modality: "ui",  name: "dwell_time_s",        value: 3 + 20 * load,      ts_ms: t - 300 },
    ],
  });
  console.log(d.level, d.abstained ? d.abstainReason : "", d.mode, d.actions.length);
}
console.log(engine.auditLedger().verify()); // { ok: true }
```

Output: the first decision abstains (not enough data yet), then the level
rises **one step at a time** (0 → 1 → 2) as the synthetic load increases.
Values are in physical units (bpm, µS, ms, s); the profile declares their
ranges.

---

## What the engine does

```
signals ─► 1 Acquisition ─► 2 Preprocessing ─► 3 Estimation ─► 4 Levels ─► 5 Adaptations ─► host
              registry,        normalisation,      confidence-      θ gate,       bounded,
              per-sample       Hampel filter,      weighted         double        exact
              timestamps,      window W (ms),      fusion, S(t),    thresholds,   rollback
              motivated        EMA                 sensor           min duration
              rejections                           confidence C_s
                                                                       │
                                     6 Feedback (outcomes, bounded and reversible adjustment)
                                     + deterministic trace + hash-chained audit ledger
```

| Mechanism | What it guarantees |
|---|---|
| **Signal registry** | Only declared signals are accepted; impossible values are rejected with a reason, never silently. |
| **Normalisation and filtering** | Declared physical ranges, Hampel outlier filter, time window in milliseconds, EMA smoothing. |
| **Confidence-weighted fusion** | Each signal's contribution is weighted by its confidence (declared × freshness × coverage × quality). Missing modalities are re-weighted away: **no imputation**. |
| **Abstention below θ** | When sensor confidence drops below θ, or too few modalities are usable, the engine adapts **nothing** in the same tick and reports why, instead of inventing a "normal" state. |
| **Levels 0–3 with double thresholds** | Separate entry and exit thresholds, minimum duration, one level at a time: no flicker around a threshold. |
| **Exact rollback** | Going down withdraws exactly the adaptations of the levels left, each with its cause (descent, abstention, maximum duration, measured effect). |
| **Bounded adaptations** | Magnitudes in [0, 1], cooldowns, maximum number of simultaneous adaptations. |
| **Feedback** | Explicit outcomes (`error`, `helped`, `not-helped`, …) are measured before/after; thresholds can be adjusted by a bounded, logged and undoable rule. **No machine learning, no LLM.** |
| **Latency objective** | Per-tick latency, rolling P50/P95, explicit budget; overruns are reported, not hidden. |
| **Determinism** | Same inputs and same clock ⇒ same decisions, same trace, same hashes. Each decision carries a full trace; its hash is chained in an in-memory audit ledger that detects tampering. |

A **stand-alone mechanisms layer** (`mechanisms.EfxMechanisms`) exposes the θ
gate and the level policy on their own, for hosts that already have their
own estimator. It includes an explicit per-session opt-out
(`setUserChoice("adaptations-off")`) and a return to the standard interface
(`revert()`).

### Optional model input

The estimation step accepts an optional model score, combined with the
rules as `S = (1 − λ)·S_rules + λ·S_model`. It is **disabled by default**
and **no trained model is provided**.

---

## Profiles

Everything that is a product or domain decision lives in an explicit
`EngineProfile`, never in hidden defaults: signal registry and ranges, fusion
weights, θ, thresholds, minimum duration, level → adaptations table,
cooldowns, latency budget. The engine refuses to start without one.

`DEMO_PROFILE_NON_RATIFIE` is a **demonstration profile**. Its values come
from early prototypes and are **not validated**.

---

## Demonstration

A local, offline demonstration replays a synthetic scenario through the
engine and opens a kiosk-style host page:

```sh
npm ci
npm run demo            # replays the scenario and prints its fingerprint
open demo/hote-borne.html
```

The scenario is reproducible: `demo/sorties/EMPREINTE.txt` holds the
expected fingerprints.

---

## Tests

```sh
npm test                 # full suite
npm run test:conformance # L1 self-checks
npm run typecheck
```

The L1 self-checks cover profile validation, axis bounds, the Ed25519 and
audit-chain primitives, deterministic evaluation order, absence of network
calls at runtime (no LLM), latency and bounds, and HKDF/Ed25519 vectors.

---

## Legacy engine (0.1)

The previous rule-based engine remains available as `EfxEngineV01`
(no profile required, normalised inputs in [0, 1], fixed policies). It is
used by `examples/`:

```sh
npm run example:basic
npm run example:wearables
npm run example:ui
```

New integrations should use `EfxEngine` (0.2).

---

## Limitations

- **Synthetic data only.** No real sensors, no user trials, no measured
  benefit for people.
- **Parameters not validated.** θ, thresholds, weights and durations of the
  demonstration profile are placeholders.
- **No certification** and no claim of regulatory compliance. EFX is not a
  safety function and must not control safety-relevant functions.
- **TypeScript only** in this repository. Latency has not been measured on
  embedded targets.
- Emotion recognition is **not** a goal and is disabled. However, the
  demonstration profile derives a "stress" axis from physiological signals.

## Responsible use

EFX exists to make an interface easier to use **for the person in front of
it**. Do not use it to monitor, score or profile people, to infer emotions,
or to manipulate behaviour. In the EU, inferring emotions from biometric
data in the workplace or in education is prohibited (AI Act, Art. 5(1)(f)).
If you use physiological signals, obtain consent, keep data local and
short-lived, and give the person a simple way to turn adaptations off.

---

## PHENOR — industrial and OEM licensing

EFX is open source. **PHENOR** is a separate, **proprietary** technology by the
same designer, complementary to EFX and intended for industrial and embedded
products. PHENOR is not part of this repository and is not needed to use EFX.

PHENOR is available under **industrial and OEM licence agreements**.
Commercial enquiries: **info@immsy.com**.

## Supporting EFX

EFX is free to use under the MIT licence. If it is useful to you, you can
support its development voluntarily through
[GitHub Sponsors](https://github.com/sponsors/immsyyou). Support is optional
and gives no rights over the project.

## Licence

MIT. See [LICENSE](./LICENSE). Third-party licences: [THIRD-PARTY-NOTICES.md](./THIRD-PARTY-NOTICES.md).

Copyright (c) 2025–2026 Ramona Adriana Olteanu. Contact: info@immsy.com

Some code comments and test names are written in French.
