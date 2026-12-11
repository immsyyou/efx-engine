/**
 * EFX 0.2.0-fidele — Module 6, boucle de rétroaction mesurable
 * (texte 2025 : p4:20-21 « logs KPIs, evaluates adaptation effectiveness, and tunes
 * parameters via continuous learning, including federated learning » ;
 * rev. 1(f) p4:34-35 « adjusting at least one model parameter and/or thresholds based
 * on personalized feedback » ; rev. 7 p5:2 « closed-loop learning module »).
 *
 * Ce qui est réalisé — et nommé honnêtement :
 *  - l'hôte rapporte des mesures de RÉSULTAT (erreurs, hésitations, réussite ou échec
 *    de tâche, « cela m'a aidé / non ») ;
 *  - chaque montée de niveau ouvre un ÉPISODE d'adaptation ; il est évalué avant/après
 *    sur deux fenêtres de E ms (taux d'événements négatifs par minute) ;
 *  - un avis explicite (« cela m'a aidé / non ») porte sur ce qui est affiché : il est
 *    attribué par le moteur à l'épisode le plus récent dont des adaptations sont encore
 *    actives, et l'évalue (ou le réévalue) au tick suivant, source « explicit » ;
 *  - « AJUSTEMENT PAR RÈGLE BORNÉE » des seuils (port de ControlledAdjuster) : borné,
 *    journalisé, réversible (undo), local à la session (close() oublie tout).
 *    Ce n'est PAS de l'apprentissage automatique.
 *  - apprentissage FÉDÉRÉ : ABSENT (non simulé). Aucune donnée ne quitte le moteur.
 */

export type OutcomeKind = "error" | "hesitation" | "task-success" | "task-failure" | "helped" | "not-helped";
export const OUTCOME_KINDS: readonly OutcomeKind[] = ["error", "hesitation", "task-success", "task-failure", "helped", "not-helped"];

export interface OutcomeReport { ts_ms: number; kind: OutcomeKind }

export type Verdict = "effective" | "ineffective" | "harmful" | "insufficient-data";

export interface Episode {
  id: string;
  level: number;
  openedAt: number;
  status: "open" | "evaluated";
  evaluation: EpisodeEvaluation | null;
}

export interface EpisodeEvaluation {
  episodeId: string;
  level: number;
  at: number;
  source: "explicit" | "measured" | "none";
  before: { negatives: number; positives: number; ratePerMin: number };
  after: { negatives: number; positives: number; ratePerMin: number; helped: number; notHelped: number };
  verdict: Verdict;
}

const NEG: ReadonlySet<OutcomeKind> = new Set(["error", "hesitation", "task-failure"]);

export class OutcomeLog {
  private outcomes: OutcomeReport[] = [];
  private episodes: Episode[] = [];
  private votes: Array<{ episodeId: string; kind: "helped" | "not-helped"; ts_ms: number }> = [];
  private n = 0;
  constructor(private readonly cfg: { evaluationWindowMs: number; minEvents: number; margin: number }, private readonly capacity = 10000) {}

  report(o: OutcomeReport): void {
    if (!o || !OUTCOME_KINDS.includes(o.kind) || !Number.isSafeInteger(o.ts_ms) || o.ts_ms <= 0) {
      throw new Error("EFX-FB-001: outcome must be { ts_ms: positive integer, kind: " + OUTCOME_KINDS.join("|") + " }");
    }
    this.outcomes.push({ ts_ms: o.ts_ms, kind: o.kind });
    if (this.outcomes.length > this.capacity) this.outcomes.shift();
  }

  openEpisode(level: number, t: number): Episode {
    const e: Episode = { id: `ep-${++this.n}`, level, openedAt: t, status: "open", evaluation: null };
    this.episodes.push(e);
    return e;
  }

  /** Avis explicite attribué à un épisode (choisi par le moteur : adaptations affichées). */
  vote(episodeId: string, kind: "helped" | "not-helped", ts_ms: number): void {
    this.votes.push({ episodeId, kind, ts_ms });
  }

  /**
   * Évalue : (1) les épisodes ayant reçu un avis explicite (même déjà évalués par la
   * mesure : réévaluation tracée) ; (2) les épisodes ouverts dont la fenêtre E est écoulée.
   */
  evaluateDue(t: number): EpisodeEvaluation[] {
    const E = this.cfg.evaluationWindowMs;
    const out: EpisodeEvaluation[] = [];
    const due = this.votes.filter((v) => v.ts_ms <= t);
    this.votes = this.votes.filter((v) => v.ts_ms > t);
    for (const e of this.episodes) {
      const mine = due.filter((v) => v.episodeId === e.id);
      const before = this.outcomes.filter((o) => o.ts_ms >= e.openedAt - E && o.ts_ms < e.openedAt);
      const after = this.outcomes.filter((o) => o.ts_ms >= e.openedAt && o.ts_ms <= Math.min(t, e.openedAt + E));
      if (mine.length > 0) {
        const helped = mine.filter((v) => v.kind === "helped").length;
        const notHelped = mine.length - helped;
        if (helped !== notHelped) {
          const ev = this.judge(e, t, before, after, { helped, notHelped });
          e.status = "evaluated";
          e.evaluation = ev;
          out.push(ev);
          continue;
        }
      }
      if (e.status !== "open" || t < e.openedAt + E) continue;
      const ev = this.judge(e, t, before, after, null);
      e.status = "evaluated";
      e.evaluation = ev;
      out.push(ev);
    }
    return out;
  }

  private judge(e: Episode, t: number, before: OutcomeReport[], after: OutcomeReport[], votes: { helped: number; notHelped: number } | null): EpisodeEvaluation {
    const E = this.cfg.evaluationWindowMs;
    const negB = before.filter((o) => NEG.has(o.kind)).length;
    const negA = after.filter((o) => NEG.has(o.kind)).length;
    const posB = before.filter((o) => o.kind === "task-success").length;
    const posA = after.filter((o) => o.kind === "task-success").length;
    const helped = votes ? votes.helped : 0;
    const notHelped = votes ? votes.notHelped : 0;
    const afterSpan = Math.max(1, Math.min(t, e.openedAt + E) - e.openedAt);
    const rB = negB / (E / 60000);
    const rA = negA / (afterSpan / 60000);
    let verdict: Verdict;
    let source: EpisodeEvaluation["source"];
    if (votes) {
      source = "explicit";
      verdict = notHelped > helped ? "harmful" : "effective";
    } else if (negB + negA < this.cfg.minEvents) {
      source = "none";
      verdict = "insufficient-data";
    } else {
      source = "measured";
      const m = this.cfg.margin;
      if (rA <= rB * (1 - m) && rA < rB) verdict = "effective";
      else if (rA >= rB * (1 + m) && rA > rB) verdict = "harmful";
      else verdict = "ineffective";
    }
    return {
      episodeId: e.id, level: e.level, at: t, source,
      before: { negatives: negB, positives: posB, ratePerMin: rB },
      after: { negatives: negA, positives: posA, ratePerMin: rA, helped, notHelped },
      verdict,
    };
  }

  /**
   * Tous les épisodes. Un épisode reste ouvert même si ses adaptations ont été
   * retirées entre-temps : la fenêtre « après » est mesurée jusqu'au bout.
   */
  list(): Episode[] { return this.episodes.map((e) => ({ ...e })); }
  outcomesCount(): Record<OutcomeKind, number> {
    const r = Object.fromEntries(OUTCOME_KINDS.map((k) => [k, 0])) as Record<OutcomeKind, number>;
    for (const o of this.outcomes) r[o.kind]++;
    return r;
  }

  clear(): void { this.outcomes = []; this.episodes = []; this.votes = []; }
}
