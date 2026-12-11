/**
 * with-ui-adapt.ts — minimal example of converting `AdaptationDecision`
 * into UI mutations. The engine is UI-agnostic; you decide how to
 * translate each `(channel, kind, magnitude)` into your renderer.
 *
 *   npx tsx examples/with-ui-adapt.ts
 */
// 0.2.0-fidele : cet exemple illustre le moteur 0.1.0 (EfxEngineV01, déprécié).
// Moteur fidèle : voir demo/ et docs/FIDELITE-2025/.
import { EfxEngineV01 as EfxEngine, type AdaptationDecision } from "../src/index.js";

/** Pretend "UI state" that we will mutate based on engine decisions. */
interface UiState {
  fontSizePct: number;     // 100 = baseline
  contrastPct: number;     // 100 = baseline
  densityPct: number;      // 100 = baseline
  sidebarVisible: boolean;
  notificationMode: "default" | "muted" | "delayed" | "hidden";
}

const initial: UiState = {
  fontSizePct: 100,
  contrastPct: 100,
  densityPct: 100,
  sidebarVisible: true,
  notificationMode: "default",
};

function applyDecision(prev: UiState, d: AdaptationDecision): UiState {
  // Start from baseline each tick so we get a clean apply.
  const next: UiState = { ...initial };
  for (const a of d.actions) {
    switch (a.kind) {
      case "increase_font":
        next.fontSizePct = 100 + 100 * a.magnitude;
        break;
      case "reduce_density":
        next.densityPct = 100 - 50 * a.magnitude;
        break;
      case "increase_contrast":
        next.contrastPct = 100 + 50 * a.magnitude;
        break;
      case "soften_contrast":
        next.contrastPct = 100 - 25 * a.magnitude;
        break;
      case "hide_sidebar":
      case "minimal_layout":
        if (a.magnitude > 0.5) next.sidebarVisible = false;
        break;
      case "mute_nonessential":
        next.notificationMode = "muted";
        break;
      case "hide_notifications":
        next.notificationMode = "hidden";
        break;
      default:
        // Unknown actions (e.g. haptics) are simply ignored by the UI renderer.
        break;
    }
  }
  // Suppress unused-parameter lint while keeping the prev arg for callers
  // that want stateful UI animation.
  void prev;
  return next;
}

const scenarios = [
  { label: "calm",       stress: 0.2, fatigue: 0.2 },
  { label: "stressed",   stress: 0.85, fatigue: 0.3 },
  { label: "tired",      stress: 0.4, fatigue: 0.85 },
  { label: "overloaded", stress: 0.9, fatigue: 0.85 },
] as const;

console.log("EFX engine — UI adaptation demo");
console.log("================================\n");
console.log(
  "Each scenario uses a fresh engine so a single tick converges to its " +
    "policy (in production, the same engine is reused across ticks and EMA " +
    "smooths transitions).\n",
);

let ui = initial;
let ts = 1_700_000_000_000;
for (const sc of scenarios) {
  // Fresh engine per scenario for didactic clarity.
  const engine = new EfxEngine();
  ts += 1000;
  const d = engine.process({
    ts_ms: ts,
    signals: [
      { modality: "bio" as const, name: "heart_rate_norm", value: sc.stress },
      { modality: "bio" as const, name: "gsr_norm", value: sc.stress },
      { modality: "bio" as const, name: "eye_blink_rate", value: sc.fatigue },
    ],
  });
  ui = applyDecision(ui, d);
  console.log(`Scenario: ${sc.label}`);
  console.log(`  policy   : ${d.policyId}  (mode=${d.mode})`);
  console.log(`  ui.state :`);
  console.log(`    fontSize       : ${ui.fontSizePct.toFixed(0)}%`);
  console.log(`    contrast       : ${ui.contrastPct.toFixed(0)}%`);
  console.log(`    density        : ${ui.densityPct.toFixed(0)}%`);
  console.log(`    sidebar        : ${ui.sidebarVisible ? "visible" : "hidden"}`);
  console.log(`    notifications  : ${ui.notificationMode}`);
  console.log();
}
