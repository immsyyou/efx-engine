/** EFX 0.2.0-fidele — surface publique du moteur fidèle au texte du 11-08-2025. */
export { EfxEngine, ENGINE_VERSION } from "./engine.js";
export type { EfxEngineOptions, FideleDecision, KpiSnapshot, LatencyInfo, AbstainReason, Transition } from "./engine.js";
export { DEMO_PROFILE_NON_RATIFIE, DEMO_REGISTRY, DEMO_LEVEL_TABLE, validateProfile } from "./profile.js";
export type { EngineProfile, SignalSpec, AdaptationSpec, LevelTableEntry, OnAbstain, Direction, AxisVariant } from "./profile.js";
export { acquireSamples, SignalRegistry } from "./acquisition.js";
export type { AcquisitionReport, AcceptedSample, Rejection, RejectReason } from "./acquisition.js";
export { normalizeValue, hampel, Preprocessor2 } from "./preprocessing.js";
export type { SignalState } from "./preprocessing.js";
export { combine, evaluateFidele, fusionWeight, resolveFeatures, sensorConfidence, S_AXIS_SHARE } from "./cognitive.js";
export type { StateModel, ModelInput, CognitiveResult, Contribution, FeatureState, ModalityConfidence, SensorConfidence } from "./cognitive.js";
export { AdaptationSet } from "./adaptations.js";
export type { ActiveAdaptation, RemovedAdaptation, RollbackCause } from "./adaptations.js";
export { OutcomeLog, OUTCOME_KINDS } from "./feedback.js";
export type { OutcomeKind, OutcomeReport, Episode, EpisodeEvaluation, Verdict } from "./feedback.js";
