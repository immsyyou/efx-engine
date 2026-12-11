/** Outils de test (données SYNTHÉTIQUES). */
import { EfxEngine, type EfxEngineOptions, type FideleDecision } from "../engine.js";
import { DEMO_PROFILE_NON_RATIFIE, type EngineProfile } from "../profile.js";
import { FakeClock } from "../../core/time.js";
import { SyntheticSensors, defaultControls, type Controls } from "../../../demo/scenario/synthetique.js";

export const T0 = 1_700_000_000_000;

/** Profil de démonstration modifié pour un test (copie profonde partielle). */
export function profileWith(patch: (p: EngineProfile) => void): EngineProfile {
  const p = JSON.parse(JSON.stringify(DEMO_PROFILE_NON_RATIFIE)) as EngineProfile;
  patch(p);
  return p;
}

/** Horloge de latence simulée : chaque décision « coûte » costs[i] ms (cycle). */
export function fakeLatencyClock(costs: number[]): () => number {
  let calls = 0;
  let now = 0;
  let i = 0;
  return () => {
    calls++;
    if (calls % 2 === 0) { now += costs[i % costs.length]!; i++; }
    return now;
  };
}

export function engine(opts: Partial<EfxEngineOptions> = {}): EfxEngine {
  return new EfxEngine({ profile: DEMO_PROFILE_NON_RATIFIE, clock: new FakeClock(T0), latencyClock: fakeLatencyClock([1]), ...opts });
}

export interface Step { d: number; controls?: Partial<{ [K in keyof Controls]: Partial<Controls[K]> }>; dt?: number }

/** Joue une suite de pas synthétiques (1 décision par pas, dt ms entre décisions). */
export function run(e: EfxEngine, steps: Step[], seed = 2025, start = T0): { decisions: FideleDecision[]; t: number; sensors: SyntheticSensors } {
  const sensors = new SyntheticSensors(seed);
  const c = defaultControls();
  let t = start;
  const decisions: FideleDecision[] = [];
  for (const s of steps) {
    if (s.controls) for (const [m, v] of Object.entries(s.controls)) Object.assign(c[m as keyof Controls], v);
    const dt = s.dt ?? 1000;
    const samples = sensors.samplesBetween(t, t + dt, s.d, c);
    t += dt;
    decisions.push(e.process({ ts_ms: t, signals: samples }));
  }
  return { decisions, t, sensors };
}

export const rep = (n: number, step: Step): Step[] => Array.from({ length: n }, () => ({ ...step }));
