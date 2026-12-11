/**
 * Tests du moteur EFX 0.2.0-fidele — un bloc par mécanisme du texte du 11-08-2025.
 * Toutes les données sont SYNTHÉTIQUES (aucun capteur ni utilisateur réel).
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { EfxEngine } from "../engine.js";
import { DEMO_PROFILE_NON_RATIFIE, validateProfile } from "../profile.js";
import { normalizeValue, hampel } from "../preprocessing.js";
import { combine, fusionWeight, S_AXIS_SHARE, type StateModel } from "../cognitive.js";
import { EfxEngineV01 } from "../../index.js";
import { FakeClock } from "../../core/time.js";
import { canonicalJson, hashHex } from "../../core/crypto.js";
import { AdaptationLevelPolicy } from "../../mechanisms/levels.js";
import { prng } from "../../../demo/scenario/synthetique.js";
import { T0, engine, fakeLatencyClock, profileWith, rep, run } from "./helpers.js";

const spec = (key: string) => DEMO_PROFILE_NON_RATIFIE.acquisition.registry.find((s) => `${s.modality}:${s.name}` === key)!;
const sig = (modality: string, name: string, value: number, ts_ms: number, confidence = 1) => ({ modality, name, value, ts_ms, confidence }) as any;

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("profil : aucune valeur implicite, valeurs NON RATIFIÉES", () => {
  it("le moteur exige un profil explicite et le profil de démonstration est marqué non ratifié", () => {
    expect(() => new EfxEngine(undefined as any)).toThrow(/EFX-PROFILE-001/);
    expect(DEMO_PROFILE_NON_RATIFIE.ratified).toBe(false);
    expect(DEMO_PROFILE_NON_RATIFIE.notice).toMatch(/NON RATIFIÉES/);
    expect(() => validateProfile(profileWith((p) => { p.abstention.theta = 0; }))).toThrow(/theta/);
    expect(() => validateProfile(profileWith((p) => { p.acquisition.registry = [...p.acquisition.registry, p.acquisition.registry[0]!]; }))).toThrow(/duplicate/);
  });
  it("reprend les valeurs historiques : seuils 13-08-2025, durée minimale 11-11-2025, α du moteur 0.1.0", () => {
    expect([...DEMO_PROFILE_NON_RATIFIE.levels.enter]).toEqual([0.35, 0.6, 0.8]);
    expect([...DEMO_PROFILE_NON_RATIFIE.levels.exit]).toEqual([0.3, 0.55, 0.75]);
    expect(DEMO_PROFILE_NON_RATIFIE.levels.minDurationMs).toBe(2000);
    expect(DEMO_PROFILE_NON_RATIFIE.preprocessing.alpha).toBe(0.4);
  });
});

describe("module 1 — acquisition : horodatage par échantillon, registre, rejets motivés", () => {
  it("accepte des valeurs BRUTES en unités physiques (72 bpm) et rejette avec motif, jamais en silence", () => {
    const e = engine();
    const rep1 = e.push({ ts_ms: T0 + 1000, signals: [
      sig("bio", "heart_rate_bpm", 72, T0 + 900),
      sig("bio", "heart_rate_bpm", 300, T0 + 950), // hors plage physique [25, 250]
      sig("bio", "heart_rate_norm", 72, T0 + 950), // valeur brute envoyée sous un nom normalisé
      sig("bio", "unknown_sensor", 1, T0 + 960),
      sig("ui", "error_rate", NaN, T0 + 970),
      sig("ui", "error_rate", 0.2, T0 + 980, 2),
      { modality: "ui", name: "error_rate", value: 0.2, ts_ms: -5 } as any,
    ] });
    expect(rep1.accepted.map((a) => [a.key, a.ts_ms, a.raw])).toEqual([["bio:heart_rate_bpm", T0 + 900, 72]]);
    expect(rep1.rejected.map((r) => r.reason)).toEqual(["out-of-physical-range", "out-of-physical-range", "unknown-signal", "non-finite", "invalid-confidence", "invalid-timestamp"]);
    const d = e.decide(T0 + 1000);
    expect((d.trace.rejected as unknown[]).length).toBe(6);
    expect(e.kpis().rejectedSamples).toEqual({ "out-of-physical-range": 2, "unknown-signal": 1, "non-finite": 1, "invalid-confidence": 1, "invalid-timestamp": 1 });
  });
  it("compatibilité 0.1.0 : sans ts_ms d'échantillon, l'horodatage du lot s'applique", () => {
    const e = engine();
    const r = e.push({ ts_ms: T0 + 500, signals: [{ modality: "ui", name: "error_rate", value: 0.4 }] });
    expect(r.accepted[0]!.ts_ms).toBe(T0 + 500);
  });
  it("mesure la cadence par signal et la couverture = échantillons / (F·W)", () => {
    const e = engine();
    const s: any[] = [];
    for (let k = 0; k < 12; k++) s.push(sig("bio", "heart_rate_bpm", 70, T0 + 1000 + k * 250)); // 4 Hz sur 3 s
    s.push(sig("ui", "error_rate", 0.1, T0 + 3000)); // 1 seul échantillon UI sur 3 s (attendu 3)
    const d = e.process({ ts_ms: T0 + 3999, signals: s });
    const sigs = d.trace.signals as any[];
    const hr = sigs.find((x) => x.key === "bio:heart_rate_bpm");
    const er = sigs.find((x) => x.key === "ui:error_rate");
    expect(hr.n).toBe(12);
    expect(hr.hz).toEqual({ measured: 4, expected: 1, ok: true });
    expect(hr.c.coverage).toBe(1);
    expect(er.n).toBe(1);
    expect(er.hz.ok).toBe(false);
    expect(er.c.coverage).toBeCloseTo(1 / 3, 6);
  });
});

describe("module 2 — normalisation, filtrage, alignement temporel, fenêtre W en ms, EMA", () => {
  it("normalisation min-max sur plage déclarée : 72 bpm → 0,22 ; sens inversé pour la VFC", () => {
    expect(normalizeValue(spec("bio:heart_rate_bpm"), 72)).toBeCloseTo(0.22, 12); // (72−50)/(150−50)
    expect(normalizeValue(spec("bio:heart_rate_bpm"), 40)).toBe(0); // écrêtage sous la plage de normalisation
    expect(normalizeValue(spec("bio:hrv_rmssd_ms"), 55)).toBeCloseTo(0.5, 12); // 1 − (55−10)/90
    expect(normalizeValue(spec("bio:hrv_rmssd_ms"), 100)).toBe(0); // VFC haute = pas de charge
    // option documentée : écart à la ligne de base de session (ici repos à 70 bpm)
    expect(normalizeValue(spec("bio:heart_rate_bpm"), 90, 70)).toBeCloseTo(0.2, 12);
    expect(normalizeValue(spec("bio:heart_rate_bpm"), 60, 70)).toBe(0);
  });
  it("le moteur 0.1.0 n'avait aucune normalisation : 72 bpm devenait 1 (sonde N1, comportement « avant »)", () => {
    const old = new EfxEngineV01({ clock: new FakeClock(T0) });
    const d = old.process({ ts_ms: T0 + 1, signals: [{ modality: "bio", name: "heart_rate_norm", value: 72 }] });
    expect(d.csp.axes.stress).toBe(1);
  });
  it("ligne de base de session : établie après N échantillons, puis appliquée", () => {
    const e = engine({ profile: profileWith((p) => { p.preprocessing.normalization = "session-baseline"; p.preprocessing.baselineSamples = 4; }) });
    e.push({ ts_ms: T0 + 1000, signals: [70, 72, 68, 70].map((v, i) => sig("bio", "heart_rate_bpm", v, T0 + 100 + i * 250)) });
    e.push({ ts_ms: T0 + 2000, signals: [sig("bio", "heart_rate_bpm", 90, T0 + 1900)] });
    const d = e.decide(T0 + 2000);
    const hr = (d.trace.signals as any[]).find((x) => x.key === "bio:heart_rate_bpm");
    expect(hr.baseline).toBe(70);
  });
  it("filtre de Hampel : une pointe isolée est remplacée par la médiane et comptée comme artefact", () => {
    const h = hampel([0.2, 0.21, 0.19, 0.2, 0.95, 0.2, 0.21], 3, 5);
    expect(h.outliers).toBe(1);
    expect(h.filtered[4]).toBeCloseTo(0.2, 12);
    const e = engine();
    const s = Array.from({ length: 12 }, (_, k) => sig("bio", "heart_rate_bpm", k === 6 ? 180 : 70 + (k % 2), T0 + 1000 + k * 250));
    const d = e.process({ ts_ms: T0 + 3999, signals: s });
    const hr = (d.trace.signals as any[]).find((x) => x.key === "bio:heart_rate_bpm");
    expect(hr.artefacts).toBe(1);
    expect(hr.c.quality).toBeCloseTo(11 / 12, 6);
    expect(hr.normalized).toBeLessThan(0.22); // la pointe à 180 bpm n'a pas tiré la moyenne
  });
  it("fenêtre W en millisecondes : seuls les échantillons horodatés dans [t−W, t] sont agrégés", () => {
    const mk = (W: number) => engine({ profile: profileWith((p) => { p.preprocessing.W_ms = W; p.preprocessing.alpha = 1; }) });
    const samples = [sig("bio", "heart_rate_bpm", 150, T0 + 1000), sig("bio", "heart_rate_bpm", 50, T0 + 4500), sig("bio", "heart_rate_bpm", 50, T0 + 5000)];
    const at = (W: number) => (mk(W).process({ ts_ms: T0 + 5000, signals: samples }).trace.signals as any[])[0];
    expect(at(1000)).toMatchObject({ n: 2, normalized: 0 }); // 150 bpm à t−4000 hors fenêtre
    expect(at(5000)).toMatchObject({ n: 3 });
    expect(at(5000).normalized).toBeCloseTo(1 / 3, 6);
  });
  it("alignement de flux à cadences différentes sur l'instant de décision (échantillon-et-maintien borné)", () => {
    const e = engine();
    const t = T0 + 10_000;
    const s = [
      ...Array.from({ length: 12 }, (_, k) => sig("bio", "heart_rate_bpm", 80, t - 2750 + k * 250)), // 4 Hz
      sig("ui", "error_rate", 0.3, t - 2300), sig("ui", "error_rate", 0.3, t - 1300), sig("ui", "error_rate", 0.3, t - 300), // 1 Hz, phase décalée
      sig("context", "task_load", 0.5, t - 4200), // 0,2 Hz : hors fenêtre W, maintenu (≤ 2 périodes)
      sig("bio", "eye_blink_per_min", 20, t - 12_000), // trop ancien : absent, pas inventé
    ];
    // arrivée désordonnée : l'ordre d'envoi n'a pas d'effet
    const d1 = engine().process({ ts_ms: t, signals: [...s].reverse() });
    const d = e.process({ ts_ms: t, signals: s });
    const by = Object.fromEntries((d.trace.signals as any[]).map((x) => [x.key, x]));
    expect(by["bio:heart_rate_bpm"]).toMatchObject({ n: 12, held: false, ageMs: 0 });
    expect(by["ui:error_rate"]).toMatchObject({ n: 3, held: false, ageMs: 300 });
    expect(by["context:task_load"]).toMatchObject({ n: 0, held: true, ageMs: 4200 });
    expect(by["context:task_load"].c.freshness).toBe(1); // ≤ une période attendue (5 s)
    expect(by["bio:eye_blink_per_min"]).toMatchObject({ n: 0, held: false, normalized: null });
    expect(by["bio:eye_blink_per_min"].c.signal).toBe(0);
    expect(d1.traceHash).toBe(d.traceHash);
  });
  it("EMA par décision sur la valeur agrégée (rev. 9 : fenêtre W + EMA)", () => {
    const e = engine({ profile: profileWith((p) => { p.preprocessing.W_ms = 500; }) });
    const d1 = e.process({ ts_ms: T0 + 1000, signals: [sig("ui", "error_rate", 0, T0 + 1000)] });
    const d2 = e.process({ ts_ms: T0 + 2000, signals: [sig("ui", "error_rate", 1, T0 + 2000)] });
    expect((d1.trace.signals as any[])[0].smoothed).toBe(0);
    expect((d2.trace.signals as any[])[0].smoothed).toBeCloseTo(0.4, 12); // α = 0,4
  });
});

describe("module 3 — confiance par signal/modalité, C_s, fusion pondérée par la confiance BRANCHÉE", () => {
  it("la confiance change S(t) (sonde C1 inversée) — et ne le changeait pas dans le moteur 0.1.0", () => {
    const S = (confBio: number) => run(engine(), rep(6, { d: 0.8, controls: { bio: { confidence: confBio } } }), 7).decisions.at(-1)!;
    const hi = S(1), lo = S(0.05);
    expect(hi.score).not.toBeNull();
    expect(lo.score).not.toBeNull();
    expect(Math.abs(hi.score! - lo.score!)).toBeGreaterThan(0.005);
    // la contribution bio est bien pondérée par sa confiance
    const effBio = (d: typeof hi) => (d.trace.contributions as any[]).filter((c) => c.feature.startsWith("bio:")).reduce((x, c) => x + (c.stress?.eff ?? 0), 0);
    expect(effBio(lo)).toBeLessThan(effBio(hi));
    // avant (0.1.0) : S identique quelle que soit la confiance
    const old = (c: number) => new EfxEngineV01({ clock: new FakeClock(T0) }).process({ ts_ms: T0 + 1, signals: [
      { modality: "bio", name: "heart_rate_norm", value: 0.9, confidence: c }, { modality: "ui", name: "error_rate", value: 0.2 }, { modality: "bio", name: "eye_blink_rate", value: 0.5, confidence: c },
    ] }).score;
    expect(old(1)).toBe(old(0.05));
  });
  it("confiance du signal = déclarée × fraîcheur × couverture × qualité ; C_s pondérée par les poids de fusion", () => {
    const d = run(engine(), rep(5, { d: 0.5, controls: { ui: { confidence: 0.5 } } })).decisions.at(-1)!;
    for (const s of d.trace.signals as any[]) expect(s.c.signal).toBeCloseTo(s.c.declared * s.c.freshness * s.c.coverage * s.c.quality, 5);
    const feats = (d.trace.features as any[]).filter((f) => f.expected && f.g > 0);
    const Cs = feats.reduce((x, f) => x + f.g * f.c, 0) / feats.reduce((x, f) => x + f.g, 0);
    expect(d.confidence).toBeCloseTo(Cs, 5);
    const ui = (d.trace.modalities as any[]).find((m) => m.modality === "ui");
    expect(ui.c).toBeCloseTo(0.5, 5);
    expect(fusionWeight("bio:heart_rate_norm")).toBeCloseTo(S_AXIS_SHARE.stress * 0.3, 12);
    expect(fusionWeight("context:noise_level")).toBe(0);
  });
  it("C_s n'est pas lissée : elle suit la confiance du tick courant", () => {
    const { decisions } = run(engine(), [...rep(6, { d: 0.5 }), { d: 0.5, controls: { ui: { confidence: 0.2 } } }]);
    const before = decisions.at(-2)!, now = decisions.at(-1)!;
    const ui = (d: typeof now) => (d.trace.modalities as any[]).find((m) => m.modality === "ui").c;
    expect(ui(before)).toBeCloseTo(1, 6);
    expect(ui(now)).toBeCloseTo(0.2, 6); // effet complet au même tick (une EMA α=0,4 donnerait 0,68)
    expect(before.confidence - now.confidence).toBeGreaterThan(0.15);
  });
  it("modalité manquante : repondération (aucune imputation), S reste calculable", () => {
    const { decisions } = run(engine(), [...rep(6, { d: 0.6 }), { d: 0.6, controls: { ui: { connected: false } } }]);
    const d = decisions.at(-1)!;
    const ui = (d.trace.modalities as any[]).find((m) => m.modality === "ui");
    expect(ui.useful).toBe(false);
    expect(d.score).not.toBeNull();
    for (const c of d.trace.contributions as any[]) if (c.feature.startsWith("ui:")) expect(c.stress?.eff ?? 0).toBe(0);
  });
  it("explicabilité : contributions score×poids×confiance exposées, leur somme reconstitue S brut", () => {
    const d = run(engine(), rep(5, { d: 0.7 })).decisions.at(-1)!;
    const contribs = d.trace.contributions as any[];
    expect(contribs.length).toBeGreaterThan(5);
    const hr = contribs.find((c) => c.feature === "bio:heart_rate_norm");
    expect(hr.stress.scoreXweightXconf).toBeCloseTo(hr.value * hr.stress.w * hr.c, 5);
    const sum = contribs.reduce((x, c) => x + c.shareOfRawS, 0);
    expect(sum).toBeCloseTo((d.trace.S as any).raw, 5);
  });
});

describe("abstention θ (rev. 10) — au même tick, sur la confiance capteur", () => {
  it("capteurs à confiance 0 → abstention IMMÉDIATE au même tick, rollback complet", () => {
    const { decisions } = run(engine(), [...rep(12, { d: 0.9 }), { d: 0.9, controls: { bio: { connected: false }, ui: { confidence: 0 } } }]);
    const before = decisions.at(-2)!, d = decisions.at(-1)!;
    expect(before.level).toBeGreaterThan(0);
    expect(d).toMatchObject({ abstained: true, level: 0, transition: "abstain", actions: [] });
    expect(d.abstainReason).toMatch(/no-useful-modality|sensor-confidence-below-theta/);
    expect(d.removed.every((r) => r.cause === "abstention")).toBe(true);
    expect(d.removed.length).toBe(before.actions.length);
  });
  it("perte d'un capteur lourd (bio) signalée par son pilote → C_s < θ et abstention au même tick", () => {
    const { decisions } = run(engine(), [...rep(10, { d: 0.9 }), { d: 0.9, controls: { bio: { connected: false } } }]);
    const d = decisions.at(-1)!;
    expect(decisions.at(-2)!.abstained).toBe(false);
    expect(d).toMatchObject({ abstained: true, abstainReason: "sensor-confidence-below-theta", level: 0 });
    expect(d.confidence).toBeLessThan(0.6);
  });
  it("le moteur 0.1.0 ne s'abstenait jamais (plancher 0,3, comportement « avant »)", () => {
    const old = new EfxEngineV01({ clock: new FakeClock(T0) });
    let d: any;
    for (let i = 1; i <= 6; i++) d = old.process({ ts_ms: T0 + i * 1000, signals: [{ modality: "bio", name: "heart_rate_norm", value: 0.95, confidence: 0 }, { modality: "bio", name: "eye_blink_rate", value: 0.95, confidence: 0 }] });
    expect(d.confidence).toBeGreaterThanOrEqual(0.3);
    expect(d.actions.length).toBeGreaterThan(1);
  });
  it("aucune modalité utile → abstention, jamais d'état « nominal » inventé", () => {
    const e = engine();
    const d = e.process({ ts_ms: T0 + 1000, signals: [sig("context", "noise_db", 70, T0 + 1000), sig("ui", "click_rate", 0.9, T0 + 1000)] });
    expect(d).toMatchObject({ abstained: true, abstainReason: "no-useful-modality", csp: null, score: null, level: 0, actions: [] });
    // sonde M2 inversée : 0.1.0 inventait un état nominal (S = 0, confiance élevée)
    const old = new EfxEngineV01({ clock: new FakeClock(T0) }).process({ ts_ms: T0 + 1, signals: [{ modality: "context", name: "noise_level", value: 0.9 }] });
    expect(old.score).toBe(0);
  });
  it("une seule modalité utile < minimum configurable (2 : « at least two categories ») → abstention", () => {
    const { decisions } = run(engine(), rep(5, { d: 0.9, controls: { ui: { connected: false, signalLoss: false }, context: { connected: false, signalLoss: false } } }));
    expect(decisions.at(-1)).toMatchObject({ abstained: true, abstainReason: "no-useful-modality" });
    const one = engine({ profile: profileWith((p) => { p.confidence.minUsefulModalities = 1; p.abstention.theta = 0.1; }) });
    const r = run(one, rep(5, { d: 0.9, controls: { ui: { connected: false, signalLoss: false }, context: { connected: false, signalLoss: false } } }));
    expect(r.decisions.at(-1)!.abstained).toBe(false);
  });
  it("comportement à l'abstention configurable : retour à 0 (défaut), mémorisation, ou gel", () => {
    const steps = [...rep(14, { d: 0.75 }), { d: 0.75, controls: { bio: { confidence: 0.1 } } }, { d: 0.75, controls: { bio: { confidence: 1 } } }];
    const go = (on: "reset-state" | "hold-state" | "freeze") => run(engine({ profile: profileWith((p) => { p.abstention.onAbstain = on; }) }), steps).decisions;
    const reset = go("reset-state"), hold = go("hold-state"), freeze = go("freeze");
    expect(reset.at(-3)!.level).toBe(2);
    expect(reset.at(-2)).toMatchObject({ level: 0, transition: "abstain" });
    expect(reset.at(-1)!.level).toBe(0); // repartir de 0, durée minimale à respecter
    expect(hold.at(-2)).toMatchObject({ level: 0, transition: "abstain" });
    expect(hold.at(-1)!.level).toBe(2); // reprise au niveau mémorisé
    expect(freeze.at(-2)).toMatchObject({ level: 2, transition: "freeze", abstained: true, removed: [] });
  });
});

describe("module 4 — chemin de décision UNIQUE : niveaux 0-3 à double seuil", () => {
  it("le mode et les actions sont DÉRIVÉS du niveau (table niveau → adaptations)", () => {
    const { decisions } = run(engine(), [...rep(14, { d: 1 }), ...rep(16, { d: 0 })]);
    const table = DEMO_PROFILE_NON_RATIFIE.adaptations.table;
    for (const d of decisions) {
      if (d.level === 0) { expect(d.mode).toBe("normal"); expect(d.actions).toEqual([]); continue; }
      const variant = d.policyId.split(":")[1] as "stress" | "fatigue";
      expect(d.mode).toBe(table[d.level as 1 | 2 | 3].mode[variant]);
      const allowed = new Set([1, 2, 3].filter((L) => L <= d.level).flatMap((L) => [...table[L as 1 | 2 | 3].adaptations.stress, ...table[L as 1 | 2 | 3].adaptations.fatigue].map((a) => a.intent)));
      for (const a of d.actions) expect(allowed.has(String(a.meta!.intent))).toBe(true);
    }
    expect(decisions.map((d) => d.level)).toContain(3);
  });
  it("oscillation autour d'un seuil : une seule transition, aucun clignotement", () => {
    const e = engine({ profile: profileWith((p) => { p.levels.minDurationMs = 0; }) });
    const steps = Array.from({ length: 48 }, (_, i) => ({ d: i < 8 ? 0.15 : i % 4 < 2 ? 0.2 : 0.36 }));
    const { decisions } = run(e, steps, 11);
    const S = decisions.slice(10).map((d) => d.score!);
    const crossings = S.slice(1).filter((x, i) => (x >= 0.35) !== (S[i]! >= 0.35)).length;
    expect(crossings).toBeGreaterThanOrEqual(4); // un seuil unique clignoterait…
    expect(Math.min(...S)).toBeGreaterThan(0.3); // …la bande d'hystérésis [0,30 ; 0,35] l'absorbe
    const tr = decisions.filter((d) => d.transition === "enter" || d.transition === "exit");
    expect(tr.map((d) => `${d.transition}:${d.level}`)).toEqual(["enter:1"]);
  });
  it("durée minimale : aucune transition avant 2000 ms, un niveau à la fois", () => {
    const { decisions } = run(engine(), rep(12, { d: 1, dt: 500 }));
    const enters = decisions.filter((d) => d.transition === "enter").map((d) => [d.ts_ms - T0, d.level]);
    expect(enters[0]).toEqual([2000, 1]);
    for (let i = 1; i < enters.length; i++) {
      expect(enters[i]![0]! - enters[i - 1]![0]!).toBeGreaterThanOrEqual(2000);
      expect(enters[i]![1]).toBe(enters[i - 1]![1]! + 1);
    }
  });
  it("rollback exact : la descente retire exactement les adaptations des niveaux quittés", () => {
    const { decisions } = run(engine(), [...rep(16, { d: 1 }), ...rep(20, { d: 0 })]);
    const exits = decisions.filter((d) => d.transition === "exit");
    expect(exits.map((d) => d.level)).toEqual([2, 1, 0]);
    for (const d of exits) {
      for (const r of d.removed) expect(r.triggerLevel).toBeGreaterThan(d.level);
      expect(d.removed.every((r) => r.cause === "level-exit")).toBe(true);
      for (const a of d.actions) expect(Number(a.meta!.triggerLevel)).toBeLessThanOrEqual(d.level);
    }
    expect(decisions.at(-1)!.actions).toEqual([]);
  });
  it("écart de portage levels.setThresholds : invariants revérifiés, état conservé", () => {
    const p = new AdaptationLevelPolicy({ enter: [0.35, 0.6, 0.8], exit: [0.3, 0.55, 0.75], minDurationMs: 0, onAbstain: "reset-state" }, T0);
    p.step(0.9, T0 + 1, false);
    expect(() => p.setThresholds([0.35, 0.6, 0.8], [0.4, 0.55, 0.75])).toThrow(/MECH-LEVEL-001/);
    p.setThresholds([0.37, 0.62, 0.82], [0.32, 0.57, 0.77]);
    expect(p.level).toBe(1);
    expect(p.config.enter).toEqual([0.37, 0.62, 0.82]);
  });
});

describe("rollback (c) — durée maximale par adaptation (minuterie du prototype 14-10-2025)", () => {
  it("l'aide proposée au niveau 3 est retirée à échéance (8 s) avec la cause max-duration, le niveau reste 3", () => {
    const { decisions } = run(engine(), rep(26, { d: 1 }));
    const entered = decisions.find((d) => d.applied.some((a) => a.intent === "ui.help.offer"))!;
    const help = entered.applied.find((a) => a.intent === "ui.help.offer")!;
    expect(help.expiresAt).toBe(entered.ts_ms + 8000);
    const expired = decisions.find((d) => d.removed.some((r) => r.intent === "ui.help.offer"))!;
    expect(expired.ts_ms).toBe(entered.ts_ms + 8000);
    expect(expired.removed).toEqual([{ id: help.id, intent: "ui.help.offer", triggerLevel: 3, cause: "max-duration", at: expired.ts_ms }]);
    expect(expired.level).toBe(3);
    expect(expired.actions.some((a) => a.meta!.intent === "ui.help.offer")).toBe(false);
  });
});

describe("latence (rev. 1(d), module 5) — mesure par tick, P50/P95 glissants, budget L", () => {
  it("P95 glissant et dépassement tracé dans la décision et les KPI (aucune action silencieuse)", () => {
    const costs = [...Array(18).fill(5), 80, 120]; // 2 ticks sur 20 au-delà de L = 50 ms
    const e = engine({ latencyClock: fakeLatencyClock(costs) });
    const { decisions } = run(e, rep(20, { d: 0.5 }));
    expect(decisions[18]!.latency).toMatchObject({ ms: 80, tickOverBudget: true, budgetMs: 50 });
    expect(decisions[19]!.latency).toMatchObject({ ms: 120, n: 20, p50: 5, p95: 80, p95OverBudget: true });
    expect((decisions[19]!.trace.latency as any).tickOverBudget).toBe(true);
    expect(e.kpis().latency).toMatchObject({ ticksOverBudget: 2, p95: 80, withinBudget: false });
    const ok = engine({ latencyClock: fakeLatencyClock([3]) });
    run(ok, rep(20, { d: 0.5 }));
    expect(ok.kpis().latency).toMatchObject({ p95: 3, withinBudget: true, ticksOverBudget: 0 });
  });
});

describe("module 6 — rétroaction mesurable, ajustement par règle bornée et réversible", () => {
  const climbTo1 = rep(5, { d: 0.55 });
  it("épisode jugé nuisible (« cela ne m'aide pas ») → rollback sur l'effet + seuils relevés d'un pas", () => {
    const e = engine();
    const r = run(e, climbTo1);
    expect(r.decisions.at(-1)!.level).toBe(1);
    e.reportOutcome({ ts_ms: r.t + 100, kind: "not-helped" });
    const d = e.process({ ts_ms: r.t + 1000, signals: r.sensors.samplesBetween(r.t, r.t + 1000, 0.55, { ui: { confidence: 1, connected: true, signalLoss: true }, bio: { confidence: 1, connected: true, signalLoss: true }, context: { confidence: 1, connected: true, signalLoss: true } }) });
    expect(d.evaluations[0]).toMatchObject({ verdict: "harmful", source: "explicit", level: 1 });
    expect(d.removed.map((x) => x.cause)).toEqual(["effect-negative", "effect-negative"]);
    expect(d.actions).toEqual([]);
    expect(e.thresholds()).toMatchObject({ enter: [0.37, 0.62, 0.82], exit: [0.32, 0.57, 0.77], offset: 0.02 });
    expect(d.adjustments[0]).toMatchObject({ kind: "revert", before: 0, after: 0.02, applied: true });
  });
  it("efficacité MESURÉE avant/après (erreurs par minute) → seuils abaissés ; données insuffisantes → aucun changement", () => {
    const e = engine();
    const r = run(e, climbTo1);
    const entered = r.decisions.find((d) => d.transition === "enter")!.ts_ms;
    for (const k of [1, 2, 3, 4, 5]) e.reportOutcome({ ts_ms: entered - k * 900, kind: "error" }); // 5 erreurs avant
    e.reportOutcome({ ts_ms: entered + 4000, kind: "error" }); // 1 après
    const r2 = run(e, rep(10, { d: 0.55 }), 3, r.t);
    const ev = r2.decisions.flatMap((d) => d.evaluations)[0]!;
    expect(ev).toMatchObject({ verdict: "effective", source: "measured", before: { negatives: 5 }, after: { negatives: 1 } });
    expect(e.thresholds().offset).toBe(-0.02);
    const e2 = engine();
    const s = run(e2, [...climbTo1, ...rep(12, { d: 0.55 })]);
    expect(s.decisions.flatMap((d) => d.evaluations)[0]!.verdict).toBe("insufficient-data");
    expect(e2.thresholds().offset).toBe(0);
  });
  it("borné (|décalage| ≤ maxOffset), journalisé, réversible (undo), oublié en fin de session", () => {
    const e = engine();
    let t = T0;
    const c = { ui: { confidence: 1, connected: true, signalLoss: true }, bio: { confidence: 1, connected: true, signalLoss: true }, context: { confidence: 1, connected: true, signalLoss: true } };
    const sensors = run(e, []).sensors;
    for (let k = 0; k < 40; k++) { // 40 s : plusieurs épisodes jugés nuisibles
      const d = e.process({ ts_ms: t + 1000, signals: sensors.samplesBetween(t, t + 1000, k % 8 < 6 ? 0.9 : 0, c) });
      t += 1000;
      if (d.applied.length) e.reportOutcome({ ts_ms: t + 1, kind: "not-helped" });
    }
    expect(e.thresholds().offset).toBe(0.1); // maxOffset
    const enter = e.thresholds().enter;
    expect(enter[0]! < enter[1]! && enter[1]! < enter[2]!).toBe(true);
    const hist = e.adjustmentHistory();
    expect(hist.filter((h) => h.applied).length).toBe(5);
    e.undoLastAdjustment(t + 10);
    expect(e.thresholds().offset).toBe(0.08);
    expect(e.auditLedger().snapshot().filter((x) => x.payload.kind === "ADJUSTMENT").length).toBeGreaterThan(5);
    expect(e.auditLedger().verify().ok).toBe(true);
    e.close();
    expect(e.adjustmentHistory()).toEqual([]);
    expect(() => e.process({ ts_ms: t + 2000, signals: [] })).toThrow(/EFX-SESSION-001/);
  });
  it("seules des mesures de résultat explicites sont acceptées (aucune inférence)", () => {
    expect(() => engine().reportOutcome({ ts_ms: T0 + 1, kind: "guessed-frustration" as any })).toThrow(/EFX-FB-001/);
  });
});

describe("modèle d'IA (rev. 1(c)) : interface optionnelle, désactivée par défaut, AUCUN modèle entraîné fourni", () => {
  const fake: StateModel = { id: "factice-constant-0.9", kind: "placeholder", label: "MODÈLE FACTICE NON ENTRAÎNÉ (test)", predict: () => ({ score: 0.9, confidence: 1 }) };
  it("désactivé par défaut ; un modèle factice est refusé hors autorisation explicite de test", () => {
    const d = run(engine(), rep(4, { d: 0.5 })).decisions.at(-1)!;
    expect((d.trace.S as any).model).toBeNull();
    expect((d.trace.S as any).value).toBe((d.trace.S as any).rules);
    expect(() => engine({ model: fake, modelWeight: 0.5 })).toThrow(/EFX-MODEL-001/);
    expect(() => engine({ model: fake, allowPlaceholderModel: true })).toThrow(/EFX-MODEL-002/);
  });
  it("règle de combinaison explicite S = (1−λ)·S_règles + λ·S_modèle, λ = poids × confiance du modèle", () => {
    expect(combine(0.4, 0.9, 1, 0.5)).toEqual({ S: 0.65, lambda: 0.5 });
    expect(combine(0.4, 0.9, 0.5, 0.5)).toEqual({ S: 0.525, lambda: 0.25 });
    expect(combine(0.4, null, null, 0.5)).toEqual({ S: 0.4, lambda: 0 });
    const d = run(engine({ model: fake, modelWeight: 0.5, allowPlaceholderModel: true }), rep(4, { d: 0.5 })).decisions.at(-1)!;
    const S = d.trace.S as any;
    expect(S.model).toMatchObject({ kind: "placeholder", label: "MODÈLE FACTICE NON ENTRAÎNÉ (test)", lambda: 0.5 });
    expect(S.value).toBeCloseTo(0.5 * S.rules + 0.45, 5);
  });
});

describe("journal, trace reproductible, déterminisme", () => {
  const scenario = [...rep(14, { d: 0.9 }), { d: 0.9, controls: { bio: { connected: false } } }, ...rep(3, { d: 0.9, controls: { bio: { connected: true } } }), ...rep(10, { d: 0.1 })];
  it("même scénario, même horloge simulée → mêmes traces, mêmes empreintes, même registre", () => {
    const a = run(engine(), scenario), b = run(engine(), scenario);
    expect(a.decisions.map((d) => d.traceHash)).toEqual(b.decisions.map((d) => d.traceHash));
    const e1 = engine(), e2 = engine();
    run(e1, scenario); run(e2, scenario);
    expect(e1.auditLedger().snapshot().at(-1)!.thisHash).toBe(e2.auditLedger().snapshot().at(-1)!.thisHash);
  });
  it("chaque décision porte une trace complète ; son empreinte est chaînée dans le registre d'audit", () => {
    const e = engine();
    const { decisions } = run(e, scenario);
    const keys = ["rejected", "signals", "features", "modalities", "Cs", "theta", "contributions", "axes", "S", "abstention", "level", "mode", "adaptations", "feedback", "latency"];
    for (const d of decisions) {
      for (const k of keys) expect(d.trace).toHaveProperty(k);
      expect(d.traceHash).toBe(hashHex(canonicalJson(d.trace)));
    }
    const led = e.auditLedger();
    expect(led.verify().ok).toBe(true);
    const ev = led.snapshot().filter((x) => x.payload.traceHash);
    expect(ev.map((x) => x.payload.traceHash)).toEqual(decisions.map((d) => d.traceHash));
    expect(ev.some((x) => x.payload.kind === "ABSTENTION")).toBe(true);
    expect(ev.some((x) => x.payload.kind === "ROLLBACK")).toBe(true);
    expect(e.traces().length).toBe(decisions.length);
  });
  it("le temps ne recule pas dans une session", () => {
    const e = engine();
    e.decide(T0 + 10);
    expect(() => e.decide(T0 + 9)).toThrow(/EFX-TIME-002/);
  });
});

describe("propriétés", () => {
  it("baisser UNIFORMÉMENT la confiance des capteurs ne monte jamais le niveau (onAbstain = reset-state, 150 parcours)", () => {
    const rnd = prng(42);
    for (let k = 0; k < 150; k++) {
      const n = 10 + Math.floor(rnd() * 25);
      const ds = Array.from({ length: n }, () => rnd());
      const c = 0.5 + rnd() * 0.5, lower = c * rnd();
      const steps = (conf: number) => ds.map((d) => ({ d, controls: { ui: { confidence: conf }, bio: { confidence: conf }, context: { confidence: conf } } }));
      const A = run(engine(), steps(c), 900 + k).decisions, B = run(engine(), steps(lower), 900 + k).decisions;
      for (let i = 0; i < n; i++) {
        expect(B[i]!.level, `parcours ${k} pas ${i}`).toBeLessThanOrEqual(A[i]!.level);
        if (A[i]!.score !== null && B[i]!.score !== null) expect(B[i]!.score!).toBeCloseTo(A[i]!.score!, 9); // fusion invariante à l'échelle
      }
    }
  });
  it("tout reste borné : axes, S, C_s dans [0,1] ; niveau 0-3 ; magnitudes [0,1] (scénarios aléatoires)", () => {
    const rnd = prng(7);
    for (let k = 0; k < 30; k++) {
      const steps = Array.from({ length: 30 }, () => ({ d: rnd(), controls: { bio: { confidence: rnd(), connected: rnd() > 0.1 }, ui: { confidence: rnd() } } }));
      for (const d of run(engine(), steps, k).decisions) {
        expect(d.confidence >= 0 && d.confidence <= 1).toBe(true);
        if (d.score !== null) expect(d.score >= 0 && d.score <= 1).toBe(true);
        if (d.csp) for (const v of Object.values(d.csp.axes)) expect(v >= 0 && v <= 1).toBe(true);
        expect([0, 1, 2, 3]).toContain(d.level);
        for (const a of d.actions) expect(a.magnitude >= 0 && a.magnitude <= 1).toBe(true);
        if (d.abstained && DEMO_PROFILE_NON_RATIFIE.abstention.onAbstain !== "freeze") expect(d.actions).toEqual([]);
      }
    }
  });
});
