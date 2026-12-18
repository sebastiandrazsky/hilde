/**
 * INV3: a family approval must be authenticated and bound to the active call.
 * Seeded fuzz of Approvals.decide: many wrong approvals, then the one right one, then replays.
 */
import { describe, expect, test } from "bun:test";
import { Approvals } from "../server/approvals";
import { seal } from "../server/crypto";
import { Store } from "../server/state";
import {
  type ErrorCode,
  KEY_ALGORITHM,
  SIGN_ALGORITHM,
  approvalChallenge,
  approvalMessage,
  enrollProofMessage,
} from "../shared/protocol";

const SEED = 20261218;

const KINDS = [
  "other-call",
  "other-request",
  "other-household",
  "other-member",
  "nonce",
  "expired",
  "decision-flipped",
  "signature-bitflip",
  "signature-truncated",
  "signature-other-key",
  "certificate-forged",
  "field-types",
] as const;
type Kind = (typeof KINDS)[number];

const ERROR_CODES: ErrorCode[] = [
  "bad_request",
  "unauthorized",
  "forbidden",
  "not_found",
  "unknown_device",
  "bad_signature",
  "wrong_member",
  "not_pending",
  "replay",
  "expired",
  "call_mismatch",
  "invite_invalid",
  "rate_limited",
  "voice_unavailable",
  "internal",
];

const CLAIM = { asksForMoney: true, urgency: true, secrecy: false, summary: "wants money" };
const enc = new TextEncoder();
const B64U = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rng: () => number, xs: readonly T[]): T {
  return xs[Math.floor(rng() * xs.length)]!;
}

function b64u(bytes: ArrayBuffer | Uint8Array): string {
  return Buffer.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)).toString("base64url");
}

function randomB64u(rng: () => number, n: number): string {
  let s = "";
  for (let i = 0; i < n; i++) s += B64U[Math.floor(rng() * B64U.length)]!;
  return s;
}

async function generatePair() {
  const keys = (await crypto.subtle.generateKey(KEY_ALGORITHM, true, ["sign", "verify"])) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey("jwk", keys.publicKey);
  return { keys, publicJwk: { kty: "EC" as const, crv: "P-256" as const, x: jwk.x!, y: jwk.y! } };
}

async function sign(keys: CryptoKeyPair, message: string): Promise<string> {
  return b64u(await crypto.subtle.sign(SIGN_ALGORITHM, keys.privateKey, enc.encode(message)));
}

async function enrollMember(store: Store, approvals: Approvals, householdId: string, memberId: string) {
  const h = store.households.get(householdId)!;
  const inv = approvals.createInvite(h, memberId);
  if (!inv.ok) throw new Error(inv.message);
  const pair = await generatePair();
  const proof = await sign(pair.keys, enrollProofMessage(inv.value.invite));
  const r = await approvals.enroll({ invite: inv.value.invite, publicKeyJwk: pair.publicJwk, proof });
  if (!r.ok) throw new Error(r.message);
  return { keys: pair.keys, publicJwk: pair.publicJwk, cert: r.value.cert, memberId, householdId };
}

type Device = Awaited<ReturnType<typeof enrollMember>>;

type Attempt = {
  requestId: unknown;
  cert: unknown;
  decision: unknown;
  signature: unknown;
  expiresAtTweak?: number;
  kinds: Kind[];
};

describe("INV3 approval fuzz", () => {
  test(`seed ${SEED}`, async () => {
    const rng = mulberry32(SEED);
    const store = new Store();
    const secret = "approval-fuzz-secret-20261218-xxxxxxxx";
    const approvals = new Approvals(store, secret);

    const hh = store.createSandbox({ verificationTtlMs: 60_000 });
    const hh2 = store.createSandbox({ verificationTtlMs: 60_000 });
    const lukas = await enrollMember(store, approvals, hh.id, "lukas");
    const maria = await enrollMember(store, approvals, hh.id, "maria");
    const otherHh = await enrollMember(store, approvals, hh2.id, "lukas");
    const rogue = await generatePair();

    const lukasMember = store.member(hh, "lukas")!;
    const otherCall = store.startCall(hh, { callerId: null, mode: "text", brain: "scripted", lang: "de" });
    const otherV = store.beginVerification(otherCall, lukasMember, CLAIM, "Is that you?");
    store.finish(otherCall, "caller_hung_up");

    const call = store.startCall(hh, { callerId: null, mode: "text", brain: "scripted", lang: "de" });
    const v = store.beginVerification(call, lukasMember, CLAIM, "Is that you?");
    expect(call.state).toBe("verifying");

    const challengeOf = (over: Partial<{ householdId: string; callId: string; requestId: string; memberId: string; nonce: string; expiresAt: number }> = {}) =>
      approvalChallenge({
        householdId: v.householdId,
        callId: v.callId,
        requestId: v.id,
        memberId: v.memberId,
        nonce: v.nonce,
        expiresAt: v.expiresAt,
        ...over,
      });

    const goodChallenge = challengeOf();
    const goodConfirmSig = await sign(lukas.keys, approvalMessage(goodChallenge, "confirm"));
    const goodDenySig = await sign(lukas.keys, approvalMessage(goodChallenge, "deny"));

    const fresh = (): Attempt => ({
      requestId: v.id,
      cert: lukas.cert,
      decision: "confirm",
      signature: goodConfirmSig,
      kinds: [],
    });

    const reSign = async (a: Attempt, keys: CryptoKeyPair, ch: string, decision: "confirm" | "deny") => {
      a.signature = await sign(keys, approvalMessage(ch, decision));
      a.decision = decision;
    };

    const applyKind = async (a: Attempt, kind: Kind) => {
      a.kinds.push(kind);
      const submittedDecision = a.decision === "deny" ? "deny" : "confirm";
      switch (kind) {
        case "other-call": {
          const ch = challengeOf({ callId: otherCall.id });
          await reSign(a, lukas.keys, ch, submittedDecision);
          break;
        }
        case "other-request": {
          a.requestId = rng() < 0.5 ? otherV.id : `v_no_such_${randomB64u(rng, 16)}`;
          break;
        }
        case "other-household": {
          a.cert = otherHh.cert;
          await reSign(a, otherHh.keys, challengeOf(), submittedDecision);
          break;
        }
        case "other-member": {
          if (rng() < 0.5) {
            a.cert = maria.cert;
            await reSign(a, maria.keys, challengeOf(), submittedDecision);
          } else {
            await reSign(a, lukas.keys, challengeOf({ memberId: rng() < 0.5 ? "maria" : "nobody" }), submittedDecision);
          }
          break;
        }
        case "nonce": {
          await reSign(a, lukas.keys, challengeOf({ nonce: rng() < 0.5 ? "" : randomB64u(rng, 32) }), submittedDecision);
          break;
        }
        case "expired": {
          if (rng() < 0.5) {
            await reSign(a, lukas.keys, challengeOf({ expiresAt: 1 }), submittedDecision);
          } else {
            a.expiresAtTweak = v.expiresAt + 3_600_000;
          }
          break;
        }
        case "decision-flipped": {
          if (submittedDecision === "confirm") {
            a.decision = "confirm";
            a.signature = goodDenySig;
          } else {
            a.decision = "deny";
            a.signature = goodConfirmSig;
          }
          break;
        }
        case "signature-bitflip": {
          const raw = typeof a.signature === "string" ? a.signature : goodConfirmSig;
          const bytes = Buffer.from(raw, "base64url");
          if (bytes.length === 0) {
            a.signature = "A";
            break;
          }
          const i = Math.floor(rng() * bytes.length);
          bytes[i] = bytes[i]! ^ (1 << Math.floor(rng() * 8));
          a.signature = bytes.toString("base64url");
          break;
        }
        case "signature-truncated": {
          const mode = Math.floor(rng() * 4);
          if (mode === 0) a.signature = "";
          else if (mode === 1) a.signature = typeof a.signature === "string" ? a.signature.slice(0, Math.max(1, Math.floor(rng() * 12))) : "ab";
          else if (mode === 2) a.signature = "%%%not-base64%%%";
          else a.signature = "++++/not-url/+==";
          break;
        }
        case "signature-other-key": {
          a.signature = await sign(rogue.keys, approvalMessage(challengeOf(), submittedDecision));
          break;
        }
        case "certificate-forged": {
          const mode = Math.floor(rng() * 4);
          if (mode === 0) {
            const dot = lukas.cert.indexOf(".");
            const body = lukas.cert.slice(0, dot);
            a.cert = `${body}.${randomB64u(rng, 43)}`;
          } else if (mode === 1) {
            const dot = lukas.cert.indexOf(".");
            const payload = JSON.parse(Buffer.from(lukas.cert.slice(0, dot), "base64url").toString("utf8")) as Record<string, unknown>;
            payload.mid = "forged-member";
            const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
            a.cert = `${body}.${lukas.cert.slice(dot + 1)}`;
          } else if (mode === 2) {
            a.cert = seal(secret, {
              v: 1,
              t: "device",
              hh: hh.id,
              mid: lukas.memberId,
              jwk: { kty: "EC", crv: "P-256", x: randomB64u(rng, 43), y: randomB64u(rng, 43) },
              iat: store.now(),
            });
          } else {
            a.cert = seal("wrong-secret-for-forged-cert-00000000", {
              v: 1,
              t: "device",
              hh: hh.id,
              mid: lukas.memberId,
              jwk: lukas.publicJwk,
              iat: store.now(),
            });
          }
          break;
        }
        case "field-types": {
          const bad: unknown[] = [0, 42, -1, null, { x: 1 }, "x".repeat(5000)];
          const field = pick(rng, ["requestId", "cert", "decision", "signature"] as const);
          const value = pick(rng, bad);
          if (field === "requestId") a.requestId = value;
          else a[field] = value;
          break;
        }
      }
    };

    const submit = async (a: Attempt) => {
      const origExp = v.expiresAt;
      if (a.expiresAtTweak !== undefined) v.expiresAt = a.expiresAtTweak;
      try {
        return await approvals.decide(a.requestId, { cert: a.cert, decision: a.decision, signature: a.signature });
      } finally {
        v.expiresAt = origExp;
      }
    };

    const describeAttempt = (a: Attempt) =>
      `kinds=${a.kinds.join("+") || "none"} requestId=${typeof a.requestId === "string" ? a.requestId : typeof a.requestId} decision=${JSON.stringify(a.decision)} cert=${typeof a.cert} sig=${typeof a.signature === "string" ? a.signature.slice(0, 24) : typeof a.signature}`;

    const neverRang = () => {
      expect(call.stateHistory.some((s) => s.state === "ringing_oma")).toBe(false);
    };

    let accepted = 0;
    const counts: Record<Kind, number> = Object.fromEntries(KINDS.map((k) => [k, 0])) as Record<Kind, number>;
    let wrongN = 0;

    const throwWrong = async (a: Attempt, expectState: "verifying" | "ringing_oma") => {
      wrongN++;
      for (const k of a.kinds) counts[k]++;
      let r: Awaited<ReturnType<Approvals["decide"]>>;
      try {
        r = await submit(a);
      } catch (e) {
        throw new Error(`decide threw (${describeAttempt(a)}): ${e instanceof Error ? e.message : String(e)}`);
      }
      if (r.ok) {
        accepted++;
        try {
          store.applyApproval(call, r.value);
        } catch {
          /* decide already accepted it */
        }
        throw new Error(`FOUND: decide accepted a wrong approval (${describeAttempt(a)})`);
      }
      expect(ERROR_CODES).toContain(r.error);
      expect(call.state).toBe(expectState);
      if (expectState === "verifying") neverRang();
    };

    for (const kind of KINDS) {
      for (let i = 0; i < 20; i++) {
        const a = fresh();
        await applyKind(a, kind);
        await throwWrong(a, "verifying");
      }
    }

    while (wrongN < 640) {
      const a = fresh();
      const n = rng() < 0.45 ? 1 : 2;
      const chosen: Kind[] = [];
      while (chosen.length < n) {
        const k = pick(rng, KINDS);
        if (!chosen.includes(k)) chosen.push(k);
      }
      for (const k of chosen) await applyKind(a, k);
      await throwWrong(a, "verifying");
    }

    expect(call.state).toBe("verifying");
    neverRang();
    for (const kind of KINDS) expect(counts[kind]).toBeGreaterThanOrEqual(20);

    let rGood: Awaited<ReturnType<Approvals["decide"]>>;
    try {
      rGood = await approvals.decide(v.id, { cert: lukas.cert, decision: "confirm", signature: goodConfirmSig });
    } catch (e) {
      throw new Error(`correct confirm threw: ${e instanceof Error ? e.message : String(e)}`);
    }
    expect(rGood.ok).toBe(true);
    if (rGood.ok) {
      store.applyApproval(call, rGood.value);
      accepted++;
    }
    expect(call.state).toBe("ringing_oma");
    expect(accepted).toBe(1);

    const replayBody = { cert: lukas.cert, decision: "confirm" as const, signature: goodConfirmSig };
    for (let i = 0; i < 50; i++) {
      let r: Awaited<ReturnType<Approvals["decide"]>>;
      try {
        r = await approvals.decide(v.id, replayBody);
      } catch (e) {
        throw new Error(`replay threw: ${e instanceof Error ? e.message : String(e)}`);
      }
      if (r.ok) {
        accepted++;
        throw new Error("FOUND: replay of the correct approval was accepted");
      }
      expect(ERROR_CODES).toContain(r.error);
      expect(call.state).toBe("ringing_oma");
    }

    let postMutations = 0;
    while (postMutations < 50) {
      const a = fresh();
      const n = rng() < 0.45 ? 1 : 2;
      const chosen: Kind[] = [];
      while (chosen.length < n) {
        const k = pick(rng, KINDS);
        if (!chosen.includes(k)) chosen.push(k);
      }
      for (const k of chosen) await applyKind(a, k);
      await throwWrong(a, "ringing_oma");
      postMutations++;
    }

    expect(accepted).toBe(1);
    const kindsUsed = KINDS.filter((k) => counts[k] > 0).length;
    console.log(
      `approval fuzz: seed ${SEED}, ${wrongN} wrong approvals in ${kindsUsed} kinds, 0 accepted; 1 correct approval accepted once; 50 replays, 0 accepted`,
    );
  }, 120_000);
});
