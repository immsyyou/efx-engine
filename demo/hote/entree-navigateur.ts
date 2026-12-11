/**
 * Point d'entrée du bundle navigateur de l'hôte de démonstration (esbuild, IIFE, global `EfxFidele`).
 * Contient le NOUVEAU moteur 0.2.0-fidele et le générateur de signaux SYNTHÉTIQUES.
 * Construction : demo/hote/construire-bundle.sh
 */
export { EfxEngine, ENGINE_VERSION } from "../../src/fidele/engine.js";
export { DEMO_PROFILE_NON_RATIFIE } from "../../src/fidele/profile.js";
export { FakeClock } from "../../src/core/time.js";
export { canonicalJson, hashHex } from "../../src/core/crypto.js";
export { SyntheticSensors, defaultControls } from "../scenario/synthetique.js";
export { PARCOURS, controlesInitiaux } from "../scenario/parcours.js";
