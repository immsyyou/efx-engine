"use strict";
var EfxFidele = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
  var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

  // demo/hote/entree-navigateur.ts
  var entree_navigateur_exports = {};
  __export(entree_navigateur_exports, {
    DEMO_PROFILE_NON_RATIFIE: () => DEMO_PROFILE_NON_RATIFIE,
    ENGINE_VERSION: () => ENGINE_VERSION,
    EfxEngine: () => EfxEngine,
    FakeClock: () => FakeClock,
    PARCOURS: () => PARCOURS,
    SyntheticSensors: () => SyntheticSensors,
    canonicalJson: () => canonicalJson,
    controlesInitiaux: () => controlesInitiaux,
    defaultControls: () => defaultControls,
    hashHex: () => hashHex
  });

  // src/core/time.ts
  var RealClock = class {
    now() {
      return Date.now();
    }
  };
  var FakeClock = class {
    constructor(start = 1e6) {
      __publicField(this, "current");
      this.current = start;
    }
    now() {
      return this.current;
    }
    /** Advance the fake clock by `ms` milliseconds. */
    advance(ms) {
      if (!Number.isFinite(ms) || ms < 0) {
        throw new Error("FakeClock.advance: ms must be a non-negative finite number");
      }
      this.current += ms;
    }
    /** Set the absolute current time. */
    set(ms) {
      if (!Number.isInteger(ms) || ms <= 0) {
        throw new Error("FakeClock.set: ms must be a positive integer");
      }
      this.current = ms;
    }
  };

  // node_modules/@noble/hashes/esm/utils.js
  /*! noble-hashes - MIT License (c) 2022 Paul Miller (paulmillr.com) */
  function isBytes(a) {
    return a instanceof Uint8Array || ArrayBuffer.isView(a) && a.constructor.name === "Uint8Array";
  }
  function abytes(b, ...lengths) {
    if (!isBytes(b))
      throw new Error("Uint8Array expected");
    if (lengths.length > 0 && !lengths.includes(b.length))
      throw new Error("Uint8Array expected of length " + lengths + ", got length=" + b.length);
  }
  function aexists(instance, checkFinished = true) {
    if (instance.destroyed)
      throw new Error("Hash instance has been destroyed");
    if (checkFinished && instance.finished)
      throw new Error("Hash#digest() has already been called");
  }
  function aoutput(out, instance) {
    abytes(out);
    const min = instance.outputLen;
    if (out.length < min) {
      throw new Error("digestInto() expects output buffer of length at least " + min);
    }
  }
  function clean(...arrays) {
    for (let i = 0; i < arrays.length; i++) {
      arrays[i].fill(0);
    }
  }
  function createView(arr) {
    return new DataView(arr.buffer, arr.byteOffset, arr.byteLength);
  }
  function rotr(word, shift) {
    return word << 32 - shift | word >>> shift;
  }
  function utf8ToBytes(str) {
    if (typeof str !== "string")
      throw new Error("string expected");
    return new Uint8Array(new TextEncoder().encode(str));
  }
  function toBytes(data) {
    if (typeof data === "string")
      data = utf8ToBytes(data);
    abytes(data);
    return data;
  }
  var Hash = class {
  };
  function createHasher(hashCons) {
    const hashC = (msg) => hashCons().update(toBytes(msg)).digest();
    const tmp = hashCons();
    hashC.outputLen = tmp.outputLen;
    hashC.blockLen = tmp.blockLen;
    hashC.create = () => hashCons();
    return hashC;
  }

  // node_modules/@noble/hashes/esm/_md.js
  function setBigUint64(view, byteOffset, value, isLE) {
    if (typeof view.setBigUint64 === "function")
      return view.setBigUint64(byteOffset, value, isLE);
    const _32n = BigInt(32);
    const _u32_max = BigInt(4294967295);
    const wh = Number(value >> _32n & _u32_max);
    const wl = Number(value & _u32_max);
    const h = isLE ? 4 : 0;
    const l = isLE ? 0 : 4;
    view.setUint32(byteOffset + h, wh, isLE);
    view.setUint32(byteOffset + l, wl, isLE);
  }
  function Chi(a, b, c) {
    return a & b ^ ~a & c;
  }
  function Maj(a, b, c) {
    return a & b ^ a & c ^ b & c;
  }
  var HashMD = class extends Hash {
    constructor(blockLen, outputLen, padOffset, isLE) {
      super();
      this.finished = false;
      this.length = 0;
      this.pos = 0;
      this.destroyed = false;
      this.blockLen = blockLen;
      this.outputLen = outputLen;
      this.padOffset = padOffset;
      this.isLE = isLE;
      this.buffer = new Uint8Array(blockLen);
      this.view = createView(this.buffer);
    }
    update(data) {
      aexists(this);
      data = toBytes(data);
      abytes(data);
      const { view, buffer, blockLen } = this;
      const len = data.length;
      for (let pos = 0; pos < len; ) {
        const take = Math.min(blockLen - this.pos, len - pos);
        if (take === blockLen) {
          const dataView = createView(data);
          for (; blockLen <= len - pos; pos += blockLen)
            this.process(dataView, pos);
          continue;
        }
        buffer.set(data.subarray(pos, pos + take), this.pos);
        this.pos += take;
        pos += take;
        if (this.pos === blockLen) {
          this.process(view, 0);
          this.pos = 0;
        }
      }
      this.length += data.length;
      this.roundClean();
      return this;
    }
    digestInto(out) {
      aexists(this);
      aoutput(out, this);
      this.finished = true;
      const { buffer, view, blockLen, isLE } = this;
      let { pos } = this;
      buffer[pos++] = 128;
      clean(this.buffer.subarray(pos));
      if (this.padOffset > blockLen - pos) {
        this.process(view, 0);
        pos = 0;
      }
      for (let i = pos; i < blockLen; i++)
        buffer[i] = 0;
      setBigUint64(view, blockLen - 8, BigInt(this.length * 8), isLE);
      this.process(view, 0);
      const oview = createView(out);
      const len = this.outputLen;
      if (len % 4)
        throw new Error("_sha2: outputLen should be aligned to 32bit");
      const outLen = len / 4;
      const state = this.get();
      if (outLen > state.length)
        throw new Error("_sha2: outputLen bigger than state");
      for (let i = 0; i < outLen; i++)
        oview.setUint32(4 * i, state[i], isLE);
    }
    digest() {
      const { buffer, outputLen } = this;
      this.digestInto(buffer);
      const res = buffer.slice(0, outputLen);
      this.destroy();
      return res;
    }
    _cloneInto(to) {
      to || (to = new this.constructor());
      to.set(...this.get());
      const { blockLen, buffer, length, finished, destroyed, pos } = this;
      to.destroyed = destroyed;
      to.finished = finished;
      to.length = length;
      to.pos = pos;
      if (length % blockLen)
        to.buffer.set(buffer);
      return to;
    }
    clone() {
      return this._cloneInto();
    }
  };
  var SHA256_IV = /* @__PURE__ */ Uint32Array.from([
    1779033703,
    3144134277,
    1013904242,
    2773480762,
    1359893119,
    2600822924,
    528734635,
    1541459225
  ]);

  // node_modules/@noble/hashes/esm/sha2.js
  var SHA256_K = /* @__PURE__ */ Uint32Array.from([
    1116352408,
    1899447441,
    3049323471,
    3921009573,
    961987163,
    1508970993,
    2453635748,
    2870763221,
    3624381080,
    310598401,
    607225278,
    1426881987,
    1925078388,
    2162078206,
    2614888103,
    3248222580,
    3835390401,
    4022224774,
    264347078,
    604807628,
    770255983,
    1249150122,
    1555081692,
    1996064986,
    2554220882,
    2821834349,
    2952996808,
    3210313671,
    3336571891,
    3584528711,
    113926993,
    338241895,
    666307205,
    773529912,
    1294757372,
    1396182291,
    1695183700,
    1986661051,
    2177026350,
    2456956037,
    2730485921,
    2820302411,
    3259730800,
    3345764771,
    3516065817,
    3600352804,
    4094571909,
    275423344,
    430227734,
    506948616,
    659060556,
    883997877,
    958139571,
    1322822218,
    1537002063,
    1747873779,
    1955562222,
    2024104815,
    2227730452,
    2361852424,
    2428436474,
    2756734187,
    3204031479,
    3329325298
  ]);
  var SHA256_W = /* @__PURE__ */ new Uint32Array(64);
  var SHA256 = class extends HashMD {
    constructor(outputLen = 32) {
      super(64, outputLen, 8, false);
      this.A = SHA256_IV[0] | 0;
      this.B = SHA256_IV[1] | 0;
      this.C = SHA256_IV[2] | 0;
      this.D = SHA256_IV[3] | 0;
      this.E = SHA256_IV[4] | 0;
      this.F = SHA256_IV[5] | 0;
      this.G = SHA256_IV[6] | 0;
      this.H = SHA256_IV[7] | 0;
    }
    get() {
      const { A: A2, B, C, D, E, F, G, H } = this;
      return [A2, B, C, D, E, F, G, H];
    }
    // prettier-ignore
    set(A2, B, C, D, E, F, G, H) {
      this.A = A2 | 0;
      this.B = B | 0;
      this.C = C | 0;
      this.D = D | 0;
      this.E = E | 0;
      this.F = F | 0;
      this.G = G | 0;
      this.H = H | 0;
    }
    process(view, offset) {
      for (let i = 0; i < 16; i++, offset += 4)
        SHA256_W[i] = view.getUint32(offset, false);
      for (let i = 16; i < 64; i++) {
        const W15 = SHA256_W[i - 15];
        const W2 = SHA256_W[i - 2];
        const s0 = rotr(W15, 7) ^ rotr(W15, 18) ^ W15 >>> 3;
        const s1 = rotr(W2, 17) ^ rotr(W2, 19) ^ W2 >>> 10;
        SHA256_W[i] = s1 + SHA256_W[i - 7] + s0 + SHA256_W[i - 16] | 0;
      }
      let { A: A2, B, C, D, E, F, G, H } = this;
      for (let i = 0; i < 64; i++) {
        const sigma1 = rotr(E, 6) ^ rotr(E, 11) ^ rotr(E, 25);
        const T1 = H + sigma1 + Chi(E, F, G) + SHA256_K[i] + SHA256_W[i] | 0;
        const sigma0 = rotr(A2, 2) ^ rotr(A2, 13) ^ rotr(A2, 22);
        const T2 = sigma0 + Maj(A2, B, C) | 0;
        H = G;
        G = F;
        F = E;
        E = D + T1 | 0;
        D = C;
        C = B;
        B = A2;
        A2 = T1 + T2 | 0;
      }
      A2 = A2 + this.A | 0;
      B = B + this.B | 0;
      C = C + this.C | 0;
      D = D + this.D | 0;
      E = E + this.E | 0;
      F = F + this.F | 0;
      G = G + this.G | 0;
      H = H + this.H | 0;
      this.set(A2, B, C, D, E, F, G, H);
    }
    roundClean() {
      clean(SHA256_W);
    }
    destroy() {
      this.set(0, 0, 0, 0, 0, 0, 0, 0);
      clean(this.buffer);
    }
  };
  var sha256 = /* @__PURE__ */ createHasher(() => new SHA256());

  // src/core/crypto.ts
  function toHex(bytes) {
    let s = "";
    for (let i = 0; i < bytes.length; i++) {
      s += bytes[i].toString(16).padStart(2, "0");
    }
    return s;
  }
  function hashHex(data) {
    const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
    return toHex(sha256(bytes));
  }
  function canonicalJson(v) {
    if (v === null || typeof v !== "object") return JSON.stringify(v);
    if (Array.isArray(v)) {
      return "[" + v.map(canonicalJson).join(",") + "]";
    }
    const keys = Object.keys(v).sort();
    const parts = [];
    for (const k of keys) {
      parts.push(JSON.stringify(k) + ":" + canonicalJson(v[k]));
    }
    return "{" + parts.join(",") + "}";
  }

  // src/core/audit.ts
  var GENESIS_PREVHASH = "0".repeat(64);
  var AuditLedger = class {
    constructor(initial) {
      __publicField(this, "events");
      __publicField(this, "nextIndex");
      __publicField(this, "lastHash");
      this.events = [];
      this.nextIndex = 0;
      this.lastHash = GENESIS_PREVHASH;
      if (initial && initial.length > 0) {
        this.importSnapshot(initial);
      }
    }
    /** Append a new event. Returns the event including its hash. */
    append(ts_ms, payload) {
      if (!Number.isInteger(ts_ms) || ts_ms <= 0) {
        throw new Error("AuditLedger.append: ts_ms must be a positive integer");
      }
      const index = this.nextIndex;
      const prevHash = this.lastHash;
      const body = `${index}|${prevHash}|${ts_ms}|${canonicalPayload(payload)}`;
      const thisHash = hashHex(body);
      const event = {
        index,
        ts_ms,
        prevHash,
        thisHash,
        payload
      };
      this.events.push(event);
      this.lastHash = thisHash;
      this.nextIndex++;
      return event;
    }
    /** Defensive copy of the events. */
    snapshot() {
      return this.events.map((e) => ({ ...e, payload: { ...e.payload } }));
    }
    /** Verify the integrity of the entire chain. */
    verify() {
      let prev = GENESIS_PREVHASH;
      for (let i = 0; i < this.events.length; i++) {
        const e = this.events[i];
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
    size() {
      return this.events.length;
    }
    /** Replace internal state with a chain previously produced by `snapshot()`. */
    importSnapshot(events) {
      for (const e of events) {
        this.events.push({ ...e, payload: { ...e.payload } });
      }
      this.nextIndex = this.events.length;
      this.lastHash = this.events.length === 0 ? GENESIS_PREVHASH : this.events[this.events.length - 1].thisHash;
      const v = this.verify();
      if (!v.ok) {
        throw new Error(`AuditLedger.import: chain invalid (${v.reason})`);
      }
    }
  };
  function canonicalPayload(p) {
    const base = {
      confidence: p.confidence,
      kind: p.kind,
      mode: p.mode,
      policyId: p.policyId,
      score: p.score,
      seq: p.seq
    };
    if (p.cause !== void 0) base["cause"] = p.cause;
    if (p.level !== void 0) base["level"] = p.level;
    if (p.traceHash !== void 0) base["traceHash"] = p.traceHash;
    return JSON.stringify(base);
  }

  // src/mechanisms/abstention.ts
  function checkConfidence(confidence, cfg) {
    if (typeof confidence !== "number" || !Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
      return { abstain: true, reason: "confidence-invalid" };
    }
    return confidence < cfg.theta ? { abstain: true, reason: "confidence-below-theta" } : { abstain: false };
  }

  // src/mechanisms/levels.ts
  var in01 = (x) => typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= 1;
  function validateLevelConfig(cfg) {
    const bad = (m) => {
      throw new Error(`MECH-LEVEL-001: ${m} (no default: owner decision D-B2)`);
    };
    if (!cfg || !Array.isArray(cfg.enter) || !Array.isArray(cfg.exit) || cfg.enter.length !== 3 || cfg.exit.length !== 3) bad("enter and exit must be explicit triples");
    if (![...cfg.enter, ...cfg.exit].every(in01)) bad("thresholds must be in [0, 1]");
    if (!(cfg.enter[0] < cfg.enter[1] && cfg.enter[1] < cfg.enter[2])) bad("enter thresholds must strictly increase");
    if (!(cfg.exit[0] < cfg.exit[1] && cfg.exit[1] < cfg.exit[2])) bad("exit thresholds must strictly increase");
    for (let i = 0; i < 3; i++) if (!(cfg.exit[i] < cfg.enter[i])) bad("each exit threshold must be strictly below its enter threshold (double threshold)");
    if (!Number.isSafeInteger(cfg.minDurationMs) || cfg.minDurationMs < 0) bad("minDurationMs must be a non-negative integer");
    if (cfg.onAbstain !== "reset-state" && cfg.onAbstain !== "hold-state") bad("onAbstain must be 'reset-state' or 'hold-state'");
    return { enter: [...cfg.enter], exit: [...cfg.exit], minDurationMs: cfg.minDurationMs, onAbstain: cfg.onAbstain };
  }
  var range = (from, to) => {
    const out = [];
    for (let l = from; l > to; l--) out.push(l);
    return out;
  };
  var AdaptationLevelPolicy = class {
    /** `startedAt`: session start (H2 initialised lastTransitionAt with Date.now() at construction). */
    constructor(cfg, startedAt) {
      __publicField(this, "cfg");
      // portage : « readonly » retiré pour setThresholds()
      __publicField(this, "held", 0);
      __publicField(this, "applied", 0);
      __publicField(this, "lastTransitionAt");
      this.cfg = validateLevelConfig(cfg);
      if (!Number.isFinite(startedAt)) throw new Error("MECH-LEVEL-002: startedAt must be a finite timestamp");
      this.lastTransitionAt = startedAt;
    }
    /** Port of H2 `determineLevel(score, timestamp)`. */
    determine(S, ts) {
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
    emit(level, transition, cause) {
      const prev = this.applied;
      this.applied = level;
      const step = { level, heldLevel: this.held, transition };
      if (level < prev) step.rollback = { from: prev, to: level, rolledBack: range(prev, level), cause: cause != null ? cause : "exit" };
      return step;
    }
    /** One tick. `abstain` comes from the θ gate (item 10). */
    step(S, ts, abstain) {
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
    revert(ts) {
      this.held = 0;
      this.lastTransitionAt = ts;
      return this.emit(0, "revert", "revert");
    }
    /**
     * The person disabled automatic adaptations — level 0 and state
     * reset at each tick, whatever S(t) or the confidence (no re-escalation).
     */
    userOff(ts) {
      this.held = 0;
      this.lastTransitionAt = ts;
      return this.emit(0, "user-off", "user-off");
    }
    /**
     * [Ajout du portage — moteur fidèle 0.2.0] Remplace les doubles seuils en gardant
     * l'état. Lève MECH-LEVEL-001 si les invariants ne tiennent pas (rien n'est modifié).
     */
    setThresholds(enter, exit) {
      const next = validateLevelConfig({ ...this.cfg, enter, exit });
      this.cfg = next;
    }
    get level() {
      return this.applied;
    }
    get config() {
      return { ...this.cfg };
    }
  };

  // src/mechanisms/learning.ts
  var ControlledAdjuster = class {
    constructor(cfg) {
      __publicField(this, "offset", 0);
      __publicField(this, "log", []);
      __publicField(this, "closed", false);
      __publicField(this, "maxOffset");
      __publicField(this, "rule");
      if (!cfg || typeof cfg.rule !== "function" || typeof cfg.maxOffset !== "number" || !Number.isFinite(cfg.maxOffset) || cfg.maxOffset <= 0 || cfg.maxOffset > 0.5) {
        throw new Error("MECH-LEARN-001: explicit maxOffset in (0, 0.5] and a rule are required (owner decision D-B7)");
      }
      this.maxOffset = cfg.maxOffset;
      this.rule = cfg.rule;
    }
    /** Apply the current offset to a base configuration (all thresholds shifted together). */
    adjusted(base) {
      const shift = (xs) => xs.map((x) => Math.round((x + this.offset) * 1e6) / 1e6);
      return validateLevelConfig({ ...base, enter: shift(base.enter), exit: shift(base.exit) });
    }
    feedback(fb, base) {
      if (this.closed) throw new Error("MECH-LEARN-002: adjuster closed");
      if (!fb || fb.kind !== "revert" && fb.kind !== "accept" || !Number.isFinite(fb.ts)) throw new Error("MECH-LEARN-003: only explicit feedback events are accepted");
      const before = this.offset;
      const delta = this.rule(fb, before);
      if (typeof delta !== "number" || !Number.isFinite(delta)) throw new Error("MECH-LEARN-004: rule must return a finite number");
      const after = Math.max(-this.maxOffset, Math.min(this.maxOffset, Math.round((before + delta) * 1e6) / 1e6));
      let rec;
      try {
        this.offset = after;
        this.adjusted(base);
        rec = { ts: fb.ts, kind: fb.kind, before, after, applied: after !== before };
      } catch {
        this.offset = before;
        rec = { ts: fb.ts, kind: fb.kind, before, after: before, applied: false, reason: "invariants" };
      }
      this.log.push(rec);
      return rec;
    }
    /** Undo the last applied adjustment (reversibility). */
    undo() {
      for (let i = this.log.length - 1; i >= 0; i--) {
        const r = this.log[i];
        if (r.applied) {
          this.offset = r.before;
          this.log.push({ ts: r.ts, kind: r.kind, before: r.after, after: r.before, applied: true, reason: "undo" });
          return;
        }
      }
    }
    get currentOffset() {
      return this.offset;
    }
    history() {
      return this.log.map((r) => ({ ...r }));
    }
    /** End of session: nothing is kept. */
    close() {
      this.closed = true;
      this.offset = 0;
      this.log = [];
    }
  };

  // src/mechanisms/latency.ts
  var LatencyMonitor = class _LatencyMonitor {
    constructor(capacity = 1e4) {
      __publicField(this, "capacity", capacity);
      __publicField(this, "samples", []);
      if (!Number.isSafeInteger(capacity) || capacity < 1) throw new Error("MECH-LAT-001: capacity must be a positive integer");
    }
    record(ms) {
      if (!Number.isFinite(ms) || ms < 0) throw new Error("MECH-LAT-002: latency must be a finite, non-negative number");
      this.samples.push(ms);
      if (this.samples.length > this.capacity) this.samples.shift();
    }
    /** Nearest-rank percentile. */
    static percentile(sorted, p) {
      if (sorted.length === 0) return NaN;
      const rank = Math.max(1, Math.ceil(p / 100 * sorted.length));
      return sorted[rank - 1];
    }
    report(budgetMs) {
      const s = [...this.samples].sort((a, b) => a - b);
      const r = { n: s.length, p50: _LatencyMonitor.percentile(s, 50), p95: _LatencyMonitor.percentile(s, 95), max: s.length ? s[s.length - 1] : NaN };
      if (budgetMs !== void 0) {
        if (!Number.isFinite(budgetMs) || budgetMs <= 0) throw new Error("MECH-LAT-003: budget must be a positive number");
        r.budgetMs = budgetMs;
        r.withinBudget = s.length > 0 && r.p95 < budgetMs;
      }
      return r;
    }
  };

  // src/fidele/acquisition.ts
  var SignalRegistry = class {
    constructor(specs) {
      __publicField(this, "specs");
      this.specs = new Map(specs.map((s) => [`${s.modality}:${s.name}`, s]));
    }
    get(key) {
      return this.specs.get(key);
    }
    keys() {
      return [...this.specs.keys()].sort();
    }
  };
  var isObj = (x) => typeof x === "object" && x !== null;
  function acquireSamples(input, registry) {
    if (!isObj(input) || !Array.isArray(input.signals)) {
      throw new Error("EFX-ACQ-001: input must be { ts_ms, signals[] }");
    }
    const batchTs = input.ts_ms;
    const batchTsOk = Number.isSafeInteger(batchTs) && batchTs > 0;
    const accepted = [];
    const rejected = [];
    for (const s of input.signals) {
      if (!isObj(s)) {
        rejected.push({ key: "<non-object>", ts_ms: null, reason: "malformed", value: null, detail: "sample is not an object" });
        continue;
      }
      const key = `${String(s["modality"])}:${String(s["name"])}`;
      const ts = s["ts_ms"] === void 0 ? batchTs : s["ts_ms"];
      if (!(typeof ts === "number" && Number.isSafeInteger(ts) && ts > 0)) {
        rejected.push({ key, ts_ms: null, reason: "invalid-timestamp", value: null, detail: `ts_ms must be a positive integer (sample or batch)${batchTsOk ? "" : "; batch ts_ms invalid"}` });
        continue;
      }
      const spec = registry.get(key);
      if (!spec) {
        rejected.push({ key, ts_ms: ts, reason: "unknown-signal", value: typeof s["value"] === "number" ? s["value"] : null, detail: "signal not declared in the registry" });
        continue;
      }
      const v = s["value"];
      if (typeof v !== "number" || !Number.isFinite(v)) {
        rejected.push({ key, ts_ms: ts, reason: "non-finite", value: null, detail: "value must be a finite number" });
        continue;
      }
      const [lo, hi] = spec.physical;
      if (v < lo || v > hi) {
        rejected.push({ key, ts_ms: ts, reason: "out-of-physical-range", value: v, detail: `outside physical range [${lo}, ${hi}] ${spec.unit}` });
        continue;
      }
      const c = s["confidence"] === void 0 ? 1 : s["confidence"];
      if (typeof c !== "number" || !Number.isFinite(c) || c < 0 || c > 1) {
        rejected.push({ key, ts_ms: ts, reason: "invalid-confidence", value: v, detail: "confidence must be in [0, 1]" });
        continue;
      }
      accepted.push({ key, modality: spec.modality, feature: spec.feature, ts_ms: ts, raw: v, declaredConfidence: c });
    }
    return { accepted, rejected };
  }

  // src/fidele/preprocessing.ts
  var clamp01 = (x) => x < 0 ? 0 : x > 1 ? 1 : x;
  function normalizeValue(spec, raw, baseline = null) {
    var _a;
    const [lo, hi] = (_a = spec.normRange) != null ? _a : spec.physical;
    if (baseline !== null) {
      return clamp01(spec.direction * (raw - baseline) / (hi - lo));
    }
    const n = clamp01((raw - lo) / (hi - lo));
    return spec.direction === 1 ? n : 1 - n;
  }
  function median(xs) {
    const s = [...xs].sort((a, b) => a - b);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function hampel(values, k, minSamples) {
    if (values.length < minSamples) return { filtered: [...values], outliers: 0 };
    const med = median(values);
    const mad = median(values.map((v) => Math.abs(v - med)));
    if (mad === 0) return { filtered: [...values], outliers: 0 };
    const lim = k * 1.4826 * mad;
    let outliers = 0;
    const filtered = values.map((v) => {
      if (Math.abs(v - med) > lim) {
        outliers++;
        return med;
      }
      return v;
    });
    return { filtered, outliers };
  }
  var Preprocessor2 = class {
    constructor(profile, registry) {
      __publicField(this, "profile", profile);
      __publicField(this, "registry", registry);
      __publicField(this, "buffers", /* @__PURE__ */ new Map());
    }
    ingest(accepted, rejected) {
      for (const s of accepted) {
        const b = this.buffer(s.key);
        if (!b) continue;
        const arr = b.samples;
        let i = arr.length;
        while (i > 0 && arr[i - 1].ts_ms > s.ts_ms) i--;
        if (i > 0 && arr[i - 1].ts_ms === s.ts_ms) arr[i - 1] = s;
        else arr.splice(i, 0, s);
        b.everSeen = true;
        if (b.baseline === null && this.profile.preprocessing.normalization === "session-baseline") {
          b.baselineAcc.push(s.raw);
          if (b.baselineAcc.length >= this.profile.preprocessing.baselineSamples) {
            b.baseline = b.baselineAcc.reduce((x, y) => x + y, 0) / b.baselineAcc.length;
          }
        }
      }
      for (const r of rejected) {
        if (r.reason === "out-of-physical-range" && r.ts_ms !== null) {
          const b = this.buffer(r.key);
          if (b) b.artefactTs.push(r.ts_ms);
        }
      }
    }
    buffer(key) {
      let b = this.buffers.get(key);
      if (!b) {
        const spec = this.registry.get(key);
        if (!spec) return void 0;
        b = { spec, samples: [], artefactTs: [], baselineAcc: [], baseline: null, ema: null, everSeen: false };
        this.buffers.set(key, b);
      }
      return b;
    }
    /** Clés vues au moins une fois dans la session (triées). */
    seenKeys() {
      return [...this.buffers.entries()].filter(([, b]) => b.everSeen).map(([k]) => k).sort();
    }
    /** Calcule l'état aligné de chaque signal connu à l'instant t, puis élague. */
    alignAt(t) {
      var _a;
      const pp = this.profile.preprocessing;
      const W = pp.W_ms;
      const out = [];
      for (const key of [...this.buffers.keys()].sort()) {
        const b = this.buffers.get(key);
        const spec = b.spec;
        const hz = (_a = spec.expectedHz) != null ? _a : this.profile.acquisition.F_hz;
        const period = 1e3 / hz;
        const holdLimit = Math.max(pp.maxAgeMs, 2 * period);
        const inWin = b.samples.filter((s) => s.ts_ms >= t - W && s.ts_ms <= t);
        const artefactsRange = b.artefactTs.filter((x) => x >= t - W && x <= t).length;
        const baseline = pp.normalization === "session-baseline" ? b.baseline : null;
        let aggregated = null;
        let held = false;
        let ageMs = null;
        let lastRaw = null;
        let outliers = 0;
        let declared = 0;
        let nUsed = 0;
        if (inWin.length > 0) {
          const norm = inWin.map((s) => normalizeValue(spec, s.raw, baseline));
          const h = hampel(norm, pp.hampelK, pp.hampelMinSamples);
          outliers = h.outliers;
          const sc = inWin.reduce((x, s) => x + s.declaredConfidence, 0);
          aggregated = sc > 0 ? h.filtered.reduce((x, v, i) => x + v * inWin[i].declaredConfidence, 0) / sc : h.filtered.reduce((x, y) => x + y, 0) / h.filtered.length;
          const last = inWin[inWin.length - 1];
          ageMs = t - last.ts_ms;
          lastRaw = last.raw;
          declared = last.declaredConfidence;
          nUsed = inWin.length;
        } else {
          let last;
          for (let i = b.samples.length - 1; i >= 0; i--) if (b.samples[i].ts_ms <= t) {
            last = b.samples[i];
            break;
          }
          if (last && t - last.ts_ms <= holdLimit) {
            aggregated = normalizeValue(spec, last.raw, baseline);
            held = true;
            ageMs = t - last.ts_ms;
            lastRaw = last.raw;
            declared = last.declaredConfidence;
            nUsed = 1;
          }
        }
        const present = aggregated !== null;
        let smoothed = null;
        if (present) {
          b.ema = b.ema === null ? aggregated : pp.alpha * aggregated + (1 - pp.alpha) * b.ema;
          smoothed = b.ema;
        } else {
          b.ema = null;
        }
        let freshness = 0;
        if (ageMs !== null) freshness = ageMs <= period ? 1 : clamp01(1 - (ageMs - period) / (holdLimit - period));
        const expectedN = Math.max(1, hz * W / 1e3);
        const coverage = present ? Math.min(1, nUsed / expectedN) : 0;
        const totalForQuality = inWin.length + artefactsRange;
        const artefacts = outliers + artefactsRange;
        const quality = totalForQuality === 0 ? present ? 1 : 0 : clamp01(1 - artefacts / totalForQuality);
        const signal = present ? declared * freshness * coverage * quality : 0;
        const measuredHz = inWin.length / (W / 1e3);
        out.push({
          key,
          modality: spec.modality,
          feature: spec.feature,
          unit: spec.unit,
          lastRaw,
          nWindow: inWin.length,
          held,
          ageMs,
          aggregated,
          smoothed,
          artefacts,
          measuredHz,
          expectedHz: hz,
          rateOk: measuredHz >= hz,
          baseline,
          confidence: { declared, freshness, coverage, quality, signal },
          present
        });
        const keep = t - Math.max(W, holdLimit);
        b.samples = b.samples.filter((s) => s.ts_ms >= keep);
        b.artefactTs = b.artefactTs.filter((x) => x >= keep);
      }
      return out;
    }
    reset() {
      this.buffers.clear();
    }
  };

  // src/module-2-preprocessing/index.ts
  function keyOf(modality, name) {
    return `${modality}:${name}`;
  }

  // src/module-3-cognitive/csp.ts
  var AXIS_WEIGHTS = Object.freeze({
    stress: Object.freeze({
      [keyOf("bio", "heart_rate_norm")]: 0.3,
      [keyOf("bio", "gsr_norm")]: 0.25,
      [keyOf("bio", "respiration_norm")]: 0.15,
      [keyOf("ui", "error_rate")]: 0.15,
      [keyOf("ui", "input_hesitation")]: 0.05,
      [keyOf("context", "task_load")]: 0.05,
      [keyOf("context", "time_pressure")]: 0.05
    }),
    fatigue: Object.freeze({
      [keyOf("bio", "eye_blink_rate")]: 0.25,
      [keyOf("bio", "hrv_norm")]: 0.2,
      [keyOf("ui", "input_hesitation")]: 0.15,
      [keyOf("ui", "dwell_time")]: 0.15,
      [keyOf("bio", "respiration_norm")]: 0.1,
      [keyOf("context", "task_load")]: 0.1,
      [keyOf("ui", "scroll_velocity")]: 0.05
    })
  });
  function focusFromAxes(stress, fatigue) {
    return clamp012(1 - 0.55 * stress - 0.45 * fatigue);
  }
  function clamp012(x) {
    if (!Number.isFinite(x)) return 0;
    if (x < 0) return 0;
    if (x > 1) return 1;
    return x;
  }
  function _checkWeights() {
    for (const [axis, weights] of Object.entries(AXIS_WEIGHTS)) {
      let sum = 0;
      for (const v of Object.values(weights)) sum += v;
      if (Math.abs(sum - 1) > 1e-9) {
        throw new Error(
          `csp.ts: weights for axis "${axis}" sum to ${sum}, expected 1.0`
        );
      }
    }
  }
  _checkWeights();

  // src/module-3-cognitive/index.ts
  function scoreFromAxes(stress, focus, fatigue) {
    const raw = 0.45 * stress + 0.3 * fatigue + 0.25 * (1 - focus);
    const coherence = 1 - Math.abs(stress - fatigue);
    return clamp013(raw * (0.85 + 0.15 * coherence));
  }
  function clamp013(x) {
    if (!Number.isFinite(x)) return 0;
    if (x < 0) return 0;
    if (x > 1) return 1;
    return x;
  }

  // src/mechanisms/fusion.ts
  var in012 = (x) => typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= 1;
  function confidenceWeightedFusion(contributions) {
    const seen = /* @__PURE__ */ new Set();
    let num = 0;
    let den = 0;
    const raw = [];
    for (const c of contributions) {
      if (!c || typeof c.key !== "string" || seen.has(c.key)) throw new Error("MECH-FUSION-001: contributions need unique keys");
      if (!in012(c.value) || !in012(c.confidence) || typeof c.weight !== "number" || !Number.isFinite(c.weight) || c.weight < 0) {
        throw new Error("MECH-FUSION-002: value and confidence in [0, 1], weight finite and >= 0");
      }
      seen.add(c.key);
      const w = c.weight * c.confidence;
      num += w * c.value;
      den += w;
      raw.push([c.key, w]);
    }
    if (den === 0) return { abstained: true, reason: "no-confident-contribution" };
    const effectiveWeights = {};
    for (const [k, w] of raw.sort((a, b) => a[0] < b[0] ? -1 : 1)) effectiveWeights[k] = w / den;
    return { abstained: false, value: Math.min(1, Math.max(0, num / den)), effectiveWeights };
  }

  // src/fidele/cognitive.ts
  var S_AXIS_SHARE = Object.freeze({ stress: 0.45 + 0.25 * 0.55, fatigue: 0.3 + 0.25 * 0.45 });
  function fusionWeight(feature) {
    var _a, _b;
    const ws = (_a = AXIS_WEIGHTS.stress[feature]) != null ? _a : 0;
    const wf = (_b = AXIS_WEIGHTS.fatigue[feature]) != null ? _b : 0;
    return S_AXIS_SHARE.stress * ws + S_AXIS_SHARE.fatigue * wf;
  }
  function resolveFeatures(states, expectedKeys) {
    var _a;
    const byFeature = /* @__PURE__ */ new Map();
    for (const s of states) {
      const arr = (_a = byFeature.get(s.feature)) != null ? _a : [];
      arr.push(s);
      byFeature.set(s.feature, arr);
    }
    const out = [];
    for (const feature of [...byFeature.keys()].sort()) {
      const arr = byFeature.get(feature);
      const present = arr.filter((s) => s.present).sort((a, b) => a.ageMs - b.ageMs || (a.key < b.key ? -1 : 1));
      const chosen = present[0];
      out.push({
        feature,
        modality: arr[0].modality,
        sourceKey: chosen ? chosen.key : null,
        superseded: present.slice(1).map((s) => s.key),
        value: chosen ? chosen.smoothed : null,
        confidence: chosen ? chosen.confidence.signal : 0,
        fusionWeight: fusionWeight(feature),
        expected: arr.some((s) => expectedKeys.has(s.key))
      });
    }
    return out;
  }
  function sensorConfidence(features) {
    const mods = ["bio", "context", "ui"];
    let total = 0;
    let eff = 0;
    const modalities = [];
    for (const m of mods) {
      const fs = features.filter((f) => f.modality === m && f.expected && f.fusionWeight > 0);
      const g = fs.reduce((x, f) => x + f.fusionWeight, 0);
      const gc = fs.reduce((x, f) => x + f.fusionWeight * f.confidence, 0);
      total += g;
      eff += gc;
      if (features.some((f) => f.modality === m)) {
        modalities.push({ modality: m, confidence: g > 0 ? gc / g : null, effectiveWeight: gc, useful: gc > 0 });
      }
    }
    return { Cs: total > 0 ? eff / total : 0, totalWeight: total, effectiveWeight: eff, modalities, usefulModalities: modalities.filter((x) => x.useful).length };
  }
  function combine(Srules, modelScore, modelConfidence, modelWeight) {
    if (modelScore === null || modelConfidence === null) return { S: Srules, lambda: 0 };
    const lambda = Math.max(0, Math.min(1, modelWeight * modelConfidence));
    return { S: Math.max(0, Math.min(1, (1 - lambda) * Srules + lambda * modelScore)), lambda };
  }
  function evaluateFidele(t, features, model, modelWeight = 0) {
    var _a, _b, _c, _d;
    const avail = features.filter((f) => f.value !== null && f.sourceKey !== null);
    const fuse = (axis) => {
      const table = AXIS_WEIGHTS[axis];
      const contribs = avail.filter((f) => {
        var _a2;
        return ((_a2 = table[f.feature]) != null ? _a2 : 0) > 0;
      }).map((f) => ({ key: f.feature, value: f.value, weight: table[f.feature], confidence: f.confidence }));
      return confidenceWeightedFusion(contribs);
    };
    const fs = fuse("stress");
    const ff = fuse("fatigue");
    const axisUnavailable = [];
    if (fs.abstained) axisUnavailable.push("stress");
    if (ff.abstained) axisUnavailable.push("fatigue");
    const contributions = [];
    for (const f of avail) {
      const ws = (_a = AXIS_WEIGHTS.stress[f.feature]) != null ? _a : 0;
      const wf = (_b = AXIS_WEIGHTS.fatigue[f.feature]) != null ? _b : 0;
      const effS = !fs.abstained ? (_c = fs.effectiveWeights[f.feature]) != null ? _c : 0 : 0;
      const effF = !ff.abstained ? (_d = ff.effectiveWeights[f.feature]) != null ? _d : 0 : 0;
      contributions.push({
        feature: f.feature,
        sourceKey: f.sourceKey,
        value: f.value,
        confidence: f.confidence,
        stress: ws > 0 ? { weight: ws, effectiveWeight: effS, contribution: f.value * ws * f.confidence } : null,
        fatigue: wf > 0 ? { weight: wf, effectiveWeight: effF, contribution: f.value * wf * f.confidence } : null,
        shareOfRawS: S_AXIS_SHARE.stress * effS * f.value + S_AXIS_SHARE.fatigue * effF * f.value
      });
    }
    if (fs.abstained || ff.abstained) {
      return { csp: null, axisUnavailable, Srules: null, rawS: null, model: null, S: null, contributions };
    }
    const stress = fs.value;
    const fatigue = ff.value;
    const focus = focusFromAxes(stress, fatigue);
    const Srules = scoreFromAxes(stress, focus, fatigue);
    const rawS = 0.45 * stress + 0.3 * fatigue + 0.25 * (1 - focus);
    const csp = { profile: "CSP-Core", ts_ms: t, axes: { stress, focus, fatigue } };
    let modelOut = null;
    let S = Srules;
    if (model) {
      const input = { t, features: Object.fromEntries(avail.map((f) => [f.feature, { value: f.value, confidence: f.confidence }])), axes: { stress, focus, fatigue } };
      const p = model.predict(input);
      const ok = p !== null && Number.isFinite(p.score) && Number.isFinite(p.confidence) && p.score >= 0 && p.score <= 1 && p.confidence >= 0 && p.confidence <= 1;
      const c = combine(Srules, ok ? p.score : null, ok ? p.confidence : null, modelWeight);
      S = c.S;
      modelOut = { id: model.id, kind: model.kind, label: model.label, score: ok ? p.score : null, confidence: ok ? p.confidence : null, lambda: c.lambda };
    }
    return { csp, axisUnavailable, Srules, rawS, model: modelOut, S, contributions };
  }

  // src/module-5-adaptation/envelope.ts
  var DEFAULT_ENVELOPE = Object.freeze({
    maxActions: 8
  });
  function applyEnvelope(actions, envelope = DEFAULT_ENVELOPE) {
    const out = [];
    for (const a of actions) {
      if (typeof a.magnitude !== "number" || !Number.isFinite(a.magnitude)) {
        continue;
      }
      const magnitude = clamp014(a.magnitude);
      out.push({
        channel: a.channel,
        kind: a.kind,
        magnitude,
        meta: a.meta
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
  function clamp014(x) {
    if (x < 0) return 0;
    if (x > 1) return 1;
    return x;
  }

  // src/fidele/adaptations.ts
  var AdaptationSet = class {
    constructor(profile) {
      __publicField(this, "profile", profile);
      __publicField(this, "active", []);
      __publicField(this, "lastTriggered", /* @__PURE__ */ new Map());
    }
    /** Ajoute les adaptations du niveau `level`. */
    enter(level, variant, t, seq, episodeId) {
      const specs = this.profile.adaptations.table[level].adaptations[variant];
      const applied = [];
      const skipped = [];
      for (const s of specs) {
        const last = this.lastTriggered.get(s.intent);
        if (this.profile.adaptations.cooldownMs > 0 && last !== void 0 && t - last < this.profile.adaptations.cooldownMs) {
          skipped.push({ intent: s.intent, reason: "cooldown" });
          continue;
        }
        this.lastTriggered.set(s.intent, t);
        const a = {
          id: `L${level}:${s.intent}#${seq}`,
          intent: s.intent,
          channel: s.channel,
          kind: s.kind,
          magnitude: s.magnitude,
          label: s.label,
          triggerLevel: level,
          variant,
          appliedAt: t,
          expiresAt: s.maxDurationMs > 0 ? t + s.maxDurationMs : null,
          episodeId
        };
        this.active.push(a);
        applied.push(a);
      }
      return { applied, skipped };
    }
    /** Retire les adaptations dont le niveau déclencheur est > `level`. */
    rollbackAbove(level, cause, t) {
      return this.remove((a) => a.triggerLevel > level, cause, t);
    }
    /** Minuteries : retire les adaptations arrivées à échéance (expiresAt ≤ t). */
    expire(t) {
      return this.remove((a) => a.expiresAt !== null && a.expiresAt <= t, "max-duration", t);
    }
    /** Rollback fondé sur l'effet : retire les adaptations encore actives d'un épisode. */
    rollbackEpisode(episodeId, t) {
      return this.remove((a) => a.episodeId === episodeId, "effect-negative", t);
    }
    remove(pred, cause, t) {
      const out = [];
      this.active = this.active.filter((a) => {
        if (!pred(a)) return true;
        out.push({ id: a.id, intent: a.intent, triggerLevel: a.triggerLevel, cause, at: t });
        return false;
      });
      return out;
    }
    list() {
      return this.active.map((a) => ({ ...a }));
    }
    /** Actions bornées (enveloppe 0.1.0 : magnitude [0,1], tri, maxActions). */
    actions() {
      return applyEnvelope(
        this.active.map((a) => ({ channel: a.channel, kind: a.kind, magnitude: a.magnitude, meta: { intent: a.intent, id: a.id, triggerLevel: a.triggerLevel } })),
        { maxActions: this.profile.adaptations.maxActions }
      );
    }
    clear() {
      this.active = [];
      this.lastTriggered.clear();
    }
  };

  // src/fidele/feedback.ts
  var OUTCOME_KINDS = ["error", "hesitation", "task-success", "task-failure", "helped", "not-helped"];
  var NEG = /* @__PURE__ */ new Set(["error", "hesitation", "task-failure"]);
  var OutcomeLog = class {
    constructor(cfg, capacity = 1e4) {
      __publicField(this, "cfg", cfg);
      __publicField(this, "capacity", capacity);
      __publicField(this, "outcomes", []);
      __publicField(this, "episodes", []);
      __publicField(this, "votes", []);
      __publicField(this, "n", 0);
    }
    report(o) {
      if (!o || !OUTCOME_KINDS.includes(o.kind) || !Number.isSafeInteger(o.ts_ms) || o.ts_ms <= 0) {
        throw new Error("EFX-FB-001: outcome must be { ts_ms: positive integer, kind: " + OUTCOME_KINDS.join("|") + " }");
      }
      this.outcomes.push({ ts_ms: o.ts_ms, kind: o.kind });
      if (this.outcomes.length > this.capacity) this.outcomes.shift();
    }
    openEpisode(level, t) {
      const e = { id: `ep-${++this.n}`, level, openedAt: t, status: "open", evaluation: null };
      this.episodes.push(e);
      return e;
    }
    /** Avis explicite attribué à un épisode (choisi par le moteur : adaptations affichées). */
    vote(episodeId, kind, ts_ms) {
      this.votes.push({ episodeId, kind, ts_ms });
    }
    /**
     * Évalue : (1) les épisodes ayant reçu un avis explicite (même déjà évalués par la
     * mesure : réévaluation tracée) ; (2) les épisodes ouverts dont la fenêtre E est écoulée.
     */
    evaluateDue(t) {
      const E = this.cfg.evaluationWindowMs;
      const out = [];
      const due = this.votes.filter((v) => v.ts_ms <= t);
      this.votes = this.votes.filter((v) => v.ts_ms > t);
      for (const e of this.episodes) {
        const mine = due.filter((v) => v.episodeId === e.id);
        const before = this.outcomes.filter((o) => o.ts_ms >= e.openedAt - E && o.ts_ms < e.openedAt);
        const after = this.outcomes.filter((o) => o.ts_ms >= e.openedAt && o.ts_ms <= Math.min(t, e.openedAt + E));
        if (mine.length > 0) {
          const helped = mine.filter((v) => v.kind === "helped").length;
          const notHelped = mine.length - helped;
          if (helped !== notHelped) {
            const ev2 = this.judge(e, t, before, after, { helped, notHelped });
            e.status = "evaluated";
            e.evaluation = ev2;
            out.push(ev2);
            continue;
          }
        }
        if (e.status !== "open" || t < e.openedAt + E) continue;
        const ev = this.judge(e, t, before, after, null);
        e.status = "evaluated";
        e.evaluation = ev;
        out.push(ev);
      }
      return out;
    }
    judge(e, t, before, after, votes) {
      const E = this.cfg.evaluationWindowMs;
      const negB = before.filter((o) => NEG.has(o.kind)).length;
      const negA = after.filter((o) => NEG.has(o.kind)).length;
      const posB = before.filter((o) => o.kind === "task-success").length;
      const posA = after.filter((o) => o.kind === "task-success").length;
      const helped = votes ? votes.helped : 0;
      const notHelped = votes ? votes.notHelped : 0;
      const afterSpan = Math.max(1, Math.min(t, e.openedAt + E) - e.openedAt);
      const rB = negB / (E / 6e4);
      const rA = negA / (afterSpan / 6e4);
      let verdict;
      let source;
      if (votes) {
        source = "explicit";
        verdict = notHelped > helped ? "harmful" : "effective";
      } else if (negB + negA < this.cfg.minEvents) {
        source = "none";
        verdict = "insufficient-data";
      } else {
        source = "measured";
        const m = this.cfg.margin;
        if (rA <= rB * (1 - m) && rA < rB) verdict = "effective";
        else if (rA >= rB * (1 + m) && rA > rB) verdict = "harmful";
        else verdict = "ineffective";
      }
      return {
        episodeId: e.id,
        level: e.level,
        at: t,
        source,
        before: { negatives: negB, positives: posB, ratePerMin: rB },
        after: { negatives: negA, positives: posA, ratePerMin: rA, helped, notHelped },
        verdict
      };
    }
    /**
     * Tous les épisodes. Un épisode reste ouvert même si ses adaptations ont été
     * retirées entre-temps : la fenêtre « après » est mesurée jusqu'au bout.
     */
    list() {
      return this.episodes.map((e) => ({ ...e }));
    }
    outcomesCount() {
      const r = Object.fromEntries(OUTCOME_KINDS.map((k) => [k, 0]));
      for (const o of this.outcomes) r[o.kind]++;
      return r;
    }
    clear() {
      this.outcomes = [];
      this.episodes = [];
      this.votes = [];
    }
  };

  // src/mechanisms/profiles.ts
  var LOV_2025_08_13_THRESHOLDS = Object.freeze({
    enter: Object.freeze([0.35, 0.6, 0.8]),
    exit: Object.freeze([0.3, 0.55, 0.75])
  });
  var LOV_2025_11_11_MIN_DURATION_MS = 2e3;

  // src/fidele/profile.ts
  var NORM = (modality, name, description, expectedHz) => ({
    modality,
    name,
    unit: "norm",
    physical: [0, 1],
    direction: 1,
    feature: `${modality}:${name}`,
    description,
    ...expectedHz !== void 0 ? { expectedHz } : {}
  });
  var DEMO_REGISTRY = Object.freeze([
    // --- bruts, unités physiques
    { modality: "bio", name: "heart_rate_bpm", unit: "bpm", physical: [25, 250], normRange: [50, 150], direction: 1, feature: "bio:heart_rate_norm", description: "fr\xE9quence cardiaque" },
    { modality: "bio", name: "hrv_rmssd_ms", unit: "ms", physical: [1, 300], normRange: [10, 100], direction: -1, feature: "bio:hrv_norm", description: "variabilit\xE9 cardiaque RMSSD (basse = charge)" },
    { modality: "bio", name: "gsr_us", unit: "\xB5S", physical: [0, 100], normRange: [0.5, 20], direction: 1, feature: "bio:gsr_norm", description: "conductance cutan\xE9e" },
    { modality: "bio", name: "respiration_rpm", unit: "resp/min", physical: [3, 70], normRange: [8, 30], direction: 1, feature: "bio:respiration_norm", description: "fr\xE9quence respiratoire" },
    { modality: "bio", name: "eye_blink_per_min", unit: "clignements/min", physical: [0, 120], normRange: [5, 40], direction: 1, feature: "bio:eye_blink_rate", description: "clignements (suivi oculaire)" },
    { modality: "ui", name: "input_hesitation_ms", unit: "ms", physical: [0, 6e5], normRange: [200, 4e3], direction: 1, feature: "ui:input_hesitation", description: "pause avant saisie" },
    { modality: "ui", name: "dwell_time_s", unit: "s", physical: [0, 3600], normRange: [1, 30], direction: 1, feature: "ui:dwell_time", description: "temps pass\xE9 sur l'\xE9tape" },
    { modality: "ui", name: "scroll_velocity_px_s", unit: "px/s", physical: [0, 5e4], normRange: [0, 3e3], direction: 1, feature: "ui:scroll_velocity", description: "vitesse de d\xE9filement" },
    { modality: "context", name: "noise_db", unit: "dB(A)", physical: [0, 140], normRange: [30, 90], direction: 1, feature: "context:noise_level", description: "bruit ambiant (aucun poids dans les tables 0.1.0)", expectedHz: 0.2 },
    // --- noms 0.1.0 (valeurs déjà normalisées [0,1])
    NORM("ui", "click_rate", "cadence de clics normalis\xE9e (aucun poids dans les tables 0.1.0)"),
    NORM("ui", "scroll_velocity", "vitesse de d\xE9filement normalis\xE9e"),
    NORM("ui", "dwell_time", "temps pass\xE9 normalis\xE9"),
    NORM("ui", "error_rate", "taux d'erreurs (erreurs / actions), ratio [0,1]"),
    NORM("ui", "input_hesitation", "h\xE9sitation normalis\xE9e"),
    NORM("bio", "heart_rate_norm", "fr\xE9quence cardiaque normalis\xE9e"),
    NORM("bio", "hrv_norm", "VFC normalis\xE9e (sens 0.1.0 : haute = fatigue)"),
    NORM("bio", "respiration_norm", "respiration normalis\xE9e"),
    NORM("bio", "gsr_norm", "conductance normalis\xE9e"),
    NORM("bio", "eye_blink_rate", "clignements normalis\xE9s"),
    NORM("context", "task_load", "charge de t\xE2che d\xE9clar\xE9e par l'h\xF4te [0,1]", 0.2),
    NORM("context", "time_pressure", "pression temporelle d\xE9clar\xE9e par l'h\xF4te [0,1]", 0.2),
    NORM("context", "interruption_density", "densit\xE9 d'interruptions (aucun poids 0.1.0)", 0.2),
    NORM("context", "noise_level", "bruit normalis\xE9 (aucun poids 0.1.0)", 0.2)
  ]);
  var A = (intent, channel, kind, magnitude, maxDurationMs, label) => ({ intent, channel, kind, magnitude, maxDurationMs, label });
  var DEMO_LEVEL_TABLE = Object.freeze({
    1: {
      mode: { stress: "assist", fatigue: "assist" },
      adaptations: {
        stress: [A("ui.text.enlarge", "ui", "increase_font", 0.2, 0, "texte agrandi"), A("ui.contrast.increase", "ui", "increase_contrast", 0.15, 0, "contraste renforc\xE9")],
        fatigue: [A("ui.text.enlarge", "ui", "increase_font", 0.2, 0, "texte agrandi"), A("ui.contrast.increase", "ui", "increase_contrast", 0.15, 0, "contraste renforc\xE9")]
      }
    },
    2: {
      mode: { stress: "focus_stress", fatigue: "comfort_fatigue" },
      adaptations: {
        stress: [A("ui.layout.simplify", "ui", "hide_sidebar", 1, 0, "mise en page simplifi\xE9e"), A("ui.notifications.defer", "ui", "hide_notifications", 1, 0, "notifications report\xE9es")],
        fatigue: [A("ui.layout.simplify", "ui", "reduce_density", 0.3, 0, "densit\xE9 r\xE9duite"), A("ui.notifications.defer", "ui", "hide_notifications", 1, 0, "notifications report\xE9es"), A("ui.motion.reduce", "ui", "soften_rhythm", 0.4, 0, "animations ralenties")]
      }
    },
    3: {
      mode: { stress: "safety_critical", fatigue: "safety_critical" },
      adaptations: {
        stress: [A("ui.help.offer", "ui", "offer_help", 1, 8e3, "aide propos\xE9e (8 s max)")],
        fatigue: [A("ui.help.offer", "ui", "offer_help", 1, 8e3, "aide propos\xE9e (8 s max)")]
      }
    }
  });
  var DEMO_PROFILE_NON_RATIFIE = Object.freeze({
    id: "demo-non-ratifie-2026-11-14",
    ratified: false,
    notice: "VALEURS DE D\xC9MONSTRATION NON RATIFI\xC9ES \u2014 ni cliniques, ni valid\xE9es sur des personnes r\xE9elles",
    acquisition: { F_hz: 1, registry: DEMO_REGISTRY },
    preprocessing: {
      W_ms: 3e3,
      alpha: 0.4,
      // historique : moteur 0.1.0, module-2-preprocessing DEFAULT_ALPHA
      maxAgeMs: 3e3,
      hampelK: 3,
      hampelMinSamples: 5,
      normalization: "range",
      baselineSamples: 5
    },
    confidence: { minUsefulModalities: 2 },
    // rev. 1(a) : « at least two categories »
    abstention: { theta: 0.6, onAbstain: "reset-state" },
    // θ = 0,6 : valeur de démonstration (D-B1)
    levels: {
      enter: LOV_2025_08_13_THRESHOLDS.enter,
      // historique 13-08-2025
      exit: LOV_2025_08_13_THRESHOLDS.exit,
      // historique 13-08-2025
      minDurationMs: LOV_2025_11_11_MIN_DURATION_MS
      // historique 11-11-2025 (2000 ms)
    },
    adaptations: { table: DEMO_LEVEL_TABLE, cooldownMs: 0, maxActions: 8 },
    latency: { budgetMs: 50, window: 200 },
    // L = 50 ms : borne de DP-T3 (conformance L1), démonstration
    feedback: {
      evaluationWindowMs: 1e4,
      minEvents: 3,
      margin: 0.2,
      rollbackOnHarm: true,
      adjust: { enabled: true, step: 0.02, maxOffset: 0.1 }
    },
    traceCapacity: 1e4
  });
  function validateProfile(p) {
    var _a, _b;
    const bad = (m) => {
      throw new Error(`EFX-PROFILE-001: ${m}`);
    };
    if (!p || typeof p !== "object") bad("profile is required (no implicit default)");
    const pos = (x) => typeof x === "number" && Number.isFinite(x) && x > 0;
    if (!pos((_a = p.acquisition) == null ? void 0 : _a.F_hz)) bad("F_hz must be > 0");
    if (!Array.isArray(p.acquisition.registry) || p.acquisition.registry.length === 0) bad("registry must be non-empty");
    const keys = /* @__PURE__ */ new Set();
    for (const s of p.acquisition.registry) {
      const k = `${s.modality}:${s.name}`;
      if (keys.has(k)) bad(`duplicate signal ${k}`);
      keys.add(k);
      const [lo, hi] = s.physical;
      if (!(Number.isFinite(lo) && Number.isFinite(hi) && lo < hi)) bad(`${k}: physical range must be [min < max]`);
      const nr = (_b = s.normRange) != null ? _b : s.physical;
      if (!(Number.isFinite(nr[0]) && Number.isFinite(nr[1]) && nr[0] < nr[1])) bad(`${k}: normRange must be [min < max]`);
      if (s.direction !== 1 && s.direction !== -1) bad(`${k}: direction must be 1 or -1`);
      if (s.expectedHz !== void 0 && !pos(s.expectedHz)) bad(`${k}: expectedHz must be > 0`);
    }
    const pp = p.preprocessing;
    if (!Number.isSafeInteger(pp.W_ms) || pp.W_ms <= 0) bad("W_ms must be a positive integer");
    if (!(pp.alpha > 0 && pp.alpha <= 1)) bad("alpha must be in (0, 1]");
    if (!Number.isSafeInteger(pp.maxAgeMs) || pp.maxAgeMs <= 0) bad("maxAgeMs must be a positive integer");
    if (!pos(pp.hampelK) || !Number.isSafeInteger(pp.hampelMinSamples) || pp.hampelMinSamples < 3) bad("hampelK > 0 and hampelMinSamples \u2265 3");
    if (pp.normalization !== "range" && pp.normalization !== "session-baseline") bad("normalization must be 'range' or 'session-baseline'");
    if (!Number.isSafeInteger(pp.baselineSamples) || pp.baselineSamples < 1) bad("baselineSamples \u2265 1");
    if (!Number.isSafeInteger(p.confidence.minUsefulModalities) || p.confidence.minUsefulModalities < 1) bad("minUsefulModalities \u2265 1");
    if (!(p.abstention.theta > 0 && p.abstention.theta <= 1)) bad("theta must be in (0, 1]");
    if (!["reset-state", "hold-state", "freeze"].includes(p.abstention.onAbstain)) bad("onAbstain must be reset-state | hold-state | freeze");
    if (!pos(p.latency.budgetMs) || !Number.isSafeInteger(p.latency.window) || p.latency.window < 1) bad("latency budget > 0 and window \u2265 1");
    const f = p.feedback;
    if (!Number.isSafeInteger(f.evaluationWindowMs) || f.evaluationWindowMs <= 0) bad("evaluationWindowMs > 0");
    if (!(f.margin >= 0 && f.margin < 1)) bad("margin in [0, 1)");
    if (f.adjust.enabled && !(pos(f.adjust.step) && f.adjust.step <= f.adjust.maxOffset)) bad("adjust.step in (0, maxOffset]");
    for (const lvl of [1, 2, 3]) {
      const e = p.adaptations.table[lvl];
      if (!e) bad(`level table entry ${lvl} missing`);
      for (const v of ["stress", "fatigue"]) {
        for (const a of e.adaptations[v]) {
          if (!(a.magnitude >= 0 && a.magnitude <= 1)) bad(`${a.intent}: magnitude in [0,1]`);
          if (!Number.isSafeInteger(a.maxDurationMs) || a.maxDurationMs < 0) bad(`${a.intent}: maxDurationMs \u2265 0`);
        }
      }
    }
    if (!Number.isSafeInteger(p.adaptations.cooldownMs) || p.adaptations.cooldownMs < 0) bad("cooldownMs \u2265 0");
    return p;
  }

  // src/fidele/engine.ts
  var ENGINE_VERSION = "0.2.0-fidele";
  var r6 = (x) => x === null || x === void 0 || !Number.isFinite(x) ? null : Math.round(x * 1e6) / 1e6;
  var defaultLatencyClock = () => typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : Date.now();
  var EfxEngine = class {
    constructor(opts) {
      __publicField(this, "profile");
      __publicField(this, "registry");
      __publicField(this, "pre");
      __publicField(this, "levels");
      __publicField(this, "baseLevels");
      __publicField(this, "adapt");
      __publicField(this, "outcomes");
      __publicField(this, "adjuster");
      __publicField(this, "latency");
      __publicField(this, "latClock");
      __publicField(this, "ledger");
      __publicField(this, "model");
      __publicField(this, "modelWeight");
      __publicField(this, "variants", /* @__PURE__ */ new Map());
      __publicField(this, "traceLog", []);
      __publicField(this, "pendingRejected", []);
      __publicField(this, "seq", 0);
      __publicField(this, "lastT");
      __publicField(this, "closed", false);
      __publicField(this, "k", {
        ticks: 0,
        withAdaptation: 0,
        abst: {},
        enter: 0,
        exit: 0,
        rb: {},
        overBudget: 0,
        rejected: {}
      });
      var _a, _b, _c;
      if (!opts || !opts.profile) throw new Error("EFX-PROFILE-001: profile is required (no implicit default; see DEMO_PROFILE_NON_RATIFIE)");
      this.profile = validateProfile(opts.profile);
      const clock = (_a = opts.clock) != null ? _a : new RealClock();
      const startedAt = clock.now();
      this.lastT = startedAt;
      this.registry = new SignalRegistry(this.profile.acquisition.registry);
      this.pre = new Preprocessor2(this.profile, this.registry);
      this.baseLevels = {
        enter: this.profile.levels.enter,
        exit: this.profile.levels.exit,
        minDurationMs: this.profile.levels.minDurationMs,
        // « freeze » : l'état est gelé par l'orchestrateur (aucun appel à step pendant l'abstention)
        onAbstain: this.profile.abstention.onAbstain === "freeze" ? "hold-state" : this.profile.abstention.onAbstain
      };
      this.levels = new AdaptationLevelPolicy(this.baseLevels, startedAt);
      this.adapt = new AdaptationSet(this.profile);
      this.outcomes = new OutcomeLog(this.profile.feedback);
      const adj = this.profile.feedback.adjust;
      this.adjuster = adj.enabled ? new ControlledAdjuster({ maxOffset: adj.maxOffset, rule: (fb) => fb.kind === "revert" ? adj.step : -adj.step }) : null;
      this.latency = new LatencyMonitor(this.profile.latency.window);
      this.latClock = (_b = opts.latencyClock) != null ? _b : defaultLatencyClock;
      if (opts.model) {
        if (opts.model.kind === "placeholder" && !opts.allowPlaceholderModel) {
          throw new Error("EFX-MODEL-001: placeholder (untrained) model refused outside tests (allowPlaceholderModel)");
        }
        if (!(typeof opts.modelWeight === "number" && opts.modelWeight > 0 && opts.modelWeight <= 1)) {
          throw new Error("EFX-MODEL-002: modelWeight in (0, 1] is required with a model");
        }
      }
      this.model = opts.model;
      this.modelWeight = opts.model ? opts.modelWeight : 0;
      this.ledger = (_c = opts.ledger) != null ? _c : new AuditLedger();
      this.ledger.append(Math.max(1, Math.floor(startedAt)), { kind: "BOOTSTRAP", seq: 0, mode: "normal", policyId: `engine-${ENGINE_VERSION}`, score: 0, confidence: 0, cause: `profile:${this.profile.id}` });
    }
    /** Module 1 : reçoit un lot d'échantillons horodatés. Rien n'est décidé ici. */
    push(input) {
      var _a;
      this.assertOpen();
      const rep2 = acquireSamples(input, this.registry);
      this.pre.ingest(rep2.accepted, rep2.rejected);
      this.pendingRejected.push(...rep2.rejected);
      for (const r of rep2.rejected) this.k.rejected[r.reason] = ((_a = this.k.rejected[r.reason]) != null ? _a : 0) + 1;
      return rep2;
    }
    /** Compatibilité 0.1.0 : push(input) puis decide(input.ts_ms). */
    process(input) {
      const t0 = this.latClock();
      this.push(input);
      return this.decideAt(input.ts_ms, t0);
    }
    /** Décision à l'instant t (ms, entier, non décroissant). */
    decide(t) {
      return this.decideAt(t, this.latClock());
    }
    decideAt(t, lat0) {
      var _a, _b, _c, _d, _e, _f;
      this.assertOpen();
      if (!Number.isSafeInteger(t) || t <= 0) throw new Error("EFX-TIME-001: decision time must be a positive integer (ms)");
      if (t < this.lastT) throw new Error("EFX-TIME-002: decision time must be non-decreasing within a session");
      this.lastT = t;
      const seq = ++this.seq;
      const rejected = this.pendingRejected;
      this.pendingRejected = [];
      const P = this.profile;
      const states = this.pre.alignAt(t);
      const expected = new Set((_a = P.confidence.expectedSignals) != null ? _a : this.pre.seenKeys());
      const features = resolveFeatures(states, expected);
      const sc = sensorConfidence(features);
      const cog = evaluateFidele(t, features, this.model, this.modelWeight);
      let reason = null;
      if (sc.effectiveWeight <= 0 || sc.usefulModalities < P.confidence.minUsefulModalities) reason = "no-useful-modality";
      else if (cog.S === null) reason = "axis-unavailable";
      else {
        const a = checkConfidence(sc.Cs, { theta: P.abstention.theta });
        if (a.abstain) reason = a.reason === "confidence-below-theta" ? "sensor-confidence-below-theta" : "confidence-invalid";
      }
      const abstained = reason !== null;
      const removed = [];
      removed.push(...this.adapt.expire(t));
      const evaluations = this.outcomes.evaluateDue(t);
      const adjustments = [];
      for (const ev of evaluations) {
        if (ev.verdict === "harmful") {
          if (P.feedback.rollbackOnHarm) removed.push(...this.adapt.rollbackEpisode(ev.episodeId, t));
          const a = this.adjust("revert", t, `${ev.episodeId}:harmful`);
          if (a) adjustments.push(a);
        } else if (ev.verdict === "effective") {
          const a = this.adjust("accept", t, `${ev.episodeId}:effective`);
          if (a) adjustments.push(a);
        }
      }
      const prev = this.levels.level;
      let level;
      let held;
      let transition;
      if (abstained && P.abstention.onAbstain === "freeze") {
        level = prev;
        held = prev;
        transition = "freeze";
      } else {
        const s = this.levels.step(abstained ? 0 : cog.S, t, abstained);
        level = s.level;
        held = s.heldLevel;
        transition = s.transition === "abstain" ? "abstain" : s.transition === "enter" ? "enter" : s.transition === "exit" ? "exit" : "hold";
      }
      if (level < prev) removed.push(...this.adapt.rollbackAbove(level, abstained ? "abstention" : "level-exit", t));
      const applied = [];
      const skipped = [];
      if (level > prev) {
        const variant2 = cog.csp.axes.stress >= cog.csp.axes.fatigue ? "stress" : "fatigue";
        for (let L = prev + 1; L <= level; L++) {
          const ep = this.outcomes.openEpisode(L, t);
          this.variants.set(L, variant2);
          const r = this.adapt.enter(L, variant2, t, seq, ep.id);
          applied.push(...r.applied);
          skipped.push(...r.skipped);
        }
      }
      const actions = this.adapt.actions();
      const variant = level > 0 ? (_b = this.variants.get(level)) != null ? _b : "stress" : null;
      const mode = level === 0 || variant === null ? "normal" : P.adaptations.table[level].mode[variant];
      const policyId = level === 0 ? "level-0" : `level-${level}:${variant}`;
      const ms = Math.max(0, this.latClock() - lat0);
      this.latency.record(ms);
      const rep2 = this.latency.report(P.latency.budgetMs);
      const latency = { ms, p50: rep2.p50, p95: rep2.p95, n: rep2.n, budgetMs: P.latency.budgetMs, tickOverBudget: ms > P.latency.budgetMs, p95OverBudget: !rep2.withinBudget };
      this.k.ticks++;
      if (actions.length > 0) this.k.withAdaptation++;
      if (reason) this.k.abst[reason] = ((_c = this.k.abst[reason]) != null ? _c : 0) + 1;
      if (transition === "enter") this.k.enter++;
      if (transition === "exit") this.k.exit++;
      for (const r of removed) this.k.rb[r.cause] = ((_d = this.k.rb[r.cause]) != null ? _d : 0) + 1;
      if (latency.tickOverBudget) this.k.overBudget++;
      const cfgNow = this.levels.config;
      const trace = {
        v: "efx-trace/1",
        engine: ENGINE_VERSION,
        profile: { id: P.id, ratified: P.ratified },
        seq,
        t,
        rejected: rejected.map((r) => ({ key: r.key, ts: r.ts_ms, reason: r.reason, value: r.value, detail: r.detail })),
        signals: states.map((s) => ({
          key: s.key,
          unit: s.unit,
          raw: r6(s.lastRaw),
          n: s.nWindow,
          held: s.held,
          ageMs: s.ageMs,
          baseline: r6(s.baseline),
          normalized: r6(s.aggregated),
          smoothed: r6(s.smoothed),
          artefacts: s.artefacts,
          hz: { measured: r6(s.measuredHz), expected: s.expectedHz, ok: s.rateOk },
          c: { declared: r6(s.confidence.declared), freshness: r6(s.confidence.freshness), coverage: r6(s.confidence.coverage), quality: r6(s.confidence.quality), signal: r6(s.confidence.signal) }
        })),
        features: features.map((f) => ({ feature: f.feature, source: f.sourceKey, superseded: f.superseded, value: r6(f.value), c: r6(f.confidence), g: r6(f.fusionWeight), expected: f.expected })),
        modalities: sc.modalities.map((m) => ({ modality: m.modality, c: r6(m.confidence), effectiveWeight: r6(m.effectiveWeight), useful: m.useful })),
        Cs: r6(sc.Cs),
        theta: P.abstention.theta,
        contributions: cog.contributions.map((c) => ({
          feature: c.feature,
          source: c.sourceKey,
          value: r6(c.value),
          c: r6(c.confidence),
          stress: c.stress ? { w: c.stress.weight, eff: r6(c.stress.effectiveWeight), scoreXweightXconf: r6(c.stress.contribution) } : null,
          fatigue: c.fatigue ? { w: c.fatigue.weight, eff: r6(c.fatigue.effectiveWeight), scoreXweightXconf: r6(c.fatigue.contribution) } : null,
          shareOfRawS: r6(c.shareOfRawS)
        })),
        axes: cog.csp ? { stress: r6(cog.csp.axes.stress), focus: r6(cog.csp.axes.focus), fatigue: r6(cog.csp.axes.fatigue) } : null,
        axisUnavailable: cog.axisUnavailable,
        S: { rules: r6(cog.Srules), raw: r6(cog.rawS), model: cog.model ? { id: cog.model.id, kind: cog.model.kind, label: cog.model.label, score: r6(cog.model.score), c: r6(cog.model.confidence), lambda: r6(cog.model.lambda) } : null, value: r6(cog.S) },
        abstention: { abstained, reason, onAbstain: P.abstention.onAbstain },
        level: { from: prev, to: level, held, transition, enter: [...cfgNow.enter], exit: [...cfgNow.exit], minDurationMs: cfgNow.minDurationMs },
        mode,
        policyId,
        adaptations: {
          applied: applied.map((a) => ({ id: a.id, intent: a.intent, level: a.triggerLevel, variant: a.variant, expiresAt: a.expiresAt, episode: a.episodeId })),
          skipped,
          removed: removed.map((r) => ({ id: r.id, intent: r.intent, level: r.triggerLevel, cause: r.cause })),
          active: this.adapt.list().map((a) => a.intent)
        },
        feedback: {
          evaluations: evaluations.map((e) => ({ episode: e.episodeId, level: e.level, source: e.source, verdict: e.verdict, before: { neg: e.before.negatives, rate: r6(e.before.ratePerMin) }, after: { neg: e.after.negatives, rate: r6(e.after.ratePerMin), helped: e.after.helped, notHelped: e.after.notHelped } })),
          adjustments: adjustments.map((a) => {
            var _a2;
            return { cause: a.cause, kind: a.kind, before: a.before, after: a.after, applied: a.applied, reason: (_a2 = a.reason) != null ? _a2 : null };
          }),
          offset: this.adjuster ? this.adjuster.currentOffset : 0
        },
        latency: { ms: r6(ms), p50: r6(rep2.p50), p95: r6(rep2.p95), n: rep2.n, budgetMs: P.latency.budgetMs, tickOverBudget: latency.tickOverBudget, p95OverBudget: latency.p95OverBudget }
      };
      const traceHash = hashHex(canonicalJson(trace));
      this.traceLog.push(trace);
      if (this.traceLog.length > P.traceCapacity) this.traceLog.shift();
      const causes = [...new Set(removed.map((r) => r.cause))].sort();
      this.ledger.append(t, {
        kind: abstained ? "ABSTENTION" : removed.length > 0 ? "ROLLBACK" : "DECISION",
        seq,
        mode,
        policyId,
        score: cog.S === null ? null : r6(cog.S),
        confidence: (_e = r6(sc.Cs)) != null ? _e : 0,
        traceHash,
        level,
        ...reason || causes.length ? { cause: [reason, ...causes].filter(Boolean).join(",") } : {}
      });
      for (const a of adjustments) {
        this.ledger.append(t, { kind: "ADJUSTMENT", seq, mode, policyId, score: null, confidence: 0, level, cause: `${a.cause}:${a.before}->${a.after}${a.applied ? "" : `:refused(${(_f = a.reason) != null ? _f : "no-change"})`}` });
      }
      return {
        version: ENGINE_VERSION,
        seq,
        ts_ms: t,
        csp: cog.csp,
        score: cog.S,
        confidence: sc.Cs,
        level,
        heldLevel: held,
        transition,
        abstained,
        abstainReason: reason,
        mode,
        policyId,
        actions,
        applied,
        removed,
        rollback: removed.length > 0,
        reevaluated: true,
        latencyMs: ms,
        latency,
        evaluations,
        adjustments,
        trace,
        traceHash
      };
    }
    adjust(kind, t, cause) {
      if (!this.adjuster) return null;
      const rec = this.adjuster.feedback({ kind, ts: t }, this.baseLevels);
      if (rec.applied) {
        const cfg = this.adjuster.adjusted(this.baseLevels);
        this.levels.setThresholds(cfg.enter, cfg.exit);
      }
      return { ...rec, cause };
    }
    /** Module 6 : mesure de résultat rapportée par l'hôte (locale à la session). */
    reportOutcome(o) {
      this.assertOpen();
      this.outcomes.report(o);
      let episodeId = null;
      if (o.kind === "helped" || o.kind === "not-helped") {
        const active = this.adapt.list().sort((a, b) => b.appliedAt - a.appliedAt || (a.id < b.id ? 1 : -1));
        if (active.length > 0) {
          episodeId = active[0].episodeId;
          this.outcomes.vote(episodeId, o.kind, o.ts_ms);
        }
      }
      this.ledger.append(o.ts_ms, { kind: "OUTCOME", seq: this.seq, mode: "-", policyId: "-", score: null, confidence: 0, cause: `${o.kind}${episodeId ? `@${episodeId}` : ""}` });
      return { episodeId };
    }
    /** Réversibilité : annule le dernier ajustement appliqué. */
    undoLastAdjustment(t) {
      this.assertOpen();
      if (!this.adjuster) return null;
      const before = this.adjuster.currentOffset;
      this.adjuster.undo();
      const cfg = this.adjuster.adjusted(this.baseLevels);
      this.levels.setThresholds(cfg.enter, cfg.exit);
      const h = this.adjuster.history();
      const last = h.length ? h[h.length - 1] : null;
      this.ledger.append(Math.max(t, 1), { kind: "ADJUSTMENT", seq: this.seq, mode: "-", policyId: "-", score: null, confidence: 0, cause: `undo:${before}->${this.adjuster.currentOffset}` });
      return last;
    }
    /** Seuils actuellement appliqués (après ajustement borné). */
    thresholds() {
      const c = this.levels.config;
      return { enter: [...c.enter], exit: [...c.exit], offset: this.adjuster ? this.adjuster.currentOffset : 0 };
    }
    adjustmentHistory() {
      return this.adjuster ? this.adjuster.history() : [];
    }
    kpis() {
      var _a;
      const rep2 = this.latency.report(this.profile.latency.budgetMs);
      const episodes = { open: 0, effective: 0, ineffective: 0, harmful: 0, "insufficient-data": 0 };
      for (const e of this.outcomes.list()) episodes[e.evaluation ? e.evaluation.verdict : "open"]++;
      return {
        ticks: this.k.ticks,
        decisionsWithAdaptation: this.k.withAdaptation,
        abstentions: { ...this.k.abst },
        transitions: { enter: this.k.enter, exit: this.k.exit },
        rollbacks: { ...this.k.rb },
        latency: { n: rep2.n, p50: rep2.p50, p95: rep2.p95, max: rep2.max, budgetMs: this.profile.latency.budgetMs, withinBudget: (_a = rep2.withinBudget) != null ? _a : false, ticksOverBudget: this.k.overBudget },
        episodes,
        outcomes: this.outcomes.outcomesCount(),
        thresholdOffset: this.adjuster ? this.adjuster.currentOffset : 0,
        rejectedSamples: { ...this.k.rejected }
      };
    }
    traces() {
      return this.traceLog.slice();
    }
    auditLedger() {
      return this.ledger;
    }
    currentSeq() {
      return this.seq;
    }
    get outcomeKinds() {
      return OUTCOME_KINDS;
    }
    /** Fin de session : l'ajustement et les mesures de résultat sont oubliés (aucun profil conservé). */
    close() {
      var _a;
      (_a = this.adjuster) == null ? void 0 : _a.close();
      this.outcomes.clear();
      this.adapt.clear();
      this.closed = true;
    }
    assertOpen() {
      if (this.closed) throw new Error("EFX-SESSION-001: engine session closed");
    }
  };

  // demo/scenario/synthetique.ts
  var defaultControls = () => ({
    ui: { confidence: 1, connected: true, signalLoss: true },
    bio: { confidence: 1, connected: true, signalLoss: true },
    context: { confidence: 1, connected: true, signalLoss: true }
  });
  function prng(seed) {
    let a = seed >>> 0;
    return () => {
      a = a + 1831565813 >>> 0;
      let t = a;
      t = Math.imul(t ^ t >>> 15, t | 1);
      t ^= t + Math.imul(t ^ t >>> 7, t | 61);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  var round = (x, d = 3) => Math.round(x * 10 ** d) / 10 ** d;
  var STREAMS = [
    // UI — télémétrie agrégée à 1 Hz, phases décalées
    { modality: "ui", name: "error_rate", periodMs: 1e3, phaseMs: 0, value: (d, n) => Math.min(1, Math.max(0, 0.03 + 0.8 * d + 0.05 * n())) },
    { modality: "ui", name: "input_hesitation_ms", periodMs: 1e3, phaseMs: 300, value: (d, n) => Math.max(0, 450 + 3600 * d + 300 * n()) },
    { modality: "ui", name: "dwell_time_s", periodMs: 1e3, phaseMs: 650, value: (d, n) => Math.max(0, 3 + 26 * d + 1.5 * n()) },
    // BIO — capteurs physiologiques, cadences différentes
    { modality: "bio", name: "heart_rate_bpm", periodMs: 250, phaseMs: 40, value: (d, n) => 66 + 80 * d + 3 * n() },
    { modality: "bio", name: "gsr_us", periodMs: 500, phaseMs: 120, value: (d, n) => Math.max(0.2, 2 + 17 * d + 0.7 * n()) },
    { modality: "bio", name: "eye_blink_per_min", periodMs: 1e3, phaseMs: 470, value: (d, n) => Math.max(0, 11 + 28 * d + 1.5 * n()) },
    { modality: "bio", name: "hrv_rmssd_ms", periodMs: 1e3, phaseMs: 820, value: (d, n) => Math.max(2, 72 - 62 * d + 3 * n()) },
    // CONTEXTE — déclaré par l'hôte, lent (0,2 Hz)
    { modality: "context", name: "task_load", periodMs: 5e3, phaseMs: 900, value: (d, n) => Math.min(1, Math.max(0, 0.25 + 0.7 * d + 0.03 * n())) },
    { modality: "context", name: "time_pressure", periodMs: 5e3, phaseMs: 2900, value: (d, n) => Math.min(1, Math.max(0, 0.2 + 0.75 * d + 0.03 * n())) }
  ];
  var SyntheticSensors = class {
    constructor(seed, streams = STREAMS) {
      __publicField(this, "streams", streams);
      __publicField(this, "rnd");
      __publicField(this, "wasConnected", { ui: true, bio: true, context: true });
      __publicField(this, "injected", []);
      /** Bruit centré dans [-1, 1]. */
      __publicField(this, "noise", () => this.rnd() * 2 - 1);
      this.rnd = prng(seed);
    }
    /** Injecte un échantillon ponctuel (artefact, valeur hors plage…) émis au prochain appel couvrant ts. */
    inject(s) {
      this.injected.push(s);
    }
    /**
     * Échantillons horodatés émis dans ]tPrev, t], à difficulté d constante sur l'intervalle.
     */
    samplesBetween(tPrev, t, d, controls) {
      const out = [];
      for (const s of this.streams) {
        const c = controls[s.modality];
        if (!c.connected) {
          if (this.wasConnected[s.modality] && c.signalLoss) {
            out.push({ modality: s.modality, name: s.name, value: round(s.value(d, this.noise)), confidence: 0, ts_ms: t });
          }
          continue;
        }
        const first = Math.floor((tPrev - s.phaseMs) / s.periodMs) + 1;
        for (let k = first; s.phaseMs + k * s.periodMs <= t; k++) {
          const ts = s.phaseMs + k * s.periodMs;
          if (ts <= tPrev || ts <= 0) continue;
          out.push({ modality: s.modality, name: s.name, value: round(s.value(d, this.noise)), confidence: c.confidence, ts_ms: ts });
        }
      }
      for (const m of ["ui", "bio", "context"]) this.wasConnected[m] = controls[m].connected;
      for (let i = this.injected.length - 1; i >= 0; i--) {
        const s = this.injected[i];
        if (s.ts_ms > tPrev && s.ts_ms <= t) {
          out.push(s);
          this.injected.splice(i, 1);
        }
      }
      return out.sort((a, b) => a.ts_ms - b.ts_ms || (a.name < b.name ? -1 : 1));
    }
  };

  // demo/scenario/parcours.ts
  var rep = (n, p) => Array.from({ length: n }, () => ({ ...p }));
  var err = (avantMs) => ({ kind: "error", avantMs });
  var PARCOURS = [
    // 1-6 : calme ; le 1er tick s'abstient (couverture insuffisante : démarrage)
    ...rep(3, { phase: "calme", d: 0.1 }),
    { phase: "calme", d: 0.1, inject: [{ modality: "bio", name: "heart_rate_bpm", value: 300, avantMs: 400 }, { modality: "bio", name: "skin_temp_c", value: 33, avantMs: 300 }] },
    { phase: "calme", d: 0.1, inject: [{ modality: "bio", name: "heart_rate_bpm", value: 190, avantMs: 130 }] },
    { phase: "calme", d: 0.1, outcomes: [err(700), err(300)] },
    // 7-18 : difficulté croissante ; erreurs nombreuses avant l'entrée au niveau 1
    { phase: "mont\xE9e", d: 0.25, outcomes: [err(800), err(200)] },
    { phase: "mont\xE9e", d: 0.3, outcomes: [err(500)] },
    { phase: "mont\xE9e", d: 0.35, outcomes: [err(600)] },
    { phase: "mont\xE9e", d: 0.4 },
    { phase: "mont\xE9e", d: 0.5 },
    { phase: "mont\xE9e", d: 0.6, latenceSimuleeMs: 70 },
    { phase: "mont\xE9e", d: 0.7 },
    ...rep(5, { phase: "mont\xE9e", d: 0.95 }),
    // 19-26 : charge forte (niveau 3, l'aide expire au bout de 8 s) ; confiance UI réduite
    ...rep(8, { phase: "charge forte, confiance UI 0,7", d: 1, controls: { ui: { confidence: 0.7 } } }),
    // 27 : capteur biométrique débranché (perte signalée par son pilote) → abstention immédiate
    { phase: "capteur bio d\xE9branch\xE9", d: 1, controls: { bio: { connected: false } } },
    ...rep(3, { phase: "capteur bio absent", d: 1 }),
    // 31-40 : capteur rebranché ; nouvelle escalade depuis 0 (durée minimale)
    ...rep(10, { phase: "capteur bio rebranch\xE9", d: 1, controls: { bio: { connected: true }, ui: { confidence: 1 } } }),
    // 41-56 : retour au calme ; descente 3→2→1→0 avec rollback exact
    ...rep(16, { phase: "retour au calme", d: 0.05 }),
    // 57-72 : oscillation autour du seuil d'entrée du niveau 1 EN VIGUEUR (0,35 décalé par
    // l'ajustement borné déjà appliqué : voir la colonne decalage_seuils)
    ...Array.from({ length: 16 }, (_, i) => ({ phase: "oscillation autour du seuil d'entr\xE9e", d: i % 4 < 2 ? 0.05 : 0.4 })),
    // 73 : « cela ne m'aide pas » → rollback sur l'effet, seuils relevés (ajustement borné)
    { phase: "retour \xAB cela ne m'aide pas \xBB", d: 0.4, outcomes: [{ kind: "not-helped", avantMs: 500 }] },
    ...Array.from({ length: 11 }, (_, i) => ({ phase: "oscillation apr\xE8s ajustement", d: i % 4 < 2 ? 0.05 : 0.4 }))
  ];
  function controlesInitiaux() {
    return {
      ui: { confidence: 1, connected: true, signalLoss: true },
      bio: { confidence: 1, connected: true, signalLoss: true },
      context: { confidence: 1, connected: true, signalLoss: true }
    };
  }
  return __toCommonJS(entree_navigateur_exports);
})();
