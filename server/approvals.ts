/**
 * Enrollment of family devices and the check of a signed decision.
 *
 * decide() is the only place that can mint an AcceptedApproval, and it does so only after every
 * check in vault/spec/interfaces.md passed, in the documented order. A rejected attempt changes nothing.
 */
import type { ErrorCode } from "../shared/protocol";
import { approvalChallenge, approvalMessage, deviceAuthMessage, enrollProofMessage } from "../shared/protocol";
import { cleanPublicJwk, keyFingerprint, randomId, seal, unseal, verifySignature } from "./crypto";
import { type AcceptedApproval, type Household, type Member, STAGE_HOUSEHOLD_ID, type Store, mintAcceptedApproval } from "./state";

const INVITE_TTL_MS = 10 * 60 * 1000;

interface CertPayload extends Record<string, unknown> {
  v: 1;
  t: "device";
  hh: string;
  mid: string;
  jwk: { kty: string; crv: string; x: string; y: string };
  iat: number;
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: ErrorCode; message: string };
const fail = (error: ErrorCode, message: string): { ok: false; error: ErrorCode; message: string } => ({ ok: false, error, message });

export class Approvals {
  constructor(
    private store: Store,
    private secret: string,
    /**
     * stageMinIat (env HILDE_STAGE_MIN_IAT): stage certificates issued before this time are never put
     * back after a restart. Set it to "now" after the last enrollment you want to cut off.
     */
    private opts: { stageMinIat?: number } = {},
  ) {}

  /* ---------------------------------------------- enrollment ---------------------------------------------- */

  createInvite(h: Household, memberId: unknown): Result<{ invite: string; expiresAt: number }> {
    const m = this.store.member(h, memberId);
    if (!m) return fail("not_found", "No such family member in this household.");
    // A new invite replaces every older unused invite for this member: only the newest QR code works.
    this.cancelInvites(h.id, m.id);
    const code = randomId(18);
    const expiresAt = this.store.now() + INVITE_TTL_MS;
    this.store.invites.set(code, { code, householdId: h.id, memberId: m.id, expiresAt, used: false });
    return { ok: true, value: { invite: code, expiresAt } };
  }

  /** Marks every invite for this member as used and forgets it. A cancelled invite answers invite_invalid. */
  private cancelInvites(householdId: string, memberId: string) {
    for (const [code, inv] of this.store.invites) {
      if (inv.householdId !== householdId || inv.memberId !== memberId) continue;
      inv.used = true;
      this.store.invites.delete(code);
    }
  }

  /** true while the household's running call waits for this member's answer */
  private beingAsked(h: Household, m: Member): boolean {
    const call = h.activeCallId ? this.store.calls.get(h.activeCallId) : undefined;
    if (!call || call.state !== "verifying") return false;
    return call.verifications.some((v) => v.id === call.activeVerificationId && v.status === "pending" && v.memberId === m.id);
  }

  /**
   * A member's key was replaced by another one. Nothing is refused here: the owner may be handing
   * over a new phone. But it must be visible, so it goes on the running call's timeline (if any)
   * and into the alerts that every enrolled phone shows.
   */
  private noteKeyReplaced(h: Household, m: Member, oldKey: JsonWebKey, newKey: JsonWebKey, how: string) {
    const name = m.name.split(" ")[0]!;
    const detail = `Old key ${keyFingerprint(oldKey)}, new key ${keyFingerprint(newKey)}. ${how} The old phone can no longer answer for ${name}.`;
    const call = h.activeCallId ? this.store.calls.get(h.activeCallId) : undefined;
    if (call) this.store.step(call, "security", "server", `${name}'s enrolled phone was replaced`, "warn", detail);
    h.alerts.push({
      callId: `key-change-${keyFingerprint(newKey)}`,
      createdAt: this.store.now(),
      verdict: "unverified",
      headline: `${name}'s enrolled phone was replaced by another phone.`,
      summary: `This is not a call. ${detail}`,
      tactics: [],
      claim: null,
      verification: null,
      familyActions: [`If ${name} did not set up a new phone, tell the household owner at once and enroll ${name}'s phone again with a fresh invite.`],
      generatedBy: "template",
    });
  }

  async enroll(body: { invite?: unknown; publicKeyJwk?: unknown; proof?: unknown }): Promise<Result<{ cert: string; household: Household; member: Member }>> {
    const inv = typeof body.invite === "string" ? this.store.invites.get(body.invite) : undefined;
    if (!inv || inv.used || inv.expiresAt < this.store.now()) return fail("invite_invalid", "This invite is unknown, already used, or expired.");
    const h = this.store.households.get(inv.householdId);
    const m = h ? this.store.member(h, inv.memberId) : null;
    if (!h || !m) return fail("invite_invalid", "This invite is no longer valid.");
    const jwk = cleanPublicJwk(body.publicKeyJwk);
    if (!jwk) return fail("bad_request", "publicKeyJwk must be a public ECDSA P-256 key.");
    if (!(await verifySignature(jwk, enrollProofMessage(inv.code), body.proof))) {
      return fail("bad_signature", "The proof does not match the submitted key.");
    }
    // re-check after the await: the invite may have been used or cancelled by a concurrent request
    if (inv.used) return fail("invite_invalid", "This invite was already used.");
    // A phone is not swapped while its owner is being asked about a call: the open request would then
    // be answered by the new key. The invite stays valid and works once the call is over.
    if (this.beingAsked(h, m)) return fail("not_pending", `${m.name.split(" ")[0]} is being asked about a call right now. Enroll this phone when the call is over.`);
    inv.used = true;
    // one enrollment per invite round: every other open invite for this member is cancelled too
    this.cancelInvites(h.id, m.id);
    const old = m.publicKeyJwk;
    m.publicKeyJwk = jwk;
    // a key enrolled in this process is never displaced by a certificate from before a restart
    m.keyRestoredIat = undefined;
    if (old && (old.x !== jwk.x || old.y !== jwk.y)) this.noteKeyReplaced(h, m, old, jwk, "A new phone was enrolled with an owner invite.");
    this.store.changed(h.id);
    return { ok: true, value: { cert: this.issueCert(h, m, jwk), household: h, member: m } };
  }

  private issueCert(h: Household, m: Member, jwk: JsonWebKey): string {
    const payload: CertPayload = { v: 1, t: "device", hh: h.id, mid: m.id, jwk: { kty: "EC", crv: "P-256", x: jwk.x!, y: jwk.y! }, iat: this.store.now() };
    return seal(this.secret, payload);
  }

  /**
   * Reads a certificate. Changes nothing.
   *
   * A certificate is accepted when its seal is genuine, its household and member exist, and its key is
   * the key currently enrolled for that member (`current: true`).
   *
   * Stage household only: after a server restart the enrolled keys are gone from memory. A genuine
   * certificate may then be put back (`current: false`), but only by checkDeviceAuth, after the phone
   * has proven that it holds the key. It qualifies when
   *   - the member has no key on record, or the key on record was itself put back from an OLDER
   *     certificate (every enrollment replaces the one before it, so the newest certificate wins), and
   *   - it was not issued before HILDE_STAGE_MIN_IAT, when that is set.
   * Known limit of running without a database: between a restart and the newest phone's reconnect, a
   * phone that was replaced earlier and still holds its key is accepted, unless HILDE_STAGE_MIN_IAT
   * (or a new HILDE_SERVER_SECRET) cuts it off. A production system stores keys durably.
   */
  resolveDevice(cert: unknown): { household: Household; member: Member; jwk: JsonWebKey; iat: number; current: boolean } | null {
    const p = unseal<CertPayload>(this.secret, cert);
    if (!p || p.v !== 1 || p.t !== "device") return null;
    const h = this.store.households.get(p.hh);
    const m = h ? this.store.member(h, p.mid) : null;
    const jwk = cleanPublicJwk(p.jwk);
    if (!h || !m || !jwk) return null;
    const iat = typeof p.iat === "number" && Number.isFinite(p.iat) ? p.iat : 0;
    const onRecord = m.publicKeyJwk;
    if (onRecord && onRecord.x === jwk.x && onRecord.y === jwk.y) return { household: h, member: m, jwk, iat, current: true };
    if (h.id !== STAGE_HOUSEHOLD_ID) return null;
    if (this.opts.stageMinIat !== undefined && !(iat >= this.opts.stageMinIat)) return null;
    const mayReplace = !onRecord || (m.keyRestoredIat !== undefined && iat > m.keyRestoredIat);
    return mayReplace ? { household: h, member: m, jwk, iat, current: false } : null;
  }

  /**
   * Socket authentication: the device signs a fresh server nonce.
   * This is the only place where a stage key is put back after a restart, and only after the signature
   * proved that the phone holds the key. A request that fails changes nothing.
   */
  async checkDeviceAuth(cert: unknown, nonce: string, signature: unknown): Promise<{ household: Household; member: Member } | null> {
    const first = this.resolveDevice(cert);
    if (!first) return null;
    if (!(await verifySignature(first.jwk, deviceAuthMessage(nonce), signature))) return null;
    // re-check after the await: another phone may have been enrolled or put back in the meantime
    const dev = this.resolveDevice(cert);
    if (!dev) return null;
    if (!dev.current) {
      const old = dev.member.publicKeyJwk;
      dev.member.publicKeyJwk = dev.jwk;
      dev.member.keyRestoredIat = dev.iat;
      if (old) this.noteKeyReplaced(dev.household, dev.member, old, dev.jwk, "After a server restart a newer certificate for this member proved its key.");
      this.store.changed(dev.household.id);
    }
    return { household: dev.household, member: dev.member };
  }

  /* ---------------------------------------------- decisions ---------------------------------------------- */

  /**
   * Checks, in the documented order:
   *   unknown_device -> not_found -> replay -> not_pending -> expired -> wrong_member -> bad_signature
   * On success the request is marked decided (single use) and an AcceptedApproval is returned.
   * The caller of this function then passes it to Store.applyApproval(), the only door to "ringing_oma".
   */
  async decide(requestId: unknown, body: { cert?: unknown; decision?: unknown; signature?: unknown }): Promise<Result<AcceptedApproval>> {
    const decision = body.decision;
    if (decision !== "confirm" && decision !== "deny") return fail("bad_request", 'decision must be "confirm" or "deny".');

    // 1. the device: its key must be the one on record. A decision never enrolls or restores a key.
    const dev = this.resolveDevice(body.cert);
    if (!dev || !dev.current) return fail("unknown_device", "This device is not enrolled.");

    // 2. the request
    const v = typeof requestId === "string" ? this.store.verifications.get(requestId) : undefined;
    if (!v) return fail("not_found", "No such verification request.");
    if (v.householdId !== dev.household.id) return fail("unknown_device", "This device is not enrolled in that household.");

    // 3. already used
    if (v.status === "confirmed" || v.status === "denied") return fail("replay", "This request was already decided. An approval works once.");

    // 4. still open, and the call is still waiting on exactly this request
    const call = this.store.calls.get(v.callId);
    if (v.status !== "pending" || !call || call.state !== "verifying" || call.activeVerificationId !== v.id) {
      return fail("not_pending", "This request is no longer open.");
    }

    // 5. expiry
    if (v.expiresAt <= this.store.now()) return fail("expired", "This request has expired.");

    // 6. the right person
    if (dev.member.id !== v.memberId) return fail("wrong_member", "This request was addressed to another family member.");

    // 7. the signature, over the challenge rebuilt from the server's own records
    const challenge = approvalChallenge({ householdId: v.householdId, callId: v.callId, requestId: v.id, memberId: v.memberId, nonce: v.nonce, expiresAt: v.expiresAt });
    const okSig = await verifySignature(dev.jwk, approvalMessage(challenge, decision), body.signature);
    if (!okSig) return fail("bad_signature", "The signature does not match this request and decision.");

    // Re-check after the await. Two valid decisions racing each other: exactly one wins.
    // (read through a widened type: the compiler assumes the status cannot have changed across the await, but it can)
    const statusNow: string = (v as { status: string }).status;
    const stateNow: string = (call as { state: string }).state;
    if (statusNow === "confirmed" || statusNow === "denied") return fail("replay", "This request was already decided. An approval works once.");
    if (statusNow !== "pending" || stateNow !== "verifying" || call.activeVerificationId !== v.id) return fail("not_pending", "This request is no longer open.");
    if (v.expiresAt <= this.store.now()) return fail("expired", "This request has expired.");

    v.status = decision === "confirm" ? "confirmed" : "denied";
    v.decidedAt = this.store.now();
    v.proof = {
      keyFingerprint: keyFingerprint(dev.jwk),
      signaturePrefix: String(body.signature).slice(0, 16),
      boundTo: `call ${call.shortId}, request ${v.id.slice(2, 8)}, ${decision}`,
    };
    return {
      ok: true,
      value: mintAcceptedApproval({ callId: call.id, requestId: v.id, memberId: v.memberId, decision, proof: v.proof }),
    };
  }
}

export const HTTP_STATUS: Record<ErrorCode, number> = {
  bad_request: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  unknown_device: 403,
  bad_signature: 403,
  wrong_member: 403,
  not_pending: 409,
  replay: 409,
  expired: 410,
  call_mismatch: 409,
  invite_invalid: 403,
  rate_limited: 429,
  voice_unavailable: 503,
  internal: 500,
};
