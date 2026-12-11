/**
 * EFX 0.2.0-fidele — profil de paramètres (UNIQUE point de réglage).
 *
 * Le texte local du 11-08-2025 (EFX_US_Provisional_Final_EN.pdf) ne chiffre
 * AUCUN des paramètres F, W, θ, L, ni les seuils, la durée minimale ou les
 * plages des signaux. Toutes les valeurs de `DEMO_PROFILE_NON_RATIFIE` sont des
 * VALEURS DE DÉMONSTRATION, NON RATIFIÉES par la fondatrice. Quand une valeur
 * historique existe dans les prototypes de 2025, elle est réutilisée et sa
 * provenance est indiquée ; sinon la valeur est marquée « démonstration ».
 * Voir docs/FIDELITE-2025/DECISIONS-A-RATIFIER.md.
 *
 * Aucune valeur de ce fichier n'est une règle clinique ni un réglage validé
 * sur des personnes réelles.
 */

import type { Modality } from "../types.js";
import type { LevelConfig } from "../mechanisms/levels.js";
import { LOV_2025_08_13_THRESHOLDS, LOV_2025_11_11_MIN_DURATION_MS } from "../mechanisms/profiles.js";

/** +1 : une valeur brute plus haute signifie plus de charge ; -1 : l'inverse. */
export type Direction = 1 | -1;

/** Déclaration d'un signal accepté (module 1, registre). */
export interface SignalSpec {
  modality: Modality;
  /** Nom du signal tel que l'hôte l'envoie. Clé = `${modality}:${name}`. */
  name: string;
  /** Unité physique de la valeur BRUTE (ex. "bpm", "µS", "ms", "norm" pour [0,1]). */
  unit: string;
  /** Plage physique de validité [min, max] : hors plage = rejet motivé (artefact). */
  physical: readonly [number, number];
  /** Plage de normalisation min-max (défaut : la plage physique). Bornée par écrêtage. */
  normRange?: readonly [number, number];
  /** Sens de la charge (voir Direction). */
  direction: Direction;
  /**
   * Caractéristique (clé des tables de poids existantes, csp.ts AXIS_WEIGHTS)
   * alimentée par ce signal une fois normalisé. Ex. bio:heart_rate_bpm → bio:heart_rate_norm.
   */
  feature: string;
  /** Cadence attendue (Hz) si différente de F. */
  expectedHz?: number;
  description: string;
}

/** Une adaptation concrète déclenchée par un niveau (table niveau → adaptations). */
export interface AdaptationSpec {
  /** Intention exécutable par l'hôte (ex. "ui.text.enlarge"). */
  intent: string;
  channel: "ui" | "audio" | "haptic" | "light";
  /** Type d'action du moteur 0.1.0 réutilisé (increase_font, hide_sidebar, …). */
  kind: string;
  magnitude: number;
  /**
   * Durée maximale d'application (ms) ; 0 = pas de minuterie. Port du rollback
   * par minuterie du prototype du 14-10-2025 (PolicyEngine.ts:81-86, 394-398).
   */
  maxDurationMs: number;
  label: string;
}

export type AxisVariant = "stress" | "fatigue";

export interface LevelTableEntry {
  /** Mode dérivé (libellé) pour chaque variante d'axe dominant. */
  mode: Record<AxisVariant, string>;
  adaptations: Record<AxisVariant, readonly AdaptationSpec[]>;
}

export type OnAbstain = "reset-state" | "hold-state" | "freeze";

export interface EngineProfile {
  id: string;
  /** false tant que la fondatrice n'a pas ratifié les valeurs. */
  ratified: boolean;
  notice: string;
  acquisition: {
    /** F (Hz) : cadence minimale attendue par signal (rev. 1(a)). */
    F_hz: number;
    registry: readonly SignalSpec[];
  };
  preprocessing: {
    /** W (ms) : fenêtre d'agrégation glissante [t−W, t] (rev. 9, en secondes dans le texte). */
    W_ms: number;
    /** Facteur EMA par décision, dans (0, 1] (rev. 9). */
    alpha: number;
    /** Ancienneté maximale d'un échantillon maintenu (alignement échantillon-et-maintien). */
    maxAgeMs: number;
    /** Filtre de Hampel : seuil k (en écarts MAD normalisés) et nombre minimal d'échantillons. */
    hampelK: number;
    hampelMinSamples: number;
    /** "range" (défaut) : min-max sur plage déclarée ; "session-baseline" : écart à la ligne de base. */
    normalization: "range" | "session-baseline";
    /** Nombre de premiers échantillons de la session formant la ligne de base. */
    baselineSamples: number;
  };
  confidence: {
    /** Nombre minimal de modalités utiles (poids effectif > 0) pour décider. */
    minUsefulModalities: number;
    /** Signaux attendus ; absent = tout signal vu au moins une fois dans la session. */
    expectedSignals?: readonly string[];
  };
  abstention: {
    /** θ : seuil de confiance capteur C_s (rev. 10). */
    theta: number;
    /** Comportement à l'abstention. */
    onAbstain: OnAbstain;
  };
  levels: Omit<LevelConfig, "onAbstain">;
  adaptations: {
    table: Readonly<Record<1 | 2 | 3, LevelTableEntry>>;
    /** Délai avant de redéclencher la même intention (prototype 14-10-2025 : 60 000 ms). */
    cooldownMs: number;
    maxActions: number;
  };
  latency: {
    /** L (ms) : budget P95 (module 5, « P95 < L ms »). */
    budgetMs: number;
    /** Nombre de mesures conservées pour P50/P95 glissants. */
    window: number;
  };
  feedback: {
    /** E (ms) : fenêtres avant/après d'évaluation d'un épisode d'adaptation. */
    evaluationWindowMs: number;
    /** Nombre minimal d'événements négatifs (avant + après) pour une évaluation mesurée. */
    minEvents: number;
    /** Marge relative d'amélioration/dégradation. */
    margin: number;
    /** Retirer les adaptations d'un épisode jugé nuisible (rollback fondé sur l'effet). */
    rollbackOnHarm: boolean;
    /** Ajustement par règle bornée des seuils (port de ControlledAdjuster). */
    adjust: { enabled: boolean; step: number; maxOffset: number };
  };
  traceCapacity: number;
}

const NORM = (modality: Modality, name: string, description: string, expectedHz?: number): SignalSpec => ({
  modality, name, unit: "norm", physical: [0, 1], direction: 1, feature: `${modality}:${name}`, description,
  ...(expectedHz !== undefined ? { expectedHz } : {}),
});

/**
 * Registre de démonstration. Deux familles :
 *  1. signaux BRUTS en unités physiques (nouveaux, plages de démonstration) ;
 *  2. noms normalisés [0,1] du moteur 0.1.0 (sources.ts KNOWN_SIGNALS), conservés
 *     pour la compatibilité (unité "norm", plage physique [0,1]).
 * Les plages physiques/normalisation sont des valeurs de DÉMONSTRATION, non ratifiées.
 */
export const DEMO_REGISTRY: readonly SignalSpec[] = Object.freeze([
  // --- bruts, unités physiques
  { modality: "bio", name: "heart_rate_bpm", unit: "bpm", physical: [25, 250], normRange: [50, 150], direction: 1, feature: "bio:heart_rate_norm", description: "fréquence cardiaque" },
  { modality: "bio", name: "hrv_rmssd_ms", unit: "ms", physical: [1, 300], normRange: [10, 100], direction: -1, feature: "bio:hrv_norm", description: "variabilité cardiaque RMSSD (basse = charge)" },
  { modality: "bio", name: "gsr_us", unit: "µS", physical: [0, 100], normRange: [0.5, 20], direction: 1, feature: "bio:gsr_norm", description: "conductance cutanée" },
  { modality: "bio", name: "respiration_rpm", unit: "resp/min", physical: [3, 70], normRange: [8, 30], direction: 1, feature: "bio:respiration_norm", description: "fréquence respiratoire" },
  { modality: "bio", name: "eye_blink_per_min", unit: "clignements/min", physical: [0, 120], normRange: [5, 40], direction: 1, feature: "bio:eye_blink_rate", description: "clignements (suivi oculaire)" },
  { modality: "ui", name: "input_hesitation_ms", unit: "ms", physical: [0, 600000], normRange: [200, 4000], direction: 1, feature: "ui:input_hesitation", description: "pause avant saisie" },
  { modality: "ui", name: "dwell_time_s", unit: "s", physical: [0, 3600], normRange: [1, 30], direction: 1, feature: "ui:dwell_time", description: "temps passé sur l'étape" },
  { modality: "ui", name: "scroll_velocity_px_s", unit: "px/s", physical: [0, 50000], normRange: [0, 3000], direction: 1, feature: "ui:scroll_velocity", description: "vitesse de défilement" },
  { modality: "context", name: "noise_db", unit: "dB(A)", physical: [0, 140], normRange: [30, 90], direction: 1, feature: "context:noise_level", description: "bruit ambiant (aucun poids dans les tables 0.1.0)", expectedHz: 0.2 },
  // --- noms 0.1.0 (valeurs déjà normalisées [0,1])
  NORM("ui", "click_rate", "cadence de clics normalisée (aucun poids dans les tables 0.1.0)"),
  NORM("ui", "scroll_velocity", "vitesse de défilement normalisée"),
  NORM("ui", "dwell_time", "temps passé normalisé"),
  NORM("ui", "error_rate", "taux d'erreurs (erreurs / actions), ratio [0,1]"),
  NORM("ui", "input_hesitation", "hésitation normalisée"),
  NORM("bio", "heart_rate_norm", "fréquence cardiaque normalisée"),
  NORM("bio", "hrv_norm", "VFC normalisée (sens 0.1.0 : haute = fatigue)"),
  NORM("bio", "respiration_norm", "respiration normalisée"),
  NORM("bio", "gsr_norm", "conductance normalisée"),
  NORM("bio", "eye_blink_rate", "clignements normalisés"),
  NORM("context", "task_load", "charge de tâche déclarée par l'hôte [0,1]", 0.2),
  NORM("context", "time_pressure", "pression temporelle déclarée par l'hôte [0,1]", 0.2),
  NORM("context", "interruption_density", "densité d'interruptions (aucun poids 0.1.0)", 0.2),
  NORM("context", "noise_level", "bruit normalisé (aucun poids 0.1.0)", 0.2),
] as SignalSpec[]);

const A = (intent: string, channel: AdaptationSpec["channel"], kind: string, magnitude: number, maxDurationMs: number, label: string): AdaptationSpec =>
  ({ intent, channel, kind, magnitude, maxDurationMs, label });

/**
 * Table niveau → adaptations (cumulative : monter de 1 à 2 ajoute les adaptations
 * du niveau 2 à celles du niveau 1 ; descendre retire exactement celles des
 * niveaux quittés — prototype 14-10-2025, rollbackInactiveAdaptations).
 * Intentions nommées par domaine (ui.text.enlarge, …) ;
 * types d'action repris des règles 0.1.0 (defaultPolicies). Modes : libellés des
 * règles 0.1.0, désormais DÉRIVÉS du niveau (et de l'axe dominant au niveau 2).
 */
export const DEMO_LEVEL_TABLE: Readonly<Record<1 | 2 | 3, LevelTableEntry>> = Object.freeze({
  1: {
    mode: { stress: "assist", fatigue: "assist" },
    adaptations: {
      stress: [A("ui.text.enlarge", "ui", "increase_font", 0.2, 0, "texte agrandi"), A("ui.contrast.increase", "ui", "increase_contrast", 0.15, 0, "contraste renforcé")],
      fatigue: [A("ui.text.enlarge", "ui", "increase_font", 0.2, 0, "texte agrandi"), A("ui.contrast.increase", "ui", "increase_contrast", 0.15, 0, "contraste renforcé")],
    },
  },
  2: {
    mode: { stress: "focus_stress", fatigue: "comfort_fatigue" },
    adaptations: {
      stress: [A("ui.layout.simplify", "ui", "hide_sidebar", 1, 0, "mise en page simplifiée"), A("ui.notifications.defer", "ui", "hide_notifications", 1, 0, "notifications reportées")],
      fatigue: [A("ui.layout.simplify", "ui", "reduce_density", 0.3, 0, "densité réduite"), A("ui.notifications.defer", "ui", "hide_notifications", 1, 0, "notifications reportées"), A("ui.motion.reduce", "ui", "soften_rhythm", 0.4, 0, "animations ralenties")],
    },
  },
  3: {
    mode: { stress: "safety_critical", fatigue: "safety_critical" },
    adaptations: {
      stress: [A("ui.help.offer", "ui", "offer_help", 1, 8000, "aide proposée (8 s max)")],
      fatigue: [A("ui.help.offer", "ui", "offer_help", 1, 8000, "aide proposée (8 s max)")],
    },
  },
});

/**
 * PROFIL DE DÉMONSTRATION — NON RATIFIÉ.
 * Provenance de chaque valeur : docs/FIDELITE-2025/DECISIONS-A-RATIFIER.md.
 */
export const DEMO_PROFILE_NON_RATIFIE: EngineProfile = Object.freeze({
  id: "demo-non-ratifie-2026-11-14",
  ratified: false,
  notice: "VALEURS DE DÉMONSTRATION NON RATIFIÉES — ni cliniques, ni validées sur des personnes réelles",
  acquisition: { F_hz: 1, registry: DEMO_REGISTRY },
  preprocessing: {
    W_ms: 3000,
    alpha: 0.4, // historique : moteur 0.1.0, module-2-preprocessing DEFAULT_ALPHA
    maxAgeMs: 3000,
    hampelK: 3,
    hampelMinSamples: 5,
    normalization: "range",
    baselineSamples: 5,
  },
  confidence: { minUsefulModalities: 2 }, // rev. 1(a) : « at least two categories »
  abstention: { theta: 0.6, onAbstain: "reset-state" }, // θ = 0,6 : valeur de démonstration (D-B1)
  levels: {
    enter: LOV_2025_08_13_THRESHOLDS.enter, // historique 13-08-2025
    exit: LOV_2025_08_13_THRESHOLDS.exit, // historique 13-08-2025
    minDurationMs: LOV_2025_11_11_MIN_DURATION_MS, // historique 11-11-2025 (2000 ms)
  },
  adaptations: { table: DEMO_LEVEL_TABLE, cooldownMs: 0, maxActions: 8 },
  latency: { budgetMs: 50, window: 200 }, // L = 50 ms : borne de DP-T3 (conformance L1), démonstration
  feedback: {
    evaluationWindowMs: 10000,
    minEvents: 3,
    margin: 0.2,
    rollbackOnHarm: true,
    adjust: { enabled: true, step: 0.02, maxOffset: 0.1 },
  },
  traceCapacity: 10000,
}) as EngineProfile;

/** Validation stricte d'un profil (aucune valeur implicite). */
export function validateProfile(p: EngineProfile): EngineProfile {
  const bad = (m: string): never => { throw new Error(`EFX-PROFILE-001: ${m}`); };
  if (!p || typeof p !== "object") bad("profile is required (no implicit default)");
  const pos = (x: unknown) => typeof x === "number" && Number.isFinite(x) && x > 0;
  if (!pos(p.acquisition?.F_hz)) bad("F_hz must be > 0");
  if (!Array.isArray(p.acquisition.registry) || p.acquisition.registry.length === 0) bad("registry must be non-empty");
  const keys = new Set<string>();
  for (const s of p.acquisition.registry) {
    const k = `${s.modality}:${s.name}`;
    if (keys.has(k)) bad(`duplicate signal ${k}`);
    keys.add(k);
    const [lo, hi] = s.physical;
    if (!(Number.isFinite(lo) && Number.isFinite(hi) && lo < hi)) bad(`${k}: physical range must be [min < max]`);
    const nr = s.normRange ?? s.physical;
    if (!(Number.isFinite(nr[0]) && Number.isFinite(nr[1]) && nr[0] < nr[1])) bad(`${k}: normRange must be [min < max]`);
    if (s.direction !== 1 && s.direction !== -1) bad(`${k}: direction must be 1 or -1`);
    if (s.expectedHz !== undefined && !pos(s.expectedHz)) bad(`${k}: expectedHz must be > 0`);
  }
  const pp = p.preprocessing;
  if (!Number.isSafeInteger(pp.W_ms) || pp.W_ms <= 0) bad("W_ms must be a positive integer");
  if (!(pp.alpha > 0 && pp.alpha <= 1)) bad("alpha must be in (0, 1]");
  if (!Number.isSafeInteger(pp.maxAgeMs) || pp.maxAgeMs <= 0) bad("maxAgeMs must be a positive integer");
  if (!pos(pp.hampelK) || !Number.isSafeInteger(pp.hampelMinSamples) || pp.hampelMinSamples < 3) bad("hampelK > 0 and hampelMinSamples ≥ 3");
  if (pp.normalization !== "range" && pp.normalization !== "session-baseline") bad("normalization must be 'range' or 'session-baseline'");
  if (!Number.isSafeInteger(pp.baselineSamples) || pp.baselineSamples < 1) bad("baselineSamples ≥ 1");
  if (!Number.isSafeInteger(p.confidence.minUsefulModalities) || p.confidence.minUsefulModalities < 1) bad("minUsefulModalities ≥ 1");
  if (!(p.abstention.theta > 0 && p.abstention.theta <= 1)) bad("theta must be in (0, 1]");
  if (!["reset-state", "hold-state", "freeze"].includes(p.abstention.onAbstain)) bad("onAbstain must be reset-state | hold-state | freeze");
  if (!pos(p.latency.budgetMs) || !Number.isSafeInteger(p.latency.window) || p.latency.window < 1) bad("latency budget > 0 and window ≥ 1");
  const f = p.feedback;
  if (!Number.isSafeInteger(f.evaluationWindowMs) || f.evaluationWindowMs <= 0) bad("evaluationWindowMs > 0");
  if (!(f.margin >= 0 && f.margin < 1)) bad("margin in [0, 1)");
  if (f.adjust.enabled && !(pos(f.adjust.step) && f.adjust.step <= f.adjust.maxOffset)) bad("adjust.step in (0, maxOffset]");
  for (const lvl of [1, 2, 3] as const) {
    const e = p.adaptations.table[lvl];
    if (!e) bad(`level table entry ${lvl} missing`);
    for (const v of ["stress", "fatigue"] as const) {
      for (const a of e.adaptations[v]) {
        if (!(a.magnitude >= 0 && a.magnitude <= 1)) bad(`${a.intent}: magnitude in [0,1]`);
        if (!Number.isSafeInteger(a.maxDurationMs) || a.maxDurationMs < 0) bad(`${a.intent}: maxDurationMs ≥ 0`);
      }
    }
  }
  if (!Number.isSafeInteger(p.adaptations.cooldownMs) || p.adaptations.cooldownMs < 0) bad("cooldownMs ≥ 0");
  return p;
}
