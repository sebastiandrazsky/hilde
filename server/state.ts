/**
 * Server state and the call state machine. In memory, single process.
 *
 * The one rule this file exists to enforce:
 *   a call reaches "ringing_oma" only through applyApproval() with an AcceptedApproval,
 *   and an AcceptedApproval can only be created by approvals.ts after every check passed.
 * There is no other code path into "ringing_oma" or "connected".
 */
import type {
  ApprovalProof,
  Brain,
  CallOutcome,
  CallState,
  CallSummary,
  CallView,
  CallerView,
  ClaimSummary,
  FamilyView,
  HouseholdPublic,
  IncidentReport,
  Lang,
  MemberPublic,
  OmaView,
  OwnerView,
  Signal,
  SignalKind,
  StageView,
  StepKind,
  TimelineStep,
  TranscriptLine,
  VerificationView,
} from "../shared/protocol";
import { approvalChallenge } from "../shared/protocol";
import { randomId, shortCode } from "./crypto";

/* ----------------------------------------------------------------------------------------------
 * Records
 * -------------------------------------------------------------------------------------------- */

export interface Member {
  id: string;
  name: string;
  relation: string;
  /** the number this relative normally calls from. Used only to label a matching caller ID as "not proof". */
  number: string;
  publicKeyJwk: JsonWebKey | null;
  /**
   * Stage household only. Set when the key on record was put back from a certificate after a restart:
   * the issue time (iat) of that certificate. A certificate issued later may take its place, because
   * every enrollment replaces the one before it. Undefined for a key enrolled in this process.
   */
  keyRestoredIat?: number;
  simulated: boolean;
}

export interface Household {
  id: string;
  kind: "stage" | "sandbox";
  /** short form, e.g. "Oma Erika" */
  protectedName: string;
  line: string;
  members: Member[];
  verificationTtlMs: number;
  createdAt: number;
  activeCallId: string | null;
  callIds: string[];
  messages: { at: number; from: string; text: string }[];
  lastNotice?: { at: number; tone: "good" | "warn"; text: string };
  alerts: IncidentReport[];
}

export interface Invite {
  code: string;
  householdId: string;
  memberId: string;
  expiresAt: number;
  used: boolean;
}

export interface Verification {
  id: string;
  callId: string;
  householdId: string;
  memberId: string;
  nonce: string;
  createdAt: number;
  expiresAt: number;
  status: "pending" | "confirmed" | "denied" | "expired" | "superseded";
  decidedAt?: number;
  delivered: boolean;
  question: string;
  claim: ClaimSummary;
  proof?: ApprovalProof;
}

export interface Call {
  id: string;
  shortId: string;
  /** secret the caller's client presents. Grants caller rights only. */
  token: string;
  householdId: string;
  state: CallState;
  outcome?: CallOutcome;
  stateHistory: { state: CallState; at: number }[];
  startedAt: number;
  endedAt?: number;
  lang: Lang | null;
  mode: "voice" | "text";
  brain: Brain;
  callerId: string | null;
  callerIdMatchesMember?: string;
  /** set when the call came in over the telephone network. Server side only: no view carries it. */
  phone?: { sipCallId: string };
  transcript: TranscriptLine[];
  timeline: TimelineStep[];
  signals: Signal[];
  claim?: ClaimSummary;
  verifications: Verification[];
  activeVerificationId: string | null;
  message?: { text: string; from?: string; callbackNumber?: string };
  report?: IncidentReport;
  askedForName: number;
  callerTurns: number;
}

/** Proof that approvals.ts accepted a signed decision. Cannot be constructed outside this module pair. */
const ACCEPTED: unique symbol = Symbol("hilde.accepted-approval");
export interface AcceptedApproval {
  readonly [ACCEPTED]: true;
  readonly callId: string;
  readonly requestId: string;
  readonly memberId: string;
  readonly decision: "confirm" | "deny";
  readonly proof: ApprovalProof;
}
/** Only approvals.ts calls this, after all checks. */
export function mintAcceptedApproval(a: Omit<AcceptedApproval, typeof ACCEPTED>): AcceptedApproval {
  return Object.freeze({ ...a, [ACCEPTED]: true as const });
}

const ALLOWED: Record<CallState, CallState[]> = {
  screening: ["verifying", "ended"],
  verifying: ["ringing_oma", "ended"],
  ringing_oma: ["connected", "ended"],
  connected: ["ended"],
  ended: [],
};

export class IllegalTransition extends Error {}

/* ----------------------------------------------------------------------------------------------
 * Store
 * -------------------------------------------------------------------------------------------- */

export const STAGE_HOUSEHOLD_ID = "stage";
const MAX_SANDBOXES = 400;
const SANDBOX_TTL_MS = 3 * 60 * 60 * 1000;

export class Store {
  households = new Map<string, Household>();
  byLine = new Map<string, string>();
  calls = new Map<string, Call>();
  verifications = new Map<string, Verification>();
  invites = new Map<string, Invite>();
  /** called after every change to a household's visible state */
  onChange: (householdId: string) => void = () => {};
  now: () => number = () => Date.now();

  constructor() {
    this.addHousehold({
      id: STAGE_HOUSEHOLD_ID,
      kind: "stage",
      protectedName: "Oma Erika",
      line: "OMA",
      members: [
        { id: "sebastian", name: "Sebastian", relation: "grandson", number: "+43 660 555 0142", publicKeyJwk: null, simulated: false },
        { id: "maria", name: "Maria", relation: "daughter", number: "+43 660 555 0117", publicKeyJwk: null, simulated: false },
      ],
      verificationTtlMs: 25_000,
    });
  }

  private addHousehold(h: Pick<Household, "id" | "kind" | "protectedName" | "line" | "members" | "verificationTtlMs">): Household {
    const hh: Household = { ...h, createdAt: this.now(), activeCallId: null, callIds: [], messages: [], alerts: [] };
    this.households.set(hh.id, hh);
    this.byLine.set(hh.line.toUpperCase(), hh.id);
    return hh;
  }

  createSandbox(opts: { verificationTtlMs?: number }): Household {
    this.sweep();
    if (this.households.size > MAX_SANDBOXES) {
      // Full: make room by dropping the oldest practice household that has no call running.
      // (A Map keeps insertion order, so the first one found is the oldest.)
      const idle = [...this.households.values()].find((h) => h.kind === "sandbox" && !h.activeCallId);
      if (!idle) throw new Error("too many practice households");
      this.drop(idle);
    }
    let line = shortCode(5);
    while (this.byLine.has(line)) line = shortCode(5);
    const ttl = typeof opts.verificationTtlMs === "number" && Number.isFinite(opts.verificationTtlMs) ? opts.verificationTtlMs : 25_000;
    return this.addHousehold({
      id: `sb_${randomId(9)}`,
      kind: "sandbox",
      protectedName: "Oma Erika",
      line,
      members: [
        { id: "lukas", name: "Lukas Gruber", relation: "grandson", number: "+43 660 555 0142", publicKeyJwk: null, simulated: false },
        { id: "maria", name: "Maria Gruber", relation: "daughter", number: "+43 660 555 0117", publicKeyJwk: null, simulated: false },
      ],
      verificationTtlMs: Math.min(60_000, Math.max(1_500, Math.round(ttl))),
    });
  }

  /** drop practice households older than three hours */
  private sweep() {
    const cutoff = this.now() - SANDBOX_TTL_MS;
    for (const h of [...this.households.values()]) {
      if (h.kind !== "sandbox" || h.createdAt > cutoff || h.activeCallId) continue;
      this.drop(h);
    }
  }

  /** remove a practice household and everything that belongs to it */
  private drop(h: Household) {
    for (const id of h.callIds) {
      const c = this.calls.get(id);
      if (c) for (const v of c.verifications) this.verifications.delete(v.id);
      this.calls.delete(id);
    }
    for (const [code, inv] of this.invites) if (inv.householdId === h.id) this.invites.delete(code);
    this.byLine.delete(h.line.toUpperCase());
    this.households.delete(h.id);
  }

  householdByLine(line: unknown): Household | null {
    if (typeof line !== "string") return null;
    const id = this.byLine.get(line.trim().toUpperCase());
    return id ? (this.households.get(id) ?? null) : null;
  }

  member(h: Household, memberId: unknown): Member | null {
    return typeof memberId === "string" ? (h.members.find((m) => m.id === memberId) ?? null) : null;
  }

  /* ---------------------------------------------- calls ---------------------------------------------- */

  startCall(h: Household, opts: { callerId: string | null; mode: "voice" | "text"; brain: Brain; lang: Lang | null; phone?: { sipCallId: string } }): Call {
    if (h.activeCallId) throw new Error("line busy");
    const at = this.now();
    const call: Call = {
      id: `c_${randomId(12)}`,
      shortId: shortCode(4),
      token: randomId(24),
      householdId: h.id,
      state: "screening",
      stateHistory: [{ state: "screening", at }],
      startedAt: at,
      lang: opts.lang,
      mode: opts.mode,
      brain: opts.brain,
      callerId: opts.callerId,
      ...(opts.phone ? { phone: { sipCallId: opts.phone.sipCallId } } : {}),
      transcript: [],
      timeline: [],
      signals: [],
      verifications: [],
      activeVerificationId: null,
      askedForName: 0,
      callerTurns: 0,
    };
    if (opts.callerId) {
      const digits = opts.callerId.replace(/\D/g, "").replace(/^00/, "");
      const hit = h.members.find((m) => {
        const md = m.number.replace(/\D/g, "");
        return digits.length >= 7 && (md === digits || md.endsWith(digits.replace(/^0/, "")) || digits.endsWith(md.replace(/^43/, "")));
      });
      if (hit) call.callerIdMatchesMember = hit.name.split(" ")[0];
    }
    this.calls.set(call.id, call);
    h.activeCallId = call.id;
    h.callIds.push(call.id);
    return call;
  }

  private transition(call: Call, next: CallState) {
    if (!ALLOWED[call.state].includes(next)) {
      throw new IllegalTransition(`illegal transition ${call.state} -> ${next} (call ${call.shortId})`);
    }
    call.state = next;
    call.stateHistory.push({ state: next, at: this.now() });
  }

  /** screening -> verifying */
  beginVerification(call: Call, member: Member, claim: ClaimSummary, question: string): Verification {
    const h = this.households.get(call.householdId)!;
    this.transition(call, "verifying");
    const at = this.now();
    const v: Verification = {
      id: `v_${randomId(12)}`,
      callId: call.id,
      householdId: h.id,
      memberId: member.id,
      nonce: randomId(24),
      createdAt: at,
      expiresAt: at + h.verificationTtlMs,
      status: "pending",
      delivered: false,
      question,
      claim,
    };
    call.verifications.push(v);
    call.activeVerificationId = v.id;
    this.verifications.set(v.id, v);
    return v;
  }

  /**
   * THE DOOR. verifying -> ringing_oma on an accepted "confirm"; verifying -> ended on an accepted "deny".
   * Throws unless the approval is genuine (minted by approvals.ts) and belongs to this call's active request.
   */
  applyApproval(call: Call, approval: AcceptedApproval) {
    if (approval?.[ACCEPTED] !== true) throw new IllegalTransition("approval was not accepted by the verifier");
    if (approval.callId !== call.id) throw new IllegalTransition("approval belongs to another call");
    if (call.state !== "verifying" || call.activeVerificationId !== approval.requestId) {
      throw new IllegalTransition("call is not waiting for this approval");
    }
    call.activeVerificationId = null;
    if (approval.decision === "confirm") {
      this.transition(call, "ringing_oma");
    } else {
      this.finish(call, "blocked_by_family");
    }
  }

  /** ringing_oma -> connected. Only reachable after applyApproval(confirm). */
  connect(call: Call) {
    this.transition(call, "connected");
  }

  /** any state -> ended */
  finish(call: Call, outcome: CallOutcome) {
    if (call.state === "ended") return;
    this.transition(call, "ended");
    call.outcome = outcome;
    call.endedAt = this.now();
    for (const v of call.verifications) {
      if (v.status === "pending") v.status = outcome === "unverified_no_answer" ? "expired" : "superseded";
    }
    call.activeVerificationId = null;
    const h = this.households.get(call.householdId);
    if (h && h.activeCallId === call.id) h.activeCallId = null;
  }

  /* ---------------------------------------------- log ---------------------------------------------- */

  step(call: Call, kind: StepKind, actor: TimelineStep["actor"], title: string, tone: TimelineStep["tone"] = "neutral", detail?: string) {
    call.timeline.push({ id: `s${call.timeline.length + 1}`, at: this.now(), kind, actor, title, detail, tone });
  }

  /** adds the signal unless one of the same kind and source exists. Returns true when it is new for this call (any source). */
  addSignal(call: Call, s: Signal): boolean {
    const isNewKind = !call.signals.some((x) => x.kind === s.kind);
    if (!call.signals.some((x) => x.kind === s.kind && x.source === s.source)) call.signals.push(s);
    return isNewKind;
  }

  signalKinds(call: Call): SignalKind[] {
    return [...new Set(call.signals.map((s) => s.kind))];
  }

  say(call: Call, who: TranscriptLine["who"], text: string, final = true, id?: string): TranscriptLine {
    const t = text.replace(/\s+/g, " ").trim();
    if (id) {
      const existing = call.transcript.find((l) => l.id === id);
      if (existing) {
        existing.text = t;
        existing.final = final;
        return existing;
      }
    }
    const lineRec: TranscriptLine = { id: id ?? `t${call.transcript.length + 1}_${randomId(3)}`, at: this.now(), who, text: t, final };
    call.transcript.push(lineRec);
    return lineRec;
  }

  changed(householdId: string) {
    this.onChange(householdId);
  }

  /* ---------------------------------------------- views ---------------------------------------------- */

  memberPublic(m: Member, online: boolean): MemberPublic {
    return { id: m.id, name: m.name.split(" ")[0]!, relation: m.relation, enrolled: !!m.publicKeyJwk, online, simulated: m.simulated };
  }

  householdPublic(h: Household, onlineMembers: Set<string>): HouseholdPublic {
    return {
      id: h.id,
      kind: h.kind,
      protectedName: h.protectedName,
      line: h.line,
      members: h.members.map((m) => this.memberPublic(m, onlineMembers.has(m.id))),
    };
  }

  verificationView(h: Household, v: Verification, opts: { withChallenge: boolean }): VerificationView {
    const m = h.members.find((x) => x.id === v.memberId);
    return {
      id: v.id,
      callId: v.callId,
      memberId: v.memberId,
      memberName: m ? m.name.split(" ")[0]! : v.memberId,
      status: v.status,
      question: v.question,
      claim: v.claim,
      createdAt: v.createdAt,
      expiresAt: v.expiresAt,
      decidedAt: v.decidedAt,
      delivered: v.delivered,
      proof: v.proof,
      ...(opts.withChallenge && v.status === "pending"
        ? {
            challenge: approvalChallenge({
              householdId: v.householdId,
              callId: v.callId,
              requestId: v.id,
              memberId: v.memberId,
              nonce: v.nonce,
              expiresAt: v.expiresAt,
            }),
          }
        : {}),
    };
  }

  callView(h: Household, c: Call): CallView {
    return {
      id: c.id,
      shortId: c.shortId,
      state: c.state,
      outcome: c.outcome,
      startedAt: c.startedAt,
      endedAt: c.endedAt,
      lang: c.lang,
      mode: c.mode,
      brain: c.brain,
      callerId: c.callerId,
      callerIdMatchesMember: c.callerIdMatchesMember,
      transcript: c.transcript.slice(-40),
      timeline: c.timeline.slice(-40),
      signals: c.signals,
      claim: c.claim,
      verifications: c.verifications.map((v) => this.verificationView(h, v, { withChallenge: false })),
      message: c.message,
      report: c.report,
    };
  }

  private summary(c: Call): CallSummary {
    return { id: c.id, shortId: c.shortId, startedAt: c.startedAt, endedAt: c.endedAt, outcome: c.outcome, headline: c.report?.headline ?? outcomeHeadline(c.outcome) };
  }

  stageView(h: Household, onlineMembers: Set<string>, env: { origin: string; voiceReady: boolean }): StageView {
    const active = h.activeCallId ? this.calls.get(h.activeCallId) : undefined;
    const ended = h.callIds
      .map((id) => this.calls.get(id))
      .filter((c): c is Call => !!c && c.state === "ended");
    const last = ended[ended.length - 1];
    return {
      role: "stage",
      household: this.householdPublic(h, onlineMembers),
      activeCall: active ? this.callView(h, active) : null,
      lastCall: last ? this.callView(h, last) : null,
      history: ended.slice(-8).reverse().map((c) => this.summary(c)),
      callUrl: `${env.origin}/call/${h.line}`,
      voiceReady: env.voiceReady,
      serverTime: this.now(),
    };
  }

  ownerView(h: Household, onlineMembers: Set<string>, env: { origin: string; voiceReady: boolean }): OwnerView {
    return { role: "owner", household: this.householdPublic(h, onlineMembers), stage: this.stageView(h, onlineMembers, env), serverTime: this.now() };
  }

  familyView(h: Household, me: Member, onlineMembers: Set<string>): FamilyView {
    const active = h.activeCallId ? this.calls.get(h.activeCallId) : undefined;
    const pending = active?.verifications.find((v) => v.status === "pending" && v.memberId === me.id && v.id === active.activeVerificationId);
    return {
      role: "family",
      household: this.householdPublic(h, onlineMembers),
      me: this.memberPublic(me, true),
      pending: pending ? this.verificationView(h, pending, { withChallenge: true }) : null,
      activeCall: active ? { id: active.id, shortId: active.shortId, state: active.state, startedAt: active.startedAt } : null,
      alerts: h.alerts.slice(-10).reverse(),
      serverTime: this.now(),
    };
  }

  omaView(h: Household, onlineMembers: Set<string>): OmaView {
    const active = h.activeCallId ? this.calls.get(h.activeCallId) : undefined;
    let status: OmaView["status"] = "quiet";
    let call: OmaView["call"];
    if (active) {
      if (active.state === "ringing_oma" || active.state === "connected") {
        status = active.state === "ringing_oma" ? "ringing" : "in_call";
        const v = active.verifications.find((x) => x.status === "confirmed");
        const m = v ? h.members.find((x) => x.id === v.memberId) : undefined;
        call = {
          id: active.id,
          shortId: active.shortId,
          verifiedName: m ? m.name.split(" ")[0]! : "Family",
          relation: m?.relation ?? "family",
          verifiedHow: "Bestätigt auf dem eigenen Telefon · confirmed on their own phone",
        };
      } else {
        status = "hilde_on_call";
      }
    }
    return {
      role: "oma",
      household: this.householdPublic(h, onlineMembers),
      status,
      call,
      lastNotice: h.lastNotice,
      messages: h.messages.slice(-5).reverse(),
      serverTime: this.now(),
    };
  }

  callerView(c: Call): CallerView {
    const phase: CallerView["phase"] =
      c.state === "screening" ? "talking" : c.state === "verifying" ? "on_hold" : c.state === "ringing_oma" ? "ringing_through" : c.state === "connected" ? "connected" : "ended";
    return {
      role: "caller",
      callId: c.id,
      phase,
      mode: c.mode,
      // only what was said on the line: the caller's own words and what was said to the caller
      transcript: c.transcript.slice(-30),
      serverTime: this.now(),
    };
  }
}

export function outcomeHeadline(o: CallOutcome | undefined): string {
  switch (o) {
    case "blocked_by_family":
      return "Blocked: the real relative said it was not them";
    case "unverified_no_answer":
      return "Not connected: nobody confirmed";
    case "message_taken":
      return "Message taken";
    case "ended_by_policy":
      return "Refused and ended by Hilde";
    case "caller_hung_up":
      return "Caller hung up";
    case "completed":
      return "Verified call, put through";
    case "not_answered":
      return "Verified call rang, nobody picked up";
    case "error":
      return "Call ended with an error";
    default:
      return "Call in progress";
  }
}
