/*
 * ÉCARTS DE PORTAGE (délibérés, testés) :
 *  - ajout de `setThresholds(enter, exit)` : permet à l'ajustement par règle bornée
 *    (module 6, learning.ts) d'appliquer des seuils décalés SANS réinitialiser l'état
 *    (niveau tenu, instant de la dernière transition). Les invariants de
 *    validateLevelConfig sont revérifiés ; en cas d'échec, rien n'est modifié.
 *    Le test différentiel contre l'original vendoré n'utilise pas cette méthode.
 */
/**
 * Mechanism M-LEVEL — discrete adaptation INTENSITY levels 0–3 with hysteresis
 * (double thresholds), minimum duration and automatic rollback.
 *
 * Origin: EFX technical description of 11/08/2025 — item 1(d) "thresholds with
 * hysteresis", Detailed Description §4 "hysteresis (double thresholds) …
 * timing constraints", item 11 "S(t) is mapped to actions via discrete levels
 * (0–3) with automatic rollback". Matrix T-20, T-22, T-23, T-32.
 *
 * Historical implementation REUSED (faithful deterministic port):
 *   EFX prototype policy engine (2025-10-14) — `determineLevel()`:
 *     - minimum duration in the current level before any transition;
 *     - UP one level at a time when S ≥ enter[next];
 *     - DOWN one level at a time when S < exit[current];
 *     - adaptations triggered above the new level are rolled back.
 *   Differences with the original, all deliberate and tested:
 *     - time is the decision timestamp (ts_ms), never Date.now() (determinism);
 *     - no timers, no console, no random ids;
 *     - thresholds and minimum duration have NO default (owner decision D-B2).
 *   Equivalence with the vendored original is checked by a differential test.
 *
 * Levels 0–3 are ADAPTATION INTENSITY levels. They are NOT the cognitive
 * classes C0–C3 (see classes.ts): no mapping between the two is made here.
 */

export type AdaptationLevel = 0 | 1 | 2 | 3;

export type LevelConfig = {
  /** enter[i] = S(t) needed to go UP into level i+1 (levels 1, 2, 3). */
  enter: readonly [number, number, number];
  /** exit[i] = S(t) under which level i+1 goes DOWN by one (levels 1, 2, 3). */
  exit: readonly [number, number, number];
  /** Minimum time in a level before any transition (ms). */
  minDurationMs: number;
  /**
   * Behaviour while abstaining (confidence < θ). No adaptation is applied
   * (item 10) in both cases; the difference is the state kept for later:
   *  - "reset-state": the held level drops to 0 (re-escalation must start over);
   *  - "hold-state":  the held level is frozen and resumes after abstention.
   * No default: owner decision D-B3.
   */
  onAbstain: "reset-state" | "hold-state";
};

export type LevelTransition = "enter" | "exit" | "hold" | "abstain" | "revert" | "user-off";

export type LevelRollback = {
  from: AdaptationLevel;
  to: AdaptationLevel;
  /** Levels whose adaptations are withdrawn (H2: triggerLevel > newLevel). */
  rolledBack: AdaptationLevel[];
  cause: "exit" | "abstain" | "revert" | "user-off";
};

export type LevelStep = {
  /** Level actually applied on this tick (0 while abstaining). */
  level: AdaptationLevel;
  /** Level held by the state machine. */
  heldLevel: AdaptationLevel;
  transition: LevelTransition;
  rollback?: LevelRollback;
};

const in01 = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= 1;

export function validateLevelConfig(cfg: LevelConfig): LevelConfig {
  const bad = (m: string) => { throw new Error(`MECH-LEVEL-001: ${m} (no default: owner decision D-B2)`); };
  if (!cfg || !Array.isArray(cfg.enter) || !Array.isArray(cfg.exit) || cfg.enter.length !== 3 || cfg.exit.length !== 3) bad("enter and exit must be explicit triples");
  if (![...cfg.enter, ...cfg.exit].every(in01)) bad("thresholds must be in [0, 1]");
  if (!(cfg.enter[0] < cfg.enter[1] && cfg.enter[1] < cfg.enter[2])) bad("enter thresholds must strictly increase");
  if (!(cfg.exit[0] < cfg.exit[1] && cfg.exit[1] < cfg.exit[2])) bad("exit thresholds must strictly increase");
  for (let i = 0; i < 3; i++) if (!(cfg.exit[i]! < cfg.enter[i]!)) bad("each exit threshold must be strictly below its enter threshold (double threshold)");
  if (!Number.isSafeInteger(cfg.minDurationMs) || cfg.minDurationMs < 0) bad("minDurationMs must be a non-negative integer");
  if (cfg.onAbstain !== "reset-state" && cfg.onAbstain !== "hold-state") bad("onAbstain must be 'reset-state' or 'hold-state'");
  return { enter: [...cfg.enter] as unknown as LevelConfig["enter"], exit: [...cfg.exit] as unknown as LevelConfig["exit"], minDurationMs: cfg.minDurationMs, onAbstain: cfg.onAbstain };
}

const range = (from: AdaptationLevel, to: AdaptationLevel): AdaptationLevel[] => {
  const out: AdaptationLevel[] = [];
  for (let l = from; l > to; l--) out.push(l as AdaptationLevel);
  return out;
};

export class AdaptationLevelPolicy {
  private cfg: LevelConfig; // portage : « readonly » retiré pour setThresholds()
  private held: AdaptationLevel = 0;
  private applied: AdaptationLevel = 0;
  private lastTransitionAt: number;

  /** `startedAt`: session start (H2 initialised lastTransitionAt with Date.now() at construction). */
  constructor(cfg: LevelConfig, startedAt: number) {
    this.cfg = validateLevelConfig(cfg);
    if (!Number.isFinite(startedAt)) throw new Error("MECH-LEVEL-002: startedAt must be a finite timestamp");
    this.lastTransitionAt = startedAt;
  }

  /** Port of H2 `determineLevel(score, timestamp)`. */
  private determine(S: number, ts: number): AdaptationLevel {
    const { enter, exit, minDurationMs } = this.cfg;
    const cur = this.held;
    if (ts - this.lastTransitionAt < minDurationMs) return cur;
    if (cur === 0 && S >= enter[0]) return 1;
    if (cur <= 1 && S >= enter[1]) return 2;
    if (cur <= 2 && S >= enter[2]) return 3;
    if (cur >= 3 && S < exit[2]) return 2;
    if (cur >= 2 && S < exit[1]) return 1;
    if (cur >= 1 && S < exit[0]) return 0;
    return cur;
  }

  private emit(level: AdaptationLevel, transition: LevelTransition, cause?: LevelRollback["cause"]): LevelStep {
    const prev = this.applied;
    this.applied = level;
    const step: LevelStep = { level, heldLevel: this.held, transition };
    if (level < prev) step.rollback = { from: prev, to: level, rolledBack: range(prev, level), cause: cause ?? "exit" };
    return step;
  }

  /** One tick. `abstain` comes from the θ gate (item 10). */
  step(S: number, ts: number, abstain: boolean): LevelStep {
    if (!in01(S) || !Number.isFinite(ts)) throw new Error("MECH-LEVEL-003: S(t) must be in [0, 1] and ts finite");
    if (abstain) {
      if (this.cfg.onAbstain === "reset-state" && this.held !== 0) {
        this.held = 0;
        this.lastTransitionAt = ts;
      }
      return this.emit(0, "abstain", "abstain");
    }
    const next = this.determine(S, ts);
    if (next !== this.held) {
      const up = next > this.held;
      this.held = next;
      this.lastTransitionAt = ts;
      return this.emit(next, up ? "enter" : "exit", "exit");
    }
    return this.emit(this.held, "hold", "exit");
  }

  /**
   * Immediate return to level 0 at the person's request (vision VF-5 / X-6; not
   * in the 2025 application). The minimum duration then applies before any
   * new escalation.
   */
  revert(ts: number): LevelStep {
    this.held = 0;
    this.lastTransitionAt = ts;
    return this.emit(0, "revert", "revert");
  }

  /**
   * The person disabled automatic adaptations — level 0 and state
   * reset at each tick, whatever S(t) or the confidence (no re-escalation).
   */
  userOff(ts: number): LevelStep {
    this.held = 0;
    this.lastTransitionAt = ts;
    return this.emit(0, "user-off", "user-off");
  }

  /**
   * [Ajout du portage — moteur fidèle 0.2.0] Remplace les doubles seuils en gardant
   * l'état. Lève MECH-LEVEL-001 si les invariants ne tiennent pas (rien n'est modifié).
   */
  setThresholds(enter: LevelConfig["enter"], exit: LevelConfig["exit"]): void {
    const next = validateLevelConfig({ ...this.cfg, enter, exit });
    this.cfg = next;
  }

  get level(): AdaptationLevel { return this.applied; }
  get config(): LevelConfig { return { ...this.cfg }; }
}
