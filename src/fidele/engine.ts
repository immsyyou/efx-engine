/**
 * EFX 0.2.0-fidele — orchestrateur des six modules de la figure 1 (p3:1-34), avec
 * UN SEUL chemin de décision :
 *
 *   échantillons horodatés ── push() ──► Module 1 acquisition (registre, rejets motivés)
 *   decide(t) :
 *     Module 2  normalisation, Hampel, fenêtre W ms, alignement sur t, EMA
 *     Module 3  confiance par signal / modalité, C_s(t) non lissée,
 *               axes par fusion pondérée par la confiance, S(t) par règles (+ modèle optionnel)
 *     Abstention θ (rev. 10) sur C_s AU MÊME TICK, + « aucune modalité utile »
 *     Minuteries par adaptation, évaluation d'efficacité (module 6) → rollback sur effet,
 *               ajustement par règle bornée des seuils
 *     Module 4  niveau 0-3 (double seuil, durée minimale, un niveau à la fois) = LA décision
 *     Module 5  adaptations et mode DÉRIVÉS du niveau ; rollback exact ; enveloppe ;
 *               latence mesurée, P50/P95 glissants, budget L
 *     Journal   trace complète + empreinte SHA-256 chaînée dans le registre d'audit
 *
 * Déterministe à horloge simulée : aucune lecture d'horloge dans la décision (t est
 * fourni) ; seule la LATENCE lit `latencyClock` (injectable).
 */

import type { AdaptationAction, Clock, CspCore, SignalInput } from "../types.js";
import { RealClock } from "../core/time.js";
import { AuditLedger } from "../core/audit.js";
import { canonicalJson, hashHex } from "../core/crypto.js";
import { checkConfidence } from "../mechanisms/abstention.js";
import { AdaptationLevelPolicy, type AdaptationLevel, type LevelConfig } from "../mechanisms/levels.js";
import { ControlledAdjuster, type AdjustmentRecord } from "../mechanisms/learning.js";
import { LatencyMonitor } from "../mechanisms/latency.js";
import { acquireSamples, SignalRegistry, type AcquisitionReport, type Rejection } from "./acquisition.js";
import { Preprocessor2 } from "./preprocessing.js";
import { evaluateFidele, resolveFeatures, sensorConfidence, type StateModel } from "./cognitive.js";
import { AdaptationSet, type ActiveAdaptation, type RemovedAdaptation } from "./adaptations.js";
import { OutcomeLog, type EpisodeEvaluation, type OutcomeReport, type Verdict, OUTCOME_KINDS } from "./feedback.js";
import { validateProfile, type AxisVariant, type EngineProfile } from "./profile.js";

export const ENGINE_VERSION = "0.2.0-fidele";

export type AbstainReason = "no-useful-modality" | "axis-unavailable" | "sensor-confidence-below-theta" | "confidence-invalid";
export type Transition = "enter" | "exit" | "hold" | "abstain" | "freeze";

export interface EfxEngineOptions {
  /** Profil de paramètres : OBLIGATOIRE (aucune valeur implicite). */
  profile: EngineProfile;
  /** Horloge de session (début de session, amorce du registre). */
  clock?: Clock;
  /** Horloge haute résolution pour la LATENCE uniquement (défaut performance.now). */
  latencyClock?: () => number;
  /** Modèle d'état optionnel (désactivé par défaut). */
  model?: StateModel;
  /** Poids maximal du modèle dans la combinaison, (0, 1]. Requis si `model`. */
  modelWeight?: number;
  /** Autorise un modèle `kind: "placeholder"` (tests uniquement). */
  allowPlaceholderModel?: boolean;
  ledger?: AuditLedger;
}

export interface LatencyInfo { ms: number; p50: number; p95: number; n: number; budgetMs: number; tickOverBudget: boolean; p95OverBudget: boolean }

export interface FideleDecision {
  version: typeof ENGINE_VERSION;
  seq: number;
  ts_ms: number;
  /** null si un axe n'a pu être estimé (aucune contribution fiable). */
  csp: CspCore | null;
  /** S(t), null si non calculable. */
  score: number | null;
  /** Confiance capteur C_s(t) au tick courant (non lissée). */
  confidence: number;
  level: AdaptationLevel;
  heldLevel: AdaptationLevel;
  transition: Transition;
  abstained: boolean;
  abstainReason: AbstainReason | null;
  /** Mode DÉRIVÉ du niveau (table niveau → adaptations). */
  mode: string;
  policyId: string;
  /** Adaptations actives (bornées par l'enveloppe), meta.intent = intention hôte. */
  actions: AdaptationAction[];
  applied: ActiveAdaptation[];
  removed: RemovedAdaptation[];
  /** true si au moins une adaptation a été retirée à ce tick. */
  rollback: boolean;
  /** Toujours true : une seule voie de décision, évaluée à chaque tick. */
  reevaluated: true;
  latencyMs: number;
  latency: LatencyInfo;
  evaluations: EpisodeEvaluation[];
  adjustments: Array<AdjustmentRecord & { cause: string }>;
  trace: Record<string, unknown>;
  traceHash: string;
}

export interface KpiSnapshot {
  ticks: number;
  decisionsWithAdaptation: number;
  abstentions: Record<string, number>;
  transitions: { enter: number; exit: number };
  rollbacks: Record<string, number>;
  latency: { n: number; p50: number; p95: number; max: number; budgetMs: number; withinBudget: boolean; ticksOverBudget: number };
  episodes: Record<Verdict | "open", number>;
  outcomes: Record<string, number>;
  thresholdOffset: number;
  rejectedSamples: Record<string, number>;
}

const r6 = (x: number | null | undefined): number | null => (x === null || x === undefined || !Number.isFinite(x) ? null : Math.round(x * 1e6) / 1e6);
const defaultLatencyClock = (): number => (typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : Date.now());

export class EfxEngine {
  readonly profile: EngineProfile;
  private readonly registry: SignalRegistry;
  private readonly pre: Preprocessor2;
  private readonly levels: AdaptationLevelPolicy;
  private readonly baseLevels: LevelConfig;
  private readonly adapt: AdaptationSet;
  private readonly outcomes: OutcomeLog;
  private readonly adjuster: ControlledAdjuster | null;
  private readonly latency: LatencyMonitor;
  private readonly latClock: () => number;
  private readonly ledger: AuditLedger;
  private readonly model: StateModel | undefined;
  private readonly modelWeight: number;
  private readonly variants = new Map<number, AxisVariant>();
  private readonly traceLog: Array<Record<string, unknown>> = [];
  private pendingRejected: Rejection[] = [];
  private seq = 0;
  private lastT: number;
  private closed = false;
  private readonly k = {
    ticks: 0, withAdaptation: 0, abst: {} as Record<string, number>, enter: 0, exit: 0, rb: {} as Record<string, number>, overBudget: 0, rejected: {} as Record<string, number>,
  };

  constructor(opts: EfxEngineOptions) {
    if (!opts || !opts.profile) throw new Error("EFX-PROFILE-001: profile is required (no implicit default; see DEMO_PROFILE_NON_RATIFIE)");
    this.profile = validateProfile(opts.profile);
    const clock = opts.clock ?? new RealClock();
    const startedAt = clock.now();
    this.lastT = startedAt;
    this.registry = new SignalRegistry(this.profile.acquisition.registry);
    this.pre = new Preprocessor2(this.profile, this.registry);
    this.baseLevels = {
      enter: this.profile.levels.enter, exit: this.profile.levels.exit, minDurationMs: this.profile.levels.minDurationMs,
      // « freeze » : l'état est gelé par l'orchestrateur (aucun appel à step pendant l'abstention)
      onAbstain: this.profile.abstention.onAbstain === "freeze" ? "hold-state" : this.profile.abstention.onAbstain,
    };
    this.levels = new AdaptationLevelPolicy(this.baseLevels, startedAt);
    this.adapt = new AdaptationSet(this.profile);
    this.outcomes = new OutcomeLog(this.profile.feedback);
    const adj = this.profile.feedback.adjust;
    this.adjuster = adj.enabled ? new ControlledAdjuster({ maxOffset: adj.maxOffset, rule: (fb) => (fb.kind === "revert" ? adj.step : -adj.step) }) : null;
    this.latency = new LatencyMonitor(this.profile.latency.window);
    this.latClock = opts.latencyClock ?? defaultLatencyClock;
    if (opts.model) {
      if (opts.model.kind === "placeholder" && !opts.allowPlaceholderModel) {
        throw new Error("EFX-MODEL-001: placeholder (untrained) model refused outside tests (allowPlaceholderModel)");
      }
      if (!(typeof opts.modelWeight === "number" && opts.modelWeight > 0 && opts.modelWeight <= 1)) {
        throw new Error("EFX-MODEL-002: modelWeight in (0, 1] is required with a model");
      }
    }
    this.model = opts.model;
    this.modelWeight = opts.model ? opts.modelWeight! : 0;
    this.ledger = opts.ledger ?? new AuditLedger();
    this.ledger.append(Math.max(1, Math.floor(startedAt)), { kind: "BOOTSTRAP", seq: 0, mode: "normal", policyId: `engine-${ENGINE_VERSION}`, score: 0, confidence: 0, cause: `profile:${this.profile.id}` });
  }

  /** Module 1 : reçoit un lot d'échantillons horodatés. Rien n'est décidé ici. */
  push(input: SignalInput): AcquisitionReport {
    this.assertOpen();
    const rep = acquireSamples(input, this.registry);
    this.pre.ingest(rep.accepted, rep.rejected);
    this.pendingRejected.push(...rep.rejected);
    for (const r of rep.rejected) this.k.rejected[r.reason] = (this.k.rejected[r.reason] ?? 0) + 1;
    return rep;
  }

  /** Compatibilité 0.1.0 : push(input) puis decide(input.ts_ms). */
  process(input: SignalInput): FideleDecision {
    const t0 = this.latClock();
    this.push(input);
    return this.decideAt(input.ts_ms, t0);
  }

  /** Décision à l'instant t (ms, entier, non décroissant). */
  decide(t: number): FideleDecision {
    return this.decideAt(t, this.latClock());
  }

  private decideAt(t: number, lat0: number): FideleDecision {
    this.assertOpen();
    if (!Number.isSafeInteger(t) || t <= 0) throw new Error("EFX-TIME-001: decision time must be a positive integer (ms)");
    if (t < this.lastT) throw new Error("EFX-TIME-002: decision time must be non-decreasing within a session");
    this.lastT = t;
    const seq = ++this.seq;
    const rejected = this.pendingRejected;
    this.pendingRejected = [];
    const P = this.profile;

    // ---- Module 2 + confiance par signal
    const states = this.pre.alignAt(t);
    const expected = new Set(P.confidence.expectedSignals ?? this.pre.seenKeys());
    // ---- Module 3
    const features = resolveFeatures(states, expected);
    const sc = sensorConfidence(features);
    const cog = evaluateFidele(t, features, this.model, this.modelWeight);

    // ---- Abstention θ : AVANT toute décision, au même tick, sur C_s non lissée
    let reason: AbstainReason | null = null;
    if (sc.effectiveWeight <= 0 || sc.usefulModalities < P.confidence.minUsefulModalities) reason = "no-useful-modality";
    else if (cog.S === null) reason = "axis-unavailable";
    else {
      const a = checkConfidence(sc.Cs, { theta: P.abstention.theta });
      if (a.abstain) reason = a.reason === "confidence-below-theta" ? "sensor-confidence-below-theta" : "confidence-invalid";
    }
    const abstained = reason !== null;

    const removed: RemovedAdaptation[] = [];
    // ---- Rollback (c) : minuteries par adaptation
    removed.push(...this.adapt.expire(t));
    // ---- Module 6 : efficacité des épisodes → rollback (d) et ajustement borné
    const evaluations = this.outcomes.evaluateDue(t);
    const adjustments: Array<AdjustmentRecord & { cause: string }> = [];
    for (const ev of evaluations) {
      if (ev.verdict === "harmful") {
        if (P.feedback.rollbackOnHarm) removed.push(...this.adapt.rollbackEpisode(ev.episodeId, t));
        const a = this.adjust("revert", t, `${ev.episodeId}:harmful`);
        if (a) adjustments.push(a);
      } else if (ev.verdict === "effective") {
        const a = this.adjust("accept", t, `${ev.episodeId}:effective`);
        if (a) adjustments.push(a);
      }
    }

    // ---- Module 4 : niveau 0-3 = LA décision
    const prev = this.levels.level;
    let level: AdaptationLevel;
    let held: AdaptationLevel;
    let transition: Transition;
    if (abstained && P.abstention.onAbstain === "freeze") {
      level = prev; held = prev; transition = "freeze"; // gel : rien ne change, minuteries comprises
    } else {
      const s = this.levels.step(abstained ? 0 : cog.S!, t, abstained);
      level = s.level; held = s.heldLevel;
      transition = s.transition === "abstain" ? "abstain" : s.transition === "enter" ? "enter" : s.transition === "exit" ? "exit" : "hold";
    }
    // ---- Module 5 : adaptations dérivées du niveau ; rollback (a)/(b) exact
    if (level < prev) removed.push(...this.adapt.rollbackAbove(level, abstained ? "abstention" : "level-exit", t));
    const applied: ActiveAdaptation[] = [];
    const skipped: Array<{ intent: string; reason: string }> = [];
    if (level > prev) {
      const variant: AxisVariant = cog.csp!.axes.stress >= cog.csp!.axes.fatigue ? "stress" : "fatigue";
      for (let L = prev + 1; L <= level; L++) {
        const ep = this.outcomes.openEpisode(L, t);
        this.variants.set(L, variant);
        const r = this.adapt.enter(L as 1 | 2 | 3, variant, t, seq, ep.id);
        applied.push(...r.applied);
        skipped.push(...r.skipped);
      }
    }
    const actions = this.adapt.actions();
    const variant = level > 0 ? this.variants.get(level) ?? "stress" : null;
    const mode = level === 0 || variant === null ? "normal" : P.adaptations.table[level as 1 | 2 | 3].mode[variant];
    const policyId = level === 0 ? "level-0" : `level-${level}:${variant}`;

    // ---- Latence (modules 1 à 5 ; hors construction de la trace)
    const ms = Math.max(0, this.latClock() - lat0);
    this.latency.record(ms);
    const rep = this.latency.report(P.latency.budgetMs);
    const latency: LatencyInfo = { ms, p50: rep.p50, p95: rep.p95, n: rep.n, budgetMs: P.latency.budgetMs, tickOverBudget: ms > P.latency.budgetMs, p95OverBudget: !rep.withinBudget };

    // ---- KPI
    this.k.ticks++;
    if (actions.length > 0) this.k.withAdaptation++;
    if (reason) this.k.abst[reason] = (this.k.abst[reason] ?? 0) + 1;
    if (transition === "enter") this.k.enter++;
    if (transition === "exit") this.k.exit++;
    for (const r of removed) this.k.rb[r.cause] = (this.k.rb[r.cause] ?? 0) + 1;
    if (latency.tickOverBudget) this.k.overBudget++;

    // ---- Trace complète, déterministe à horloge simulée
    const cfgNow = this.levels.config;
    const trace: Record<string, unknown> = {
      v: "efx-trace/1",
      engine: ENGINE_VERSION,
      profile: { id: P.id, ratified: P.ratified },
      seq, t,
      rejected: rejected.map((r) => ({ key: r.key, ts: r.ts_ms, reason: r.reason, value: r.value, detail: r.detail })),
      signals: states.map((s) => ({
        key: s.key, unit: s.unit, raw: r6(s.lastRaw), n: s.nWindow, held: s.held, ageMs: s.ageMs, baseline: r6(s.baseline),
        normalized: r6(s.aggregated), smoothed: r6(s.smoothed), artefacts: s.artefacts,
        hz: { measured: r6(s.measuredHz), expected: s.expectedHz, ok: s.rateOk },
        c: { declared: r6(s.confidence.declared), freshness: r6(s.confidence.freshness), coverage: r6(s.confidence.coverage), quality: r6(s.confidence.quality), signal: r6(s.confidence.signal) },
      })),
      features: features.map((f) => ({ feature: f.feature, source: f.sourceKey, superseded: f.superseded, value: r6(f.value), c: r6(f.confidence), g: r6(f.fusionWeight), expected: f.expected })),
      modalities: sc.modalities.map((m) => ({ modality: m.modality, c: r6(m.confidence), effectiveWeight: r6(m.effectiveWeight), useful: m.useful })),
      Cs: r6(sc.Cs),
      theta: P.abstention.theta,
      contributions: cog.contributions.map((c) => ({
        feature: c.feature, source: c.sourceKey, value: r6(c.value), c: r6(c.confidence),
        stress: c.stress ? { w: c.stress.weight, eff: r6(c.stress.effectiveWeight), scoreXweightXconf: r6(c.stress.contribution) } : null,
        fatigue: c.fatigue ? { w: c.fatigue.weight, eff: r6(c.fatigue.effectiveWeight), scoreXweightXconf: r6(c.fatigue.contribution) } : null,
        shareOfRawS: r6(c.shareOfRawS),
      })),
      axes: cog.csp ? { stress: r6(cog.csp.axes.stress), focus: r6(cog.csp.axes.focus), fatigue: r6(cog.csp.axes.fatigue) } : null,
      axisUnavailable: cog.axisUnavailable,
      S: { rules: r6(cog.Srules), raw: r6(cog.rawS), model: cog.model ? { id: cog.model.id, kind: cog.model.kind, label: cog.model.label, score: r6(cog.model.score), c: r6(cog.model.confidence), lambda: r6(cog.model.lambda) } : null, value: r6(cog.S) },
      abstention: { abstained, reason, onAbstain: P.abstention.onAbstain },
      level: { from: prev, to: level, held, transition, enter: [...cfgNow.enter], exit: [...cfgNow.exit], minDurationMs: cfgNow.minDurationMs },
      mode, policyId,
      adaptations: {
        applied: applied.map((a) => ({ id: a.id, intent: a.intent, level: a.triggerLevel, variant: a.variant, expiresAt: a.expiresAt, episode: a.episodeId })),
        skipped,
        removed: removed.map((r) => ({ id: r.id, intent: r.intent, level: r.triggerLevel, cause: r.cause })),
        active: this.adapt.list().map((a) => a.intent),
      },
      feedback: {
        evaluations: evaluations.map((e) => ({ episode: e.episodeId, level: e.level, source: e.source, verdict: e.verdict, before: { neg: e.before.negatives, rate: r6(e.before.ratePerMin) }, after: { neg: e.after.negatives, rate: r6(e.after.ratePerMin), helped: e.after.helped, notHelped: e.after.notHelped } })),
        adjustments: adjustments.map((a) => ({ cause: a.cause, kind: a.kind, before: a.before, after: a.after, applied: a.applied, reason: a.reason ?? null })),
        offset: this.adjuster ? this.adjuster.currentOffset : 0,
      },
      latency: { ms: r6(ms), p50: r6(rep.p50), p95: r6(rep.p95), n: rep.n, budgetMs: P.latency.budgetMs, tickOverBudget: latency.tickOverBudget, p95OverBudget: latency.p95OverBudget },
    };
    const traceHash = hashHex(canonicalJson(trace));
    this.traceLog.push(trace);
    if (this.traceLog.length > P.traceCapacity) this.traceLog.shift();
    const causes = [...new Set(removed.map((r) => r.cause))].sort();
    this.ledger.append(t, {
      kind: abstained ? "ABSTENTION" : removed.length > 0 ? "ROLLBACK" : "DECISION",
      seq, mode, policyId, score: cog.S === null ? null : r6(cog.S), confidence: r6(sc.Cs) ?? 0, traceHash, level,
      ...(reason || causes.length ? { cause: [reason, ...causes].filter(Boolean).join(",") } : {}),
    });
    for (const a of adjustments) {
      this.ledger.append(t, { kind: "ADJUSTMENT", seq, mode, policyId, score: null, confidence: 0, level, cause: `${a.cause}:${a.before}->${a.after}${a.applied ? "" : `:refused(${a.reason ?? "no-change"})`}` });
    }

    return {
      version: ENGINE_VERSION, seq, ts_ms: t, csp: cog.csp, score: cog.S, confidence: sc.Cs, level, heldLevel: held, transition, abstained, abstainReason: reason,
      mode, policyId, actions, applied, removed, rollback: removed.length > 0, reevaluated: true, latencyMs: ms, latency, evaluations, adjustments, trace, traceHash,
    };
  }

  private adjust(kind: "revert" | "accept", t: number, cause: string): (AdjustmentRecord & { cause: string }) | null {
    if (!this.adjuster) return null;
    const rec = this.adjuster.feedback({ kind, ts: t }, this.baseLevels);
    if (rec.applied) {
      const cfg = this.adjuster.adjusted(this.baseLevels);
      this.levels.setThresholds(cfg.enter, cfg.exit);
    }
    return { ...rec, cause };
  }

  /** Module 6 : mesure de résultat rapportée par l'hôte (locale à la session). */
  reportOutcome(o: OutcomeReport): { episodeId: string | null } {
    this.assertOpen();
    this.outcomes.report(o);
    let episodeId: string | null = null;
    if (o.kind === "helped" || o.kind === "not-helped") {
      // l'avis porte sur ce qui est affiché : épisode le plus récent encore actif
      const active = this.adapt.list().sort((a, b) => b.appliedAt - a.appliedAt || (a.id < b.id ? 1 : -1));
      if (active.length > 0) {
        episodeId = active[0]!.episodeId;
        this.outcomes.vote(episodeId, o.kind, o.ts_ms);
      }
    }
    this.ledger.append(o.ts_ms, { kind: "OUTCOME", seq: this.seq, mode: "-", policyId: "-", score: null, confidence: 0, cause: `${o.kind}${episodeId ? `@${episodeId}` : ""}` });
    return { episodeId };
  }

  /** Réversibilité : annule le dernier ajustement appliqué. */
  undoLastAdjustment(t: number): AdjustmentRecord | null {
    this.assertOpen();
    if (!this.adjuster) return null;
    const before = this.adjuster.currentOffset;
    this.adjuster.undo();
    const cfg = this.adjuster.adjusted(this.baseLevels);
    this.levels.setThresholds(cfg.enter, cfg.exit);
    const h = this.adjuster.history();
    const last = h.length ? h[h.length - 1]! : null;
    this.ledger.append(Math.max(t, 1), { kind: "ADJUSTMENT", seq: this.seq, mode: "-", policyId: "-", score: null, confidence: 0, cause: `undo:${before}->${this.adjuster.currentOffset}` });
    return last;
  }

  /** Seuils actuellement appliqués (après ajustement borné). */
  thresholds(): { enter: number[]; exit: number[]; offset: number } {
    const c = this.levels.config;
    return { enter: [...c.enter], exit: [...c.exit], offset: this.adjuster ? this.adjuster.currentOffset : 0 };
  }

  adjustmentHistory(): AdjustmentRecord[] { return this.adjuster ? this.adjuster.history() : []; }

  kpis(): KpiSnapshot {
    const rep = this.latency.report(this.profile.latency.budgetMs);
    const episodes = { open: 0, effective: 0, ineffective: 0, harmful: 0, "insufficient-data": 0 } as Record<Verdict | "open", number>;
    for (const e of this.outcomes.list()) episodes[e.evaluation ? e.evaluation.verdict : "open"]++;
    return {
      ticks: this.k.ticks, decisionsWithAdaptation: this.k.withAdaptation, abstentions: { ...this.k.abst }, transitions: { enter: this.k.enter, exit: this.k.exit },
      rollbacks: { ...this.k.rb },
      latency: { n: rep.n, p50: rep.p50, p95: rep.p95, max: rep.max, budgetMs: this.profile.latency.budgetMs, withinBudget: rep.withinBudget ?? false, ticksOverBudget: this.k.overBudget },
      episodes, outcomes: this.outcomes.outcomesCount(), thresholdOffset: this.adjuster ? this.adjuster.currentOffset : 0, rejectedSamples: { ...this.k.rejected },
    };
  }

  traces(): Array<Record<string, unknown>> { return this.traceLog.slice(); }
  auditLedger(): AuditLedger { return this.ledger; }
  currentSeq(): number { return this.seq; }
  get outcomeKinds(): readonly string[] { return OUTCOME_KINDS; }

  /** Fin de session : l'ajustement et les mesures de résultat sont oubliés (aucun profil conservé). */
  close(): void {
    this.adjuster?.close();
    this.outcomes.clear();
    this.adapt.clear();
    this.closed = true;
  }

  private assertOpen(): void { if (this.closed) throw new Error("EFX-SESSION-001: engine session closed"); }
}
