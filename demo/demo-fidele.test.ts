/**
 * DÉMONSTRATION AUTOMATISÉE DE BOUT EN BOUT — EFX 0.2.0-fidele.
 *
 * DONNÉES SYNTHÉTIQUES (demo/scenario/synthetique.ts) ; horloge de décision SIMULÉE ;
 * latence SIMULÉE (coût fixé par pas) pour que la trace soit reproductible à l'octet.
 * Aucun capteur réel, aucune personne réelle : rien ici ne valide un usage réel.
 *
 * Produit : demo/sorties/trace.jsonl, demo/sorties/parcours.csv, demo/sorties/EMPREINTE.txt
 * Lancement : ./node_modules/.bin/vitest run demo
 */
import { describe, it, expect } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { EfxEngine, type FideleDecision } from "../src/fidele/engine.js";
import { DEMO_PROFILE_NON_RATIFIE } from "../src/fidele/profile.js";
import { FakeClock } from "../src/core/time.js";
import { canonicalJson } from "../src/core/crypto.js";
import { SyntheticSensors } from "./scenario/synthetique.js";
import { PARCOURS, controlesInitiaux } from "./scenario/parcours.js";

const T0 = 1_700_000_000_000;
const OUT = join(__dirname, "sorties");
/** Empreinte attendue de trace.jsonl (mise à jour volontaire uniquement, avec justification). */
const EMPREINTE_ATTENDUE = process.env.EFX_EMPREINTE_ATTENDUE ?? "0253aeb9e67a438c371505e2045b93ba1807df831be068afdf096c1b8b13f34a";

interface Pas { i: number; phase: string; d: number; dec: FideleDecision }

function jouer(): { pas: Pas[]; engine: EfxEngine } {
  let cout = 2;
  let appels = 0;
  let horloge = 0;
  const latencyClock = () => { appels++; if (appels % 2 === 0) horloge += cout; return horloge; };
  const engine = new EfxEngine({ profile: DEMO_PROFILE_NON_RATIFIE, clock: new FakeClock(T0), latencyClock });
  const capteurs = new SyntheticSensors(20251114);
  const c = controlesInitiaux();
  const pas: Pas[] = [];
  let t = T0;
  PARCOURS.forEach((p, k) => {
    if (p.controls) for (const [m, v] of Object.entries(p.controls)) Object.assign(c[m as keyof typeof c], v);
    const t1 = t + 1000;
    const signals = capteurs.samplesBetween(t, t1, p.d, c);
    for (const s of p.inject ?? []) { const { avantMs, ...rest } = s; signals.push({ ...rest, ts_ms: t1 - avantMs }); }
    for (const o of p.outcomes ?? []) engine.reportOutcome({ ts_ms: t1 - o.avantMs, kind: o.kind });
    cout = p.latenceSimuleeMs ?? 2;
    const dec = engine.process({ ts_ms: t1, signals });
    pas.push({ i: k + 1, phase: p.phase, d: p.d, dec });
    t = t1;
  });
  return { pas, engine };
}

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const f3 = (x: number | null | undefined) => (x === null || x === undefined ? "" : x.toFixed(3));

describe("Démonstration EFX 0.2.0-fidele (SYNTHÉTIQUE, déterministe)", () => {
  const { pas, engine } = jouer();
  const D = (i: number) => pas[i - 1]!.dec;

  it("produit trace.jsonl, parcours.csv et une empreinte SHA-256 stable", () => {
    mkdirSync(OUT, { recursive: true });
    const jsonl = pas.map((p) => canonicalJson(p.dec.trace)).join("\n") + "\n";
    const mod = (d: FideleDecision, m: string) => (d.trace.modalities as any[]).find((x) => x.modality === m)?.c ?? null;
    const rows = ["pas;t_rel_ms;phase;difficulte_synthetique;S;C_s;c_ui;c_bio;c_context;stress;fatigue;niveau;transition;abstention;mode;intentions_actives;retraits(cause);evaluations;decalage_seuils;latence_simulee_ms;p95_ms;rejets"];
    for (const p of pas) {
      const d = p.dec;
      rows.push([
        p.i, d.ts_ms - T0, p.phase, p.d, f3(d.score), f3(d.confidence), f3(mod(d, "ui")), f3(mod(d, "bio")), f3(mod(d, "context")),
        f3(d.csp?.axes.stress), f3(d.csp?.axes.fatigue), d.level, d.transition, d.abstainReason ?? "", d.mode,
        d.actions.map((a) => a.meta!.intent).join(" "), d.removed.map((r) => `${r.intent}(${r.cause})`).join(" "),
        d.evaluations.map((e) => `${e.episodeId}:${e.verdict}/${e.source}`).join(" "), (d.trace.feedback as any).offset,
        d.latency.ms, d.latency.p95, (d.trace.rejected as any[]).map((r) => `${r.key}:${r.reason}`).join(" "),
      ].join(";"));
    }
    const csv = rows.join("\n") + "\n";
    const ledger = engine.auditLedger().snapshot();
    const empreinte = sha(jsonl);
    writeFileSync(join(OUT, "trace.jsonl"), jsonl);
    writeFileSync(join(OUT, "parcours.csv"), csv);
    writeFileSync(join(OUT, "EMPREINTE.txt"), [
      "DÉMONSTRATION EFX 0.2.0-fidele — DONNÉES SYNTHÉTIQUES, horloge et latence SIMULÉES",
      `profil: ${DEMO_PROFILE_NON_RATIFIE.id} (ratifié: ${DEMO_PROFILE_NON_RATIFIE.ratified})`,
      `pas: ${pas.length}`,
      `sha256(trace.jsonl)   = ${empreinte}`,
      `sha256(parcours.csv)  = ${sha(csv)}`,
      `registre d'audit : ${ledger.length} événements, dernier maillon ${ledger.at(-1)!.thisHash}, intégrité ${engine.auditLedger().verify().ok ? "OK" : "ROMPUE"}`,
      `KPI: ${JSON.stringify(engine.kpis())}`,
      "",
    ].join("\n"));
    // reproductibilité : un second parcours complet donne exactement les mêmes octets
    const again = jouer();
    expect(sha(again.pas.map((p) => canonicalJson(p.dec.trace)).join("\n") + "\n")).toBe(empreinte);
    expect(again.engine.auditLedger().snapshot().at(-1)!.thisHash).toBe(ledger.at(-1)!.thisHash);
    if (EMPREINTE_ATTENDUE) expect(empreinte).toBe(EMPREINTE_ATTENDUE);
  });

  it("signaux bruts multimodaux différenciés ; artefacts et signal inconnu rejetés AVEC motif", () => {
    const sig = (D(10).trace.signals as any[]);
    const units = new Set(sig.map((s) => s.unit));
    for (const u of ["bpm", "µS", "ms", "clignements/min", "s", "norm"]) expect(units.has(u)).toBe(true);
    const rej = (D(4).trace.rejected as any[]).map((r) => `${r.key}:${r.reason}`);
    expect(rej).toEqual(["bio:heart_rate_bpm:out-of-physical-range", "bio:skin_temp_c:unknown-signal"]);
    const hr5 = (D(5).trace.signals as any[]).find((s) => s.key === "bio:heart_rate_bpm");
    expect(hr5.artefacts).toBeGreaterThanOrEqual(2); // rejet hors plage + pointe filtrée par Hampel
  });

  it("démarrage : abstention tant que la couverture est insuffisante (aucun état inventé)", () => {
    expect(D(1)).toMatchObject({ abstained: true, abstainReason: "sensor-confidence-below-theta", level: 0 });
    expect(D(3).abstained).toBe(false);
  });

  it("montée 0→1→2→3, un niveau à la fois, durée minimale de 2000 ms", () => {
    const enters = pas.filter((p) => p.i < 27 && p.dec.transition === "enter").map((p) => [p.i, p.dec.level]);
    expect(enters.map((e) => e[1])).toEqual([1, 2, 3]);
    for (let k = 1; k < enters.length; k++) expect(enters[k]![0]! - enters[k - 1]![0]!).toBeGreaterThanOrEqual(2);
  });

  it("la confiance varie par modalité et pondère S(t) (phase UI à 0,7)", () => {
    const ui = (D(22).trace.modalities as any[]).find((m) => m.modality === "ui");
    expect(ui.c).toBeCloseTo(0.7, 3);
    const effUi = (D(22).trace.contributions as any[]).filter((c) => c.feature.startsWith("ui:")).reduce((x, c) => x + (c.stress?.eff ?? 0), 0);
    const effUi18 = (D(18).trace.contributions as any[]).filter((c) => c.feature.startsWith("ui:")).reduce((x, c) => x + (c.stress?.eff ?? 0), 0);
    expect(effUi).toBeLessThan(effUi18);
  });

  it("latence : un dépassement du budget L est tracé (pas 12), P95 glissant exposé", () => {
    expect(D(12).latency).toMatchObject({ ms: 70, tickOverBudget: true, budgetMs: 50 });
    expect(engine.kpis().latency.ticksOverBudget).toBe(1);
  });

  it("minuterie : l'aide (niveau 3) est retirée au bout de 8 s, le niveau 3 est maintenu", () => {
    const on = pas.find((p) => p.dec.applied.some((a) => a.intent === "ui.help.offer"))!;
    const off = pas.find((p) => p.dec.removed.some((r) => r.intent === "ui.help.offer" && r.cause === "max-duration"))!;
    expect(off.dec.ts_ms - on.dec.ts_ms).toBe(8000);
    expect(off.dec.level).toBe(3);
  });

  it("perte de capteur → abstention IMMÉDIATE au même tick, rollback complet tracé", () => {
    expect(D(26)).toMatchObject({ abstained: false, level: 3 });
    expect(D(27)).toMatchObject({ abstained: true, abstainReason: "sensor-confidence-below-theta", level: 0, transition: "abstain", actions: [] });
    expect(D(27).removed.length).toBe(D(26).actions.length);
    expect(D(27).removed.every((r) => r.cause === "abstention")).toBe(true);
    for (const i of [28, 29, 30]) expect(D(i).abstained).toBe(true);
  });

  it("après rebranchement : nouvelle escalade depuis 0 (retour à 0 par défaut), durée minimale respectée", () => {
    const back = pas.filter((p) => p.i >= 31 && p.i <= 40 && p.dec.transition === "enter").map((p) => p.dec.level);
    expect(back[0]).toBe(1);
    expect(back).toEqual([1, 2, 3].slice(0, back.length));
  });

  it("descente 3→2→1→0 : chaque rollback retire exactement les adaptations des niveaux quittés", () => {
    const exits = pas.filter((p) => p.i >= 41 && p.i <= 56 && p.dec.transition === "exit");
    expect(exits.map((p) => p.dec.level)).toEqual([2, 1, 0]);
    for (const p of exits) expect(p.dec.removed.every((r) => r.triggerLevel > p.dec.level && r.cause === "level-exit")).toBe(true);
    expect(D(56).actions).toEqual([]);
  });

  it("oscillation autour du seuil d'entrée en vigueur : S le franchit plusieurs fois, une seule transition", () => {
    const osc = pas.filter((p) => p.phase.startsWith("oscillation autour"));
    const S = osc.map((p) => p.dec.score!);
    const enter0 = osc.map((p) => (p.dec.trace.level as any).enter[0] as number);
    const exit0 = osc.map((p) => (p.dec.trace.level as any).exit[0] as number);
    const crossings = S.slice(1).filter((x, k) => (x >= enter0[k + 1]!) !== (S[k]! >= enter0[k]!)).length;
    expect(crossings).toBeGreaterThanOrEqual(3); // un seuil unique clignoterait…
    const afterEnter = osc.findIndex((p) => p.dec.transition === "enter");
    for (let k = afterEnter; k < osc.length; k++) expect(S[k]!).toBeGreaterThanOrEqual(exit0[k]!); // …la bande d'hystérésis l'absorbe
    expect(osc.filter((p) => p.dec.transition === "enter" || p.dec.transition === "exit").map((p) => `${p.dec.transition}:${p.dec.level}`)).toEqual(["enter:1"]);
  });

  it("rétroaction : efficacité mesurée (erreurs avant/après) puis « cela ne m'aide pas » → rollback sur l'effet et ajustement borné", () => {
    const evals = pas.flatMap((p) => p.dec.evaluations.map((e) => ({ i: p.i, ...e })));
    expect(evals.some((e) => e.source === "measured" && e.verdict === "effective")).toBe(true);
    const harm = pas.find((p) => p.dec.evaluations.some((e) => e.verdict === "harmful" && e.source === "explicit"))!;
    expect(harm.phase).toBe("retour « cela ne m'aide pas »");
    expect(harm.dec.removed.length).toBeGreaterThan(0);
    expect(harm.dec.removed.every((r) => r.cause === "effect-negative")).toBe(true);
    expect(harm.dec.adjustments.some((a) => a.kind === "revert" && a.applied)).toBe(true);
    const off = (harm.dec.trace.feedback as any).offset;
    expect(Math.abs(off)).toBeLessThanOrEqual(DEMO_PROFILE_NON_RATIFIE.feedback.adjust.maxOffset);
  });

  it("registre d'audit intègre ; chaque décision y est chaînée par l'empreinte de sa trace", () => {
    const led = engine.auditLedger();
    expect(led.verify().ok).toBe(true);
    const hashes = led.snapshot().filter((e) => e.payload.traceHash).map((e) => e.payload.traceHash);
    expect(hashes).toEqual(pas.map((p) => p.dec.traceHash));
  });
});
