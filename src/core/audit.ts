/**
 * Core / audit — in-memory WORM (write-once read-many) ledger.
 *
 * Each event embeds the SHA-256 of the previous event plus the current
 * payload; the chain integrity can be verified later. There is no
 * mechanism to mutate or delete an event after append. Snapshot and
 * import are exposed for persistence/restore.
 */

import type { AuditEvent } from "../types.js";
import { hashHex } from "./crypto.js";

const GENESIS_PREVHASH = "0".repeat(64);

export class AuditLedger {
  private readonly events: AuditEvent[];
  private nextIndex: number;
  private lastHash: string;

  constructor(initial?: ReadonlyArray<AuditEvent>) {
    this.events = [];
    this.nextIndex = 0;
    this.lastHash = GENESIS_PREVHASH;
    if (initial && initial.length > 0) {
      this.importSnapshot(initial);
    }
  }

  /** Append a new event. Returns the event including its hash. */
  append(
    ts_ms: number,
    payload: AuditEvent["payload"],
  ): AuditEvent {
    if (!Number.isInteger(ts_ms) || ts_ms <= 0) {
      throw new Error("AuditLedger.append: ts_ms must be a positive integer");
    }
    const index = this.nextIndex;
    const prevHash = this.lastHash;
    const body = `${index}|${prevHash}|${ts_ms}|${canonicalPayload(payload)}`;
    const thisHash = hashHex(body);
    const event: AuditEvent = {
      index,
      ts_ms,
      prevHash,
      thisHash,
      payload,
    };
    this.events.push(event);
    this.lastHash = thisHash;
    this.nextIndex++;
    return event;
  }

  /** Defensive copy of the events. */
  snapshot(): AuditEvent[] {
    return this.events.map((e) => ({ ...e, payload: { ...e.payload } }));
  }

  /** Verify the integrity of the entire chain. */
  verify(): { ok: boolean; reason?: string } {
    let prev = GENESIS_PREVHASH;
    for (let i = 0; i < this.events.length; i++) {
      const e = this.events[i]!;
      if (e.index !== i) {
        return { ok: false, reason: `index mismatch at ${i}` };
      }
      if (e.prevHash !== prev) {
        return { ok: false, reason: `prevHash mismatch at ${i}` };
      }
      const body = `${e.index}|${e.prevHash}|${e.ts_ms}|${canonicalPayload(e.payload)}`;
      const expected = hashHex(body);
      if (e.thisHash !== expected) {
        return { ok: false, reason: `thisHash mismatch at ${i}` };
      }
      prev = e.thisHash;
    }
    return { ok: true };
  }

  size(): number {
    return this.events.length;
  }

  /** Replace internal state with a chain previously produced by `snapshot()`. */
  private importSnapshot(events: ReadonlyArray<AuditEvent>): void {
    for (const e of events) {
      this.events.push({ ...e, payload: { ...e.payload } });
    }
    this.nextIndex = this.events.length;
    this.lastHash =
      this.events.length === 0
        ? GENESIS_PREVHASH
        : this.events[this.events.length - 1]!.thisHash;
    const v = this.verify();
    if (!v.ok) {
      throw new Error(`AuditLedger.import: chain invalid (${v.reason})`);
    }
  }
}

function canonicalPayload(p: AuditEvent["payload"]): string {
  // Legacy fields first, exactly as in 0.1.0: events without the optional
  // 0.2.0-fidele fields hash identically to 0.1.0.
  const base: Record<string, unknown> = {
    confidence: p.confidence,
    kind: p.kind,
    mode: p.mode,
    policyId: p.policyId,
    score: p.score,
    seq: p.seq,
  };
  if (p.cause !== undefined) base["cause"] = p.cause;
  if (p.level !== undefined) base["level"] = p.level;
  if (p.traceHash !== undefined) base["traceHash"] = p.traceHash;
  return JSON.stringify(base);
}
