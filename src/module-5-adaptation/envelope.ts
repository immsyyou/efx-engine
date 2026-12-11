/**
 * Module 5 — Adaptation envelope.
 *
 * EFX design step 5.
 *
 * Enforces magnitude bounds [0, 1] on every emitted action and the
 * maximum number of simultaneous actions (anti-overload guard).
 */

import type { AdaptationAction } from "../types.js";

export interface Envelope {
  /** Maximum simultaneous actions emitted on a single tick. */
  maxActions: number;
}

export const DEFAULT_ENVELOPE: Readonly<Envelope> = Object.freeze({
  maxActions: 8,
});

/**
 * Enforce the envelope on a list of actions:
 *   - clamp magnitude to [0, 1]
 *   - drop actions with non-finite magnitudes
 *   - sort by (channel, kind) for deterministic output
 *   - truncate to `maxActions`
 *
 * Pure function.
 */
export function applyEnvelope(
  actions: ReadonlyArray<AdaptationAction>,
  envelope: Envelope = DEFAULT_ENVELOPE,
): AdaptationAction[] {
  const out: AdaptationAction[] = [];
  for (const a of actions) {
    if (typeof a.magnitude !== "number" || !Number.isFinite(a.magnitude)) {
      continue;
    }
    const magnitude = clamp01(a.magnitude);
    out.push({
      channel: a.channel,
      kind: a.kind,
      magnitude,
      meta: a.meta,
    });
  }
  out.sort((a, b) => {
    if (a.channel < b.channel) return -1;
    if (a.channel > b.channel) return 1;
    if (a.kind < b.kind) return -1;
    if (a.kind > b.kind) return 1;
    return 0;
  });
  if (out.length > envelope.maxActions) {
    out.length = envelope.maxActions;
  }
  return out;
}

function clamp01(x: number): number {
  if (x < 0) return 0;
  if (x > 1) return 1;
  return x;
}
