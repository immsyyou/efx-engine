/**
 * EFX 0.2.0-fidele — Modules 4/5 : table niveau → adaptations et rollback.
 *
 * Le niveau 0-3 (levels.ts, portage de PolicyEngine.determineLevel du 14-10-2025)
 * est LA décision. Les adaptations (et le « mode ») en sont DÉRIVÉES :
 *  - montée vers le niveau L : ajout des adaptations du niveau L (variante choisie
 *    par l'axe dominant au moment de l'entrée) ;
 *  - descente vers L' : retrait EXACT des adaptations dont le niveau déclencheur
 *    est > L' (prototype 14-10-2025, rollbackInactiveAdaptations) ;
 *  - minuterie : chaque adaptation a une durée maximale ; à échéance elle est
 *    retirée (prototype 14-10-2025, setupRollbackTimer, PolicyEngine.ts:81-86,
 *    394-398), ici sur l'horloge de décision (déterministe, sans setTimeout) ;
 *  - rollback fondé sur l'effet mesuré (module 6) ;
 *  - abstention (rev. 10).
 * Chaque retrait est tracé avec sa cause.
 */

import type { AdaptationAction } from "../types.js";
import { applyEnvelope } from "../module-5-adaptation/envelope.js";
import type { AdaptationSpec, AxisVariant, EngineProfile } from "./profile.js";

export type RollbackCause = "level-exit" | "abstention" | "max-duration" | "effect-negative";

export interface ActiveAdaptation {
  id: string;
  intent: string;
  channel: AdaptationSpec["channel"];
  kind: string;
  magnitude: number;
  label: string;
  triggerLevel: 1 | 2 | 3;
  variant: AxisVariant;
  appliedAt: number;
  expiresAt: number | null;
  episodeId: string;
}

export interface RemovedAdaptation {
  id: string;
  intent: string;
  triggerLevel: number;
  cause: RollbackCause;
  at: number;
}

export interface SkippedAdaptation { intent: string; reason: "cooldown" }

export class AdaptationSet {
  private active: ActiveAdaptation[] = [];
  private readonly lastTriggered = new Map<string, number>();
  constructor(private readonly profile: EngineProfile) {}

  /** Ajoute les adaptations du niveau `level`. */
  enter(level: 1 | 2 | 3, variant: AxisVariant, t: number, seq: number, episodeId: string): { applied: ActiveAdaptation[]; skipped: SkippedAdaptation[] } {
    const specs = this.profile.adaptations.table[level].adaptations[variant];
    const applied: ActiveAdaptation[] = [];
    const skipped: SkippedAdaptation[] = [];
    for (const s of specs) {
      const last = this.lastTriggered.get(s.intent);
      if (this.profile.adaptations.cooldownMs > 0 && last !== undefined && t - last < this.profile.adaptations.cooldownMs) {
        skipped.push({ intent: s.intent, reason: "cooldown" });
        continue;
      }
      this.lastTriggered.set(s.intent, t);
      const a: ActiveAdaptation = {
        id: `L${level}:${s.intent}#${seq}`, intent: s.intent, channel: s.channel, kind: s.kind, magnitude: s.magnitude, label: s.label,
        triggerLevel: level, variant, appliedAt: t, expiresAt: s.maxDurationMs > 0 ? t + s.maxDurationMs : null, episodeId,
      };
      this.active.push(a);
      applied.push(a);
    }
    return { applied, skipped };
  }

  /** Retire les adaptations dont le niveau déclencheur est > `level`. */
  rollbackAbove(level: number, cause: RollbackCause, t: number): RemovedAdaptation[] {
    return this.remove((a) => a.triggerLevel > level, cause, t);
  }

  /** Minuteries : retire les adaptations arrivées à échéance (expiresAt ≤ t). */
  expire(t: number): RemovedAdaptation[] {
    return this.remove((a) => a.expiresAt !== null && a.expiresAt <= t, "max-duration", t);
  }

  /** Rollback fondé sur l'effet : retire les adaptations encore actives d'un épisode. */
  rollbackEpisode(episodeId: string, t: number): RemovedAdaptation[] {
    return this.remove((a) => a.episodeId === episodeId, "effect-negative", t);
  }

  private remove(pred: (a: ActiveAdaptation) => boolean, cause: RollbackCause, t: number): RemovedAdaptation[] {
    const out: RemovedAdaptation[] = [];
    this.active = this.active.filter((a) => {
      if (!pred(a)) return true;
      out.push({ id: a.id, intent: a.intent, triggerLevel: a.triggerLevel, cause, at: t });
      return false;
    });
    return out;
  }

  list(): ActiveAdaptation[] { return this.active.map((a) => ({ ...a })); }

  /** Actions bornées (enveloppe 0.1.0 : magnitude [0,1], tri, maxActions). */
  actions(): AdaptationAction[] {
    return applyEnvelope(
      this.active.map((a) => ({ channel: a.channel, kind: a.kind, magnitude: a.magnitude, meta: { intent: a.intent, id: a.id, triggerLevel: a.triggerLevel } })),
      { maxActions: this.profile.adaptations.maxActions },
    );
  }

  clear(): void { this.active = []; this.lastTriggered.clear(); }
}
