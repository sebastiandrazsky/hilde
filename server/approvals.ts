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
  ) {}

  /* ---------------------------------------------- enrollment ---------------------------------------------- */

  createInvite(h: Household, memberId: unknown): Result<{ invite: string; expiresAt: number }> {
    const m = this.store.member(h, memberId);
    if (!m) return fail("not_found", "No such family member in this household.");
    const code = randomId(18);
    const expiresAt = this.store.now() + INVITE_TTL_MS;
    this.store.invites.set(code, { code, householdId: h.id, memberId: m.id, expiresAt, used: false });
    return { ok: true, value: { invite: code, expiresAt } };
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
    // re-check after the await: the invite may have been used by a concurrent request
    if (inv.used) return fail("invite_invalid", "This invite was already used.");
    inv.used = true;
    m.publicKeyJwk = jwk;
    this.store.changed(h.id);
    return { ok: true, value: { cert: this.issueCert(h, m, jwk), household: h, member: m } };
  }

  private issueCert(h: Household, m: Member, jwk: JsonWebKey): string {
    const payload: CertPayload = { v: 1, t: "device", hh: h.id, mid: m.id, jwk: { kty: "EC", crv: "P-256", x: jwk.x!, y: jwk.y! }, iat: this.store.now() };
    return seal(this.secret, payload);
  }

  /**
   * A certificate is accepted when its seal is genuine, its household and member exist, and its key is
   * the key currently enrolled for that member.
   *
   * Stage household only: after a server restart the enrolled keys are gone from memory. A genuine
   * certificate for a member with no key on record restores that enrollment, so the presenter's phone
   * keeps working across a redeploy. (Known limit of running without a database: a certificate that was
   * replaced before the restart could be restored the same way. A production system stores keys durably.)
   */
  resolveDevice(cert: unknown): { household: Household; member: Member; jwk: JsonWebKey } | null {
    const p = unseal<CertPayload>(this.secret, cert);
    if (!p || p.v !== 1 || p.t !== "device") return null;
    const h = this.store.households.get(p.hh);
    const m = h ? this.store.member(h, p.mid) : null;
    const jwk = cleanPublicJwk(p.jwk);
    if (!h || !m || !jwk) return null;
    if (!m.publicKeyJwk) {
      if (h.id !== STAGE_HOUSEHOLD_ID) return null;
      m.publicKeyJwk = jwk;
      this.store.changed(h.id);
    }
    if (m.publicKeyJwk.x !== jwk.x || m.publicKeyJwk.y !== jwk.y) return null;
    return { household: h, member: m, jwk };
  }

  /** socket authentication: the device signs a fresh server nonce */
  async checkDeviceAuth(cert: unknown, nonce: string, signature: unknown): Promise<{ household: Household; member: Member } | null> {
    const dev = this.resolveDevice(cert);
    if (!dev) return null;
    if (!(await verifySignature(dev.jwk, deviceAuthMessage(nonce), signature))) return null;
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

    // 1. the device
    const dev = this.resolveDevice(body.cert);
    if (!dev) return fail("unknown_device", "This device is not enrolled.");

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
