/**
 * basic-usage.ts — minimal showcase of @immsy/efx-engine.
 *
 * Run:
 *   npx tsx examples/basic-usage.ts
 */
// 0.2.0-fidele : cet exemple illustre le moteur 0.1.0 (EfxEngineV01, déprécié).
// Moteur fidèle : voir demo/ et docs/FIDELITE-2025/.
import { EfxEngineV01 as EfxEngine } from "../src/index.js";

const engine = new EfxEngine();

// Five ticks: normal → ramp-up → very stressed → very tired → calm again.
// EMA smoothing means we need at least 2 high-stress ticks in a row for the
// engine to switch out of normal — that's by design (anti-flicker).
const sequence = [
  {
    label: "1. normal",
    input: {
      ts_ms: 1_700_000_000_000,
      signals: [
        { modality: "ui" as const, name: "click_rate", value: 0.30 },
        { modality: "bio" as const, name: "heart_rate_norm", value: 0.45 },
        { modality: "bio" as const, name: "gsr_norm", value: 0.30 },
      ],
    },
  },
  {
    label: "2. stress ramping up",
    input: {
      ts_ms: 1_700_000_001_000,
      signals: [
        { modality: "ui" as const, name: "error_rate", value: 0.80 },
        { modality: "bio" as const, name: "heart_rate_norm", value: 0.95 },
        { modality: "bio" as const, name: "gsr_norm", value: 0.90 },
      ],
    },
  },
  {
    label: "3. sustained high stress",
    input: {
      ts_ms: 1_700_000_002_000,
      signals: [
        { modality: "ui" as const, name: "error_rate", value: 0.95 },
        { modality: "bio" as const, name: "heart_rate_norm", value: 0.98 },
        { modality: "bio" as const, name: "gsr_norm", value: 0.95 },
      ],
    },
  },
  {
    label: "4. fatigue creeping in",
    input: {
      ts_ms: 1_700_000_003_000,
      signals: [
        { modality: "bio" as const, name: "heart_rate_norm", value: 0.75 },
        { modality: "bio" as const, name: "eye_blink_rate", value: 0.95 },
        { modality: "bio" as const, name: "hrv_norm", value: 0.90 },
        { modality: "ui" as const, name: "input_hesitation", value: 0.95 },
      ],
    },
  },
  {
    label: "5. calm again",
    input: {
      ts_ms: 1_700_000_004_000,
      signals: [
        { modality: "bio" as const, name: "heart_rate_norm", value: 0.20 },
        { modality: "bio" as const, name: "gsr_norm", value: 0.15 },
        { modality: "bio" as const, name: "eye_blink_rate", value: 0.20 },
      ],
    },
  },
];

console.log("EFX engine — basic usage demo");
console.log("==============================");

for (const { label, input } of sequence) {
  const d = engine.process(input);
  console.log(`\n● ${label} (seq=${d.seq}, ts=${d.ts_ms})`);
  console.log(
    `  S(t)        : ${d.score.toFixed(3)} | conf: ${d.confidence.toFixed(3)} | latency: ${d.latencyMs.toFixed(2)} ms`,
  );
  console.log(`  CSP axes    : stress=${d.csp.axes.stress.toFixed(3)} focus=${d.csp.axes.focus.toFixed(3)} fatigue=${d.csp.axes.fatigue.toFixed(3)}`);
  console.log(`  Policy id   : ${d.policyId} → mode "${d.mode}"`);
  console.log(`  Reevaluated : ${d.reevaluated}${d.rollback ? "  (ROLLBACK)" : ""}`);
  console.log(
    `  Actions     : ${d.actions
      .map((a) => `${a.channel}/${a.kind}@${a.magnitude.toFixed(2)}`)
      .join(", ")}`,
  );
}

console.log("\nFeedback snapshot:");
console.log(JSON.stringify(engine.feedbackSnapshot(), null, 2));

console.log("\nAudit ledger verify:", engine.auditLedger().verify());
console.log(`Ledger size       : ${engine.auditLedger().size()} events`);
