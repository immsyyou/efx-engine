/**
 * PARCOURS DE DÉMONSTRATION — DONNÉES SYNTHÉTIQUES.
 *
 * Un pas = 1 seconde = 1 décision. Utilisé par la démonstration automatisée
 * (demo/demo-fidele.test.ts) et par l'hôte navigateur (bouton « lire le scénario »).
 * Aucune donnée réelle, aucun capteur réel, aucune personne réelle.
 */
import type { RawSignal } from "../../src/types.js";
import type { OutcomeKind } from "../../src/fidele/feedback.js";
import type { Controls, ModalityControl } from "./synthetique.js";

export interface PasParcours {
  phase: string;
  /** Difficulté synthétique d ∈ [0,1] qui pilote les capteurs simulés. */
  d: number;
  controls?: Partial<Record<keyof Controls, Partial<ModalityControl>>>;
  /** Échantillons ponctuels injectés (artefacts, signal inconnu), décalage ms avant la décision. */
  inject?: Array<RawSignal & { avantMs: number }>;
  /** Mesures de résultat rapportées par l'« hôte » dans la seconde, décalage ms avant la décision. */
  outcomes?: Array<{ kind: OutcomeKind; avantMs: number }>;
  /** Coût de latence SIMULÉ (ms) — uniquement dans la démonstration automatisée. */
  latenceSimuleeMs?: number;
}

const rep = (n: number, p: PasParcours): PasParcours[] => Array.from({ length: n }, () => ({ ...p }));
const err = (avantMs: number) => ({ kind: "error" as const, avantMs });

export const PARCOURS: readonly PasParcours[] = [
  // 1-6 : calme ; le 1er tick s'abstient (couverture insuffisante : démarrage)
  ...rep(3, { phase: "calme", d: 0.1 }),
  { phase: "calme", d: 0.1, inject: [{ modality: "bio", name: "heart_rate_bpm", value: 300, avantMs: 400 }, { modality: "bio", name: "skin_temp_c", value: 33, avantMs: 300 }] },
  { phase: "calme", d: 0.1, inject: [{ modality: "bio", name: "heart_rate_bpm", value: 190, avantMs: 130 }] },
  { phase: "calme", d: 0.1, outcomes: [err(700), err(300)] },
  // 7-18 : difficulté croissante ; erreurs nombreuses avant l'entrée au niveau 1
  { phase: "montée", d: 0.25, outcomes: [err(800), err(200)] },
  { phase: "montée", d: 0.3, outcomes: [err(500)] },
  { phase: "montée", d: 0.35, outcomes: [err(600)] },
  { phase: "montée", d: 0.4 },
  { phase: "montée", d: 0.5 },
  { phase: "montée", d: 0.6, latenceSimuleeMs: 70 },
  { phase: "montée", d: 0.7 },
  ...rep(5, { phase: "montée", d: 0.95 }),
  // 19-26 : charge forte (niveau 3, l'aide expire au bout de 8 s) ; confiance UI réduite
  ...rep(8, { phase: "charge forte, confiance UI 0,7", d: 1, controls: { ui: { confidence: 0.7 } } }),
  // 27 : capteur biométrique débranché (perte signalée par son pilote) → abstention immédiate
  { phase: "capteur bio débranché", d: 1, controls: { bio: { connected: false } } },
  ...rep(3, { phase: "capteur bio absent", d: 1 }),
  // 31-40 : capteur rebranché ; nouvelle escalade depuis 0 (durée minimale)
  ...rep(10, { phase: "capteur bio rebranché", d: 1, controls: { bio: { connected: true }, ui: { confidence: 1 } } }),
  // 41-56 : retour au calme ; descente 3→2→1→0 avec rollback exact
  ...rep(16, { phase: "retour au calme", d: 0.05 }),
  // 57-72 : oscillation autour du seuil d'entrée du niveau 1 EN VIGUEUR (0,35 décalé par
  // l'ajustement borné déjà appliqué : voir la colonne decalage_seuils)
  ...Array.from({ length: 16 }, (_, i): PasParcours => ({ phase: "oscillation autour du seuil d'entrée", d: i % 4 < 2 ? 0.05 : 0.4 })),
  // 73 : « cela ne m'aide pas » → rollback sur l'effet, seuils relevés (ajustement borné)
  { phase: "retour « cela ne m'aide pas »", d: 0.4, outcomes: [{ kind: "not-helped", avantMs: 500 }] },
  ...Array.from({ length: 11 }, (_, i): PasParcours => ({ phase: "oscillation après ajustement", d: i % 4 < 2 ? 0.05 : 0.4 })),
];

/** Les contrôles par défaut (toutes modalités branchées, confiance 1). */
export function controlesInitiaux(): Controls {
  return {
    ui: { confidence: 1, connected: true, signalLoss: true },
    bio: { confidence: 1, connected: true, signalLoss: true },
    context: { confidence: 1, connected: true, signalLoss: true },
  };
}
