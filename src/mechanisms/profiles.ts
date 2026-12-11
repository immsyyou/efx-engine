import type { LevelConfig } from "./levels.js";

/**
 * HISTORICAL parameter values found in the 2025 prototypes.
 * They are NOT owner-ratified values and NOT clinical rules: they are kept
 * with their provenance so that the demo can run the restored mechanisms.
 * Each value set must be replaced by an owner decision before any real use.
 */
export const HISTORICAL_VALUES_NOTICE =
  "HISTORICAL PROTOTYPE VALUES — not ratified (owner decisions D-B1, D-B2, D-B3 pending); not clinical rules";

/**
 * Double thresholds of levels 1–3, from the first EFX prototype (2025-08-13):
 *   enter = [0.35, 0.60, 0.80], exit = [0.30, 0.55, 0.75].
 */
export const LOV_2025_08_13_THRESHOLDS = Object.freeze({
  enter: Object.freeze([0.35, 0.6, 0.8]) as unknown as LevelConfig["enter"],
  exit: Object.freeze([0.3, 0.55, 0.75]) as unknown as LevelConfig["exit"],
});

/**
 * Minimum duration: 2000 ms, `min_duration_ms` of the `focus_mode` rule of an
 * EFX prototype (2025-11-11). Only the value is reused.
 */
export const LOV_2025_11_11_MIN_DURATION_MS = 2000;
