/**
 * with-wearables.ts — simulate readings from a wearable (HR, HRV, GSR)
 * and show how the engine reacts.
 *
 *   npx tsx examples/with-wearables.ts
 */
// 0.2.0-fidele : cet exemple illustre le moteur 0.1.0 (EfxEngineV01, déprécié).
// Moteur fidèle : voir demo/ et docs/FIDELITE-2025/.
import { EfxEngineV01 as EfxEngine, FakeClock } from "../src/index.js";

interface WearableReading {
  hr_bpm: number;
  hrv_ms: number;
  gsr_us: number; // microsiemens
  blink_per_min: number;
}

/** Normalize a wearable reading into [0, 1] signals. Deterministic. */
function readingToSignals(r: WearableReading) {
  // Coarse heuristics suitable for adults at rest. Tune per device.
  const hr_norm = clamp01((r.hr_bpm - 50) / 80);          // 50 bpm → 0, 130 bpm → 1
  const hrv_norm = clamp01(1 - r.hrv_ms / 100);            // 100 ms → 0, 0 ms → 1
  const gsr_norm = clamp01(r.gsr_us / 20);                 // 0..20 µS
  const blink = clamp01(r.blink_per_min / 30);             // 0..30 / min
  return [
    { modality: "bio" as const, name: "heart_rate_norm", value: hr_norm },
    { modality: "bio" as const, name: "hrv_norm", value: hrv_norm },
    { modality: "bio" as const, name: "gsr_norm", value: gsr_norm },
    { modality: "bio" as const, name: "eye_blink_rate", value: blink },
  ];
}
function clamp01(x: number): number { return Math.min(1, Math.max(0, x)); }

const clock = new FakeClock(1_700_000_000_000);
const engine = new EfxEngine({ clock });

const readings: WearableReading[] = [
  { hr_bpm:  72, hrv_ms: 65, gsr_us:  4, blink_per_min: 14 }, // resting
  { hr_bpm:  78, hrv_ms: 55, gsr_us:  6, blink_per_min: 13 }, // mild
  { hr_bpm: 100, hrv_ms: 30, gsr_us: 12, blink_per_min: 11 }, // stressed
  { hr_bpm: 118, hrv_ms: 22, gsr_us: 18, blink_per_min:  8 }, // very stressed
  { hr_bpm:  95, hrv_ms: 35, gsr_us: 14, blink_per_min: 24 }, // tired + stressed
  { hr_bpm:  75, hrv_ms: 60, gsr_us:  5, blink_per_min: 16 }, // back to calm
];

console.log("EFX engine — wearables demo");
console.log("===========================\n");
console.log("step | hr  | hrv | gsr | blink || S(t)  conf  mode");
console.log("-----+-----+-----+-----+-------++-----------------");

for (let i = 0; i < readings.length; i++) {
  const r = readings[i]!;
  clock.advance(1000); // 1 Hz
  const d = engine.process({
    ts_ms: clock.now(),
    signals: readingToSignals(r),
  });
  console.log(
    `${(i + 1).toString().padStart(4)} | ${r.hr_bpm.toString().padStart(3)} | ${r.hrv_ms
      .toString()
      .padStart(3)} | ${r.gsr_us.toString().padStart(3)} | ${r.blink_per_min
      .toString()
      .padStart(3)}   || ${d.score.toFixed(2)}  ${d.confidence.toFixed(2)}  ${d.mode}`,
  );
}

console.log("\nKPIs:");
const snap = engine.feedbackSnapshot();
console.log(`  ticks         : ${snap.ticks}`);
console.log(`  reevaluations : ${snap.reevaluations}`);
console.log(`  rollbacks     : ${snap.rollbacks}`);
console.log(`  mean score    : ${snap.scoreMean.toFixed(3)}`);
console.log(`  policies      :`);
for (const p of snap.policies) {
  console.log(`    ${p.policyId.padEnd(20)} ${p.count} (${(p.share * 100).toFixed(1)} %)`);
}
