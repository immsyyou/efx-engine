/**
 * Core / crypto — thin wrappers around @noble.
 *
 * Algorithms: Ed25519, HKDF, SHA-256.
 *
 * Everything is deterministic given the inputs (Ed25519 signatures
 * over the same message and same private key are identical).
 */

import * as ed25519 from "@noble/ed25519";
import { sha256 } from "@noble/hashes/sha2";
import { hkdf } from "@noble/hashes/hkdf";

/** Hex-encode a byte buffer (lowercase, no prefix). */
export function toHex(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) {
    s += bytes[i]!.toString(16).padStart(2, "0");
  }
  return s;
}

/** Hex-decode. Throws on malformed input. */
export function fromHex(hex: string): Uint8Array {
  if (hex.length % 2 !== 0) {
    throw new Error("fromHex: hex string must have even length");
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    const byte = parseInt(hex.substring(i * 2, i * 2 + 2), 16);
    if (Number.isNaN(byte)) {
      throw new Error(`fromHex: invalid hex byte at ${i}`);
    }
    out[i] = byte;
  }
  return out;
}

/** SHA-256 of a byte buffer, returned as lowercase hex string. */
export function hashHex(data: Uint8Array | string): string {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  return toHex(sha256(bytes));
}

/**
 * HKDF-SHA256 wrapper.
 *
 * @param ikm  Input keying material
 * @param salt Salt (recommended ≥ 32 bytes for high-security usage)
 * @param info Context/info bytes
 * @param length Output length in bytes (≤ 255 * 32 = 8160)
 */
export function deriveKey(
  ikm: Uint8Array,
  salt: Uint8Array,
  info: Uint8Array,
  length: number,
): Uint8Array {
  if (length < 1 || length > 8160) {
    throw new Error("deriveKey: length must be in [1, 8160]");
  }
  return hkdf(sha256, ikm, salt, info, length);
}

/** Ed25519 keypair as raw byte arrays. */
export interface Ed25519Keypair {
  privateKey: Uint8Array;
  publicKey: Uint8Array;
}

/**
 * Deterministically derive an Ed25519 keypair from a 32-byte seed.
 * Identical seed ⇒ identical keypair.
 */
export async function keypairFromSeed(seed: Uint8Array): Promise<Ed25519Keypair> {
  if (seed.length !== 32) {
    throw new Error("keypairFromSeed: seed must be exactly 32 bytes");
  }
  const publicKey = await ed25519.getPublicKeyAsync(seed);
  return { privateKey: seed, publicKey };
}

/** Ed25519 sign a message; returns 64-byte signature. */
export async function signMessage(
  privateKey: Uint8Array,
  message: Uint8Array,
): Promise<Uint8Array> {
  return ed25519.signAsync(message, privateKey);
}

/** Ed25519 verify; returns true iff signature is valid. */
export async function verifyMessage(
  publicKey: Uint8Array,
  message: Uint8Array,
  signature: Uint8Array,
): Promise<boolean> {
  return ed25519.verifyAsync(signature, message, publicKey);
}

/** Encode any JSON-serialisable payload as canonical bytes (sorted keys). */
export function canonicalEncode(value: unknown): Uint8Array {
  return new TextEncoder().encode(canonicalJson(value));
}

export function canonicalJson(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) {
    return "[" + v.map(canonicalJson).join(",") + "]";
  }
  const keys = Object.keys(v as Record<string, unknown>).sort();
  const parts: string[] = [];
  for (const k of keys) {
    parts.push(JSON.stringify(k) + ":" + canonicalJson((v as Record<string, unknown>)[k]));
  }
  return "{" + parts.join(",") + "}";
}
