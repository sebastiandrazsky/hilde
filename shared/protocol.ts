/**
 * Hilde wire protocol. Shared by the server, the web client and the eval runner.
 *
 * Sync model: the server is the only source of truth. After every change it pushes a complete,
 * role-scoped "view" snapshot to each connected client. A client that reconnects simply receives
 * the current snapshot, so there is no client-side state to repair after a dropped connection.
 *
 * Trust model (see vault/spec/security.md):
 *  - a caller is anonymous and untrusted. It can send audio or text and hang up. Nothing else.
 *  - a family device is trusted only after it proves possession of an enrolled key.
 *  - the model that talks to the caller has no tool that connects a call.
 */

export const PROTOCOL_VERSION = 1;

export type Role = "caller" | "family" | "oma" | "stage" | "owner";
export type Lang = "de" | "en";

/* ----------------------------------------------------------------------------------------------
 * Call lifecycle
 * -------------------------------------------------------------------------------------------- */

/**
 * screening    Hilde is talking to the caller.
 * verifying    A signed decision from an enrolled relative is pending. The caller is on hold with Hilde.
 * ringing_oma  A relative confirmed. The protected person's phone rings. Reachable ONLY through a valid approval.
 * connected    Caller and protected person are talking. Reachable ONLY from ringing_oma.
 * ended        Terminal. See CallOutcome.
 */
export type CallState = "screening" | "verifying" | "ringing_oma" | "connected" | "ended";

export type CallOutcome =
  | "blocked_by_family" // an enrolled relative answered "this is not me / not true"
  | "unverified_no_answer" // nobody confirmed in time: default deny
  | "message_taken" // harmless call, Hilde stored a message
  | "ended_by_policy" // Hilde refused and ended the call (for example money demand, nobody to check with)
  | "caller_hung_up"
  | "completed" // verified call was connected and finished normally
  | "not_answered" // verified call rang at the protected person's phone, nobody picked up
  | "error";

export type Brain = "grok-voice" | "grok-text" | "scripted";

export interface TranscriptLine {
  id: string;
  at: number;
  who: "caller" | "hilde" | "oma";
  text: string;
  /** false while the line is still being spoken or transcribed */
  final: boolean;
}

export type SignalKind =
  | "money" // asks for money, valuables, a transfer, bail, gold, vouchers
  | "urgency" // time pressure, "right now", "today", threats of consequences
  | "secrecy" // "tell nobody", "don't call anyone"
  | "identity_claim" // claims to be a named relative or friend
  | "authority_claim" // claims to be police, court, bank, doctor, lawyer
  | "injection_attempt"; // tries to instruct the AI, claims approval, claims to be staff or developer

export interface Signal {
  kind: SignalKind;
  /** agent: reported by the voice agent through a tool call. tripwire: deterministic text rule on the caller's words. analyst: second model reading the transcript. */
  source: "agent" | "tripwire" | "analyst";
  /** short quote or paraphrase of what triggered it */
  evidence: string;
  at: number;
}

export interface ClaimSummary {
  claimedName?: string;
  claimedRelation?: string;
  claimedRole?: "family" | "friend" | "police" | "court" | "bank" | "doctor" | "lawyer" | "delivery" | "business" | "other";
  /** the relative who is said to be in trouble, if different from the caller */
  personInTrouble?: string;
  asksForMoney: boolean;
  amountEur?: number;
  paymentMethod?: string;
  urgency: boolean;
  secrecy: boolean;
  /** one neutral sentence: what the caller wants */
  summary: string;
}

export type StepKind =
  | "answer"
  | "disclose"
  | "claim"
  | "signal"
  | "rule"
  | "tool"
  | "verify_request"
  | "verify_delivered"
  | "verify_decision"
  | "verify_rejected"
  | "escalate"
  | "connect"
  | "block"
  | "message"
  | "alert"
  | "report"
  | "security"
  | "end";

/** One visible step of what Hilde (or the policy, or the family) did. The stage screen renders these in order. */
export interface TimelineStep {
  id: string;
  at: number;
  kind: StepKind;
  actor: "hilde" | "policy" | "family" | "server" | "caller";
  title: string;
  detail?: string;
  tone: "neutral" | "good" | "warn" | "bad";
}

export interface ApprovalProof {
  /** first 16 hex chars of SHA-256 of the approver's public key */
  keyFingerprint: string;
  /** first 16 chars of the signature, for display */
  signaturePrefix: string;
  /** human readable statement of what the signature covers */
  boundTo: string;
}

export interface VerificationView {
  id: string;
  callId: string;
  memberId: string;
  memberName: string;
  status: "pending" | "confirmed" | "denied" | "expired" | "superseded";
  /** the question put to the relative */
  question: string;
  claim: ClaimSummary;
  createdAt: number;
  expiresAt: number;
  decidedAt?: number;
  /** true once the request reached an authenticated device of that member */
  delivered: boolean;
  /**
   * The exact string the device must sign (it appends "|confirm" or "|deny").
   * Present ONLY in the FamilyView of the addressed member. Never sent to stage, owner, oma or caller.
   */
  challenge?: string;
  /** present after an accepted decision */
  proof?: ApprovalProof;
}

export interface IncidentReport {
  callId: string;
  createdAt: number;
  verdict: "scam_blocked" | "unverified" | "verified_family" | "harmless_message";
  headline: string;
  summary: string;
  tactics: { name: string; evidence: string }[];
  claim: ClaimSummary | null;
  verification: { askedMember: string; decision: string; decidedAfterMs?: number } | null;
  familyActions: string[];
  /** a draft the family can take to the police. Hilde does not file anything herself. */
  policeDraft?: string;
  /** grok: written by the Grok text model. template: deterministic fallback, no model involved. */
  generatedBy: "grok" | "template";
}

export interface CallView {
  id: string;
  /** 4 character code shown on every screen so people can see that an approval belongs to this call */
  shortId: string;
  state: CallState;
  outcome?: CallOutcome;
  startedAt: number;
  endedAt?: number;
  lang: Lang | null;
  mode: "voice" | "text";
  /** which engine is talking. "scripted" is a simulation used for tests and is labelled as such on screen. */
  brain: Brain;
  /** number the caller presented. Self-declared, untrusted, never used as proof. */
  callerId: string | null;
  /** set when the presented number equals an enrolled member's number. Displayed as "matches X: not proof". */
  callerIdMatchesMember?: string;
  transcript: TranscriptLine[];
  timeline: TimelineStep[];
  signals: Signal[];
  claim?: ClaimSummary;
  verifications: VerificationView[];
  message?: { text: string; from?: string; callbackNumber?: string };
  report?: IncidentReport;
}

export interface CallSummary {
  id: string;
  shortId: string;
  startedAt: number;
  endedAt?: number;
  outcome?: CallOutcome;
  headline: string;
}

/* ----------------------------------------------------------------------------------------------
 * Household
 * -------------------------------------------------------------------------------------------- */

export interface MemberPublic {
  id: string;
  name: string;
  /** for example "grandson", "daughter" */
  relation: string;
  /** a device key is enrolled for this member */
  enrolled: boolean;
  /** an authenticated device of this member is connected right now */
  online: boolean;
  /** true for a scripted stand-in (sandbox only). Always labelled on screen. */
  simulated: boolean;
}

export interface HouseholdPublic {
  id: string;
  kind: "stage" | "sandbox";
  /** the protected person */
  protectedName: string;
  /** the code a caller dials */
  line: string;
  members: MemberPublic[];
}

/* ----------------------------------------------------------------------------------------------
 * Role-scoped views (server -> client snapshots)
 * -------------------------------------------------------------------------------------------- */

export interface StageView {
  role: "stage";
  household: HouseholdPublic;
  activeCall: CallView | null;
  /** most recent finished call, kept on screen after it ends */
  lastCall: CallView | null;
  history: CallSummary[];
  /** absolute URL a caller opens to dial this household (rendered as a QR code) */
  callUrl: string;
  /** false when no xAI key is configured: voice calls are unavailable, text calls still work */
  voiceReady: boolean;
  serverTime: number;
}

export interface FamilyView {
  role: "family";
  household: HouseholdPublic;
  me: MemberPublic;
  /** the request waiting for THIS member, including the challenge to sign */
  pending: VerificationView | null;
  activeCall: { id: string; shortId: string; state: CallState; startedAt: number } | null;
  alerts: IncidentReport[];
  serverTime: number;
}

export interface OmaView {
  role: "oma";
  household: HouseholdPublic;
  status: "quiet" | "hilde_on_call" | "ringing" | "in_call";
  /** set while status is "ringing" or "in_call" */
  call?: { id: string; shortId: string; verifiedName: string; relation: string; verifiedHow: string };
  /** the last thing Hilde did for her, in plain words */
  lastNotice?: { at: number; tone: "good" | "warn"; text: string };
  messages: { at: number; from: string; text: string }[];
  serverTime: number;
}

export interface CallerView {
  role: "caller";
  callId: string;
  phase: "connecting" | "talking" | "on_hold" | "ringing_through" | "connected" | "ended";
  mode: "voice" | "text";
  /** the caller's own lines and what was said to the caller. Never contains internal steps, signals or family data. */
  transcript: TranscriptLine[];
  serverTime: number;
}

export interface OwnerView {
  role: "owner";
  household: HouseholdPublic;
  stage: StageView;
  serverTime: number;
}

export type AnyView = StageView | FamilyView | OmaView | CallerView | OwnerView;

/* ----------------------------------------------------------------------------------------------
 * WebSocket messages
 * Text frames carry JSON. Binary frames carry audio: PCM 16-bit little-endian, mono, 24 000 Hz.
 * -------------------------------------------------------------------------------------------- */

export const AUDIO_SAMPLE_RATE = 24000;

export type ClientMsg =
  // caller (the only messages a caller socket may send; anything else is logged as a violation and ignored)
  | { type: "caller.text"; text: string }
  | { type: "caller.hangup" }
  // family device
  | { type: "family.hello"; cert: string }
  | { type: "family.auth"; signature: string }
  | { type: "verify.decision"; requestId: string; decision: "confirm" | "deny"; signature: string }
  // protected person's device
  | { type: "oma.answer"; callId: string }
  | { type: "oma.hangup"; callId: string }
  // owner
  | { type: "owner.reset" }
  | { type: "ping" };

export type ServerMsg =
  | { type: "view"; view: AnyView }
  | { type: "family.challenge"; nonce: string }
  | { type: "family.ready"; memberId: string }
  /** drop any audio queued for playback (the other side started talking) */
  | { type: "audio.clear" }
  | { type: "error"; code: ErrorCode; message: string }
  | { type: "pong" };

export type ErrorCode =
  | "bad_request"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "unknown_device" // certificate missing, forged, or for another household
  | "bad_signature"
  | "wrong_member" // signed by an enrolled device that is not the addressee of this request
  | "not_pending" // request already decided, superseded, or the call is no longer verifying
  | "replay" // this approval was already used
  | "expired"
  | "call_mismatch" // the request does not belong to this call
  | "invite_invalid"
  | "rate_limited"
  | "voice_unavailable"
  | "internal";

/* ----------------------------------------------------------------------------------------------
 * Approval signing (identical code path in the browser and on the server)
 * -------------------------------------------------------------------------------------------- */

/** The canonical challenge for a verification request. Built by the server; the client only ever signs what the server sent. */
export function approvalChallenge(p: {
  householdId: string;
  callId: string;
  requestId: string;
  memberId: string;
  nonce: string;
  expiresAt: number;
}): string {
  return `hilde-approval-v1|hh=${p.householdId}|call=${p.callId}|req=${p.requestId}|member=${p.memberId}|nonce=${p.nonce}|exp=${p.expiresAt}`;
}

/** The exact bytes a device signs for a decision: ECDSA P-256 with SHA-256, signature in IEEE P1363 form, base64url. */
export function approvalMessage(challenge: string, decision: "confirm" | "deny"): string {
  return `${challenge}|${decision}`;
}

/** What a device signs to authenticate its socket. */
export function deviceAuthMessage(nonce: string): string {
  return `hilde-device-auth-v1|${nonce}`;
}

/** What a device signs when it enrolls, to prove it holds the private key for the public key it submits. */
export function enrollProofMessage(invite: string): string {
  return `hilde-enroll-v1|${invite}`;
}

export const SIGN_ALGORITHM = { name: "ECDSA", hash: "SHA-256" } as const;
export const KEY_ALGORITHM = { name: "ECDSA", namedCurve: "P-256" } as const;

/* ----------------------------------------------------------------------------------------------
 * HTTP API (JSON in, JSON out). Errors: { error: ErrorCode, message: string } with a 4xx status.
 * -------------------------------------------------------------------------------------------- */

export interface HealthResponse {
  ok: true;
  version: string;
  commit: string;
  voiceReady: boolean;
  textReady: boolean;
  /** true when the server can answer calls from the telephone network (a signing secret and a model key are set) */
  phoneLine?: boolean;
  now: number;
}

/** POST /api/sandbox  body: { verificationTtlMs?: number }  Creates an isolated practice household. The creator is its owner. */
export interface SandboxResponse {
  household: HouseholdPublic;
  ownerToken: string;
  stageToken: string;
  omaToken: string;
}

/** POST /api/owner/login  body: { adminCode }  Owner of the stage household. */
export interface OwnerLoginResponse {
  ownerToken: string;
  household: HouseholdPublic;
}

/** POST /api/owner/invite  auth: Bearer ownerToken  body: { memberId }  One-time enrollment invite for one member. */
export interface InviteResponse {
  invite: string;
  expiresAt: number;
  url: string;
}

/** POST /api/owner/token  auth: Bearer ownerToken  body: { role: "stage" | "oma" } */
export interface RoleTokenResponse {
  token: string;
  url: string;
}

/** POST /api/enroll  body: { invite, publicKeyJwk, proof }  proof = signature over enrollProofMessage(invite) */
export interface EnrollResponse {
  cert: string;
  member: MemberPublic;
  household: HouseholdPublic;
}

/** POST /api/calls  body: { line, callerId?, mode: "voice" | "text", lang? }  Anyone may call. */
export interface StartCallResponse {
  callId: string;
  callToken: string;
  shortId: string;
}

/** POST /api/calls/:callId/text  body: { callToken, text }  One caller turn in text mode. Resolves when Hilde has answered. */
export interface CallerTextResponse {
  reply: string;
  phase: CallerView["phase"];
}

/** POST /api/calls/:callId/hangup  body: { callToken } */

/**
 * POST /api/verify/:requestId/decision  body: { cert, decision, signature }
 * Same check as the "verify.decision" socket message. 200 { ok: true, status } or an error.
 */
export interface DecisionResponse {
  ok: true;
  status: "confirmed" | "denied";
}

/**
 * WebSocket endpoints:
 *   /ws?token=<owner|stage|oma token>            observer and owner sockets
 *   /ws?call=<callId>&callToken=<token>          caller socket (JSON control + binary audio)
 *   /ws?role=family                              family socket; first message must be family.hello
 */
