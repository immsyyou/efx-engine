/**
 * Module 1 — Acquisition / source declarations.
 *
 * Defines accepted modalities and the canonical, frozen signal taxonomy
 * used internally (EFX design step 1, data acquisition).
 */

import type { Modality } from "../types.js";

/**
 * Canonical signal names per modality.
 * Adding new names is a non-breaking extension; removing one is breaking.
 */
export const KNOWN_SIGNALS: Readonly<Record<Modality, ReadonlyArray<string>>> =
  Object.freeze({
    ui: Object.freeze([
      "click_rate",
      "scroll_velocity",
      "dwell_time",
      "error_rate",
      "input_hesitation",
    ]),
    bio: Object.freeze([
      "heart_rate_norm",
      "hrv_norm",
      "respiration_norm",
      "gsr_norm",
      "eye_blink_rate",
    ]),
    context: Object.freeze([
      "task_load",
      "time_pressure",
      "interruption_density",
      "noise_level",
    ]),
  });

/**
 * Returns true if a signal name is known for the given modality.
 * Unknown names are still accepted by the pipeline; this is purely
 * informational for tooling.
 */
export function isKnownSignal(modality: Modality, name: string): boolean {
  return KNOWN_SIGNALS[modality].includes(name);
}
