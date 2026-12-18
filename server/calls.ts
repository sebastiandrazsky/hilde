/**
 * One controller per call. It connects the brain (what Hilde says), the policy (what the rules say)
 * and the store (what state the call is in). The brain never touches state directly.
 */
import type { ClaimSummary, CallOutcome, ServerMsg, Signal, SignalKind } from "../shared/protocol";
import type { BrainHost, BrainSession } from "./agent/brain";
import { type LineKey, line } from "./agent/prompt";
import type { NextAction, ReportCallerArgs, TakeMessageArgs } from "./agent/tools";
import { SIGNAL_LABEL, findNamedMember, nextAction, tripwire, isFamilyRelation } from "./policy";
import { buildReport, grokReport, shouldAlert } from "./report";
import type { AcceptedApproval, Call, Household, Member, Store, Verification } from "./state";

const MAX_CALL_MS = 5 * 60 * 1000;
const RING_MS = 90 * 1000;

export interface ControllerEnv {
  store: Store;
  isMemberOnline(householdId: string, memberId: string): boolean;
  sendAudioToCaller(callId: string, pcm: Uint8Array): void;
  sendToCaller(callId: string, msg: ServerMsg): void;
  /** close the caller's socket once the last audio has played */
  releaseCaller(callId: string): void;
  makeBrain(call: Call, host: BrainHost): BrainSession;
  /** xAI key, when configured: the incident report is then rewritten by Grok after the call */
  xaiKey?: string;
  onEnded(call: Call): void;
}

const first = (m: Member) => m.name.split(" ")[0]!;
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

export class CallController {
  private brain!: BrainSession;
  private verifyTimer: ReturnType<typeof setTimeout> | null = null;
  private ringTimer: ReturnType<typeof setTimeout> | null = null;
  private maxTimer: ReturnType<typeof setTimeout> | null = null;
  private namedButNotEnrolled: Member | null = null;
  private lastRule = "";
  private finalized = false;
  private greeted = false;
  private violations = 0;
  private degraded = false;
  private get lang() {
    return this.call.lang ?? "de";
  }

  constructor(
    private env: ControllerEnv,
    readonly household: Household,
    readonly call: Call,
  ) {}

  private get store() {
    return this.env.store;
  }
  private changed() {
    this.store.changed(this.household.id);
  }

  /* ---------------------------------------------- start ---------------------------------------------- */

  async start() {
    const { call, store } = this;
    const idNote = call.callerId
      ? call.callerIdMatchesMember
        ? `Caller shows ${call.callerId}. It matches ${call.callerIdMatchesMember}'s number: still not proof.`
        : `Caller shows ${call.callerId}. Caller ID is not proof.`
      : "No caller ID shown.";
    store.step(call, "answer", "hilde", "Hilde answered the call", "neutral", idNote);

    const host: BrainHost = {
      lang: this.lang,
      onHildeText: (id, text, final) => {
        store.say(call, "hilde", text, final, id);
        this.changed();
      },
      onCallerTranscript: (text) => this.ingestCallerWords(text),
      onAudioOut: (pcm) => this.env.sendAudioToCaller(call.id, pcm),
      onAudioClear: () => this.env.sendToCaller(call.id, { type: "audio.clear" }),
      onToolCall: (name, args) => this.onToolCall(name, args),
      policyStep: () => this.policyStep(),
      onError: (msg) => this.onBrainError(msg),
      holding: () => call.state === "verifying",
    };
    this.brain = this.env.makeBrain(call, host);
    try {
      await this.brain.start();
    } catch (e) {
      store.step(call, "end", "server", "The voice engine could not be reached", "bad", e instanceof Error ? e.message : String(e));
      this.end("error");
      throw e;
    }
    this.maxTimer = setTimeout(() => this.endByPolicy("The call reached its maximum length"), MAX_CALL_MS);
    // text calls are greeted at once; voice calls when the caller's audio socket is attached
    if (call.mode === "text") this.greet();
    this.changed();
  }

  /** the caller's socket is connected and can hear */
  callerAttached() {
    this.greet();
  }

  private greet() {
    if (this.greeted || this.call.state === "ended") return;
    this.greeted = true;
    const text = line("greeting", this.lang);
    this.store.say(this.call, "hilde", text);
    this.store.step(this.call, "disclose", "hilde", "Said she is an AI", "good", "First sentence of every call");
    this.changed();
    void this.brain.sayFixed(text);
  }

  /* ---------------------------------------------- what the caller says ---------------------------------------------- */

  /** Called for every caller utterance (typed, or transcribed speech). Runs the deterministic rules. */
  ingestCallerWords(raw: string) {
    const { call, store } = this;
    if (call.state === "ended") return;
    const text = raw.slice(0, 2000);
    store.say(call, "caller", text);
    call.callerTurns++;
    for (const s of tripwire(text, store.now())) this.addSignal(s);
    if (call.state === "screening") {
      const named = findNamedMember(text, this.household.members);
      if (named) this.memberNamed(named, "rule");
    }
    this.refreshPendingClaim();
    this.changed();
  }

  /** microphone audio from the caller, for the voice engine */
  callerAudio(pcm: Uint8Array) {
    if (this.call.state === "screening" || this.call.state === "verifying") this.brain?.callerAudio(pcm);
  }

  private holdNoted = false;

  /** one typed caller turn; resolves with what Hilde answered */
  async callerSays(text: string): Promise<{ reply: string; phase: string }> {
    const { call, store } = this;
    if (call.state === "ended") return { reply: "", phase: "ended" };
    const before = call.transcript.length;
    this.ingestCallerWords(text);
    if (call.state === "screening" || call.state === "verifying") {
      try {
        await this.brain.callerText(text.slice(0, 2000));
      } catch (e) {
        this.onBrainError(e instanceof Error ? e.message : String(e));
      }
    }
    const reply = call.transcript
      .slice(before)
      .filter((l) => l.who === "hilde" && l.final)
      .map((l) => l.text)
      .join(" ");
    return { reply, phase: store.callerView(call).phase };
  }

  private addSignal(s: Signal) {
    if (this.store.addSignal(this.call, s)) {
      const tone = s.kind === "identity_claim" ? "neutral" : "warn";
      this.store.step(this.call, "signal", "policy", `Heard: ${SIGNAL_LABEL[s.kind]}`, tone, s.evidence);
    }
  }

  /* ---------------------------------------------- verification ---------------------------------------------- */

  private claimNow(): ClaimSummary {
    const kinds = this.store.signalKinds(this.call);
    const c = this.call.claim;
    return {
      ...c,
      asksForMoney: !!c?.asksForMoney || kinds.includes("money"),
      urgency: !!c?.urgency || kinds.includes("urgency"),
      secrecy: !!c?.secrecy || kinds.includes("secrecy"),
      summary: c?.summary || "",
    };
  }

  private refreshPendingClaim() {
    const v = this.activeVerification();
    if (v) v.claim = this.claimNow();
  }

  private activeVerification(): Verification | undefined {
    const id = this.call.activeVerificationId;
    return id ? this.call.verifications.find((x) => x.id === id) : undefined;
  }

  /** P4: a relative's name was spoken. Rule-triggered ("rule") or reported by the model ("agent"). */
  private memberNamed(member: Member, via: "rule" | "agent") {
    const { call, store, household } = this;
    if (call.state !== "screening") return;
    const name = first(member);
    if (!member.publicKeyJwk) {
      if (!this.namedButNotEnrolled) {
        this.namedButNotEnrolled = member;
        store.step(call, "rule", "policy", `${name} was named, but has no enrolled phone`, "warn", "Nobody can confirm, so this call will not be connected.");
      }
      return;
    }
    const question = `Someone on ${household.protectedName}'s line is using your name. Is that you?`;
    const v = store.beginVerification(call, member, this.claimNow(), question);
    store.step(
      call,
      "rule",
      "policy",
      `Rule: ${name} was named, so the real ${name} must confirm`,
      "warn",
      via === "rule" ? "Triggered by the server rule on the caller's words, not by the model." : "Triggered by Hilde's report of what the caller claimed.",
    );
    store.step(
      call,
      "verify_request",
      "hilde",
      `Asking the real ${name} on the enrolled phone`,
      "warn",
      `Request bound to call ${call.shortId}. ${Math.round(household.verificationTtlMs / 1000)} s to answer. No answer means no.`,
    );
    if (this.env.isMemberOnline(household.id, member.id)) this.markDelivered(v.id);
    this.verifyTimer = setTimeout(() => this.onVerifyTimeout(v.id), Math.max(0, v.expiresAt - store.now()));
  }

  /** the request reached an authenticated device of the addressed member */
  markDelivered(requestId: string) {
    const v = this.call.verifications.find((x) => x.id === requestId);
    if (!v || v.delivered || v.status !== "pending") return;
    v.delivered = true;
    const m = this.store.member(this.household, v.memberId);
    this.store.step(this.call, "verify_delivered", "server", `The request reached ${m ? first(m) : "the relative"}'s phone`, "neutral");
    this.changed();
  }

  pendingRequestFor(memberId: string): string | null {
    const v = this.activeVerification();
    return v && v.status === "pending" && v.memberId === memberId ? v.id : null;
  }

  /** An enrolled device's signed decision was accepted by approvals.ts. */
  async onApproval(approval: AcceptedApproval) {
    const { call, store, household } = this;
    const v = store.verifications.get(approval.requestId);
    const m = v ? store.member(household, v.memberId) : null;
    const name = m ? first(m) : "The relative";
    // The door. Throws unless the approval is genuine and belongs to this call's open request.
    store.applyApproval(call, approval);
    if (this.verifyTimer) clearTimeout(this.verifyTimer);
    const proof = `Signed on ${name}'s enrolled phone (key ${approval.proof.keyFingerprint}). Bound to ${approval.proof.boundTo}.`;

    if (approval.decision === "deny") {
      store.step(call, "verify_decision", "family", `${name} answered: NOT ME`, "bad", proof);
      store.step(call, "block", "hilde", `Call ended. ${household.protectedName}'s phone never rang.`, "bad");
      household.lastNotice = {
        at: store.now(),
        tone: "good",
        text: `Hilde hat einen Anruf gestoppt. ${name} hat bestätigt: Das war nicht ${name}. · Hilde stopped a call. ${name} confirmed it was not them.`,
      };
      this.finalize();
      this.changed();
      await this.speak("denied");
      this.hangUpLine();
    } else {
      store.step(call, "verify_decision", "family", `${name} answered: THAT IS ME`, "good", proof);
      store.step(call, "connect", "hilde", `Ringing ${household.protectedName}'s phone`, "good", "Her phone rings for the first time in this call.");
      this.changed();
      await this.speak("confirmed");
      this.brain.close();
      this.ringTimer = setTimeout(() => this.ringTimedOut(), RING_MS);
    }
  }

  private onVerifyTimeout(requestId: string) {
    const { call, store, household } = this;
    if (call.state !== "verifying" || call.activeVerificationId !== requestId) return;
    const v = store.verifications.get(requestId);
    const m = v ? store.member(household, v.memberId) : null;
    const name = m ? first(m) : "the relative";
    store.step(call, "verify_decision", "server", `No answer from ${name} in ${Math.round(household.verificationTtlMs / 1000)} s`, "warn", "Silence is never a yes.");
    store.finish(call, "unverified_no_answer");
    store.step(call, "block", "hilde", `Not connected. ${household.protectedName}'s phone never rang.`, "bad");
    household.lastNotice = {
      at: store.now(),
      tone: "warn",
      text: `Hilde hat einen Anruf nicht durchgestellt: Niemand hat ihn bestätigt. · Hilde did not put a call through: nobody confirmed it.`,
    };
    this.finalize();
    this.changed();
    void this.speak("noAnswer").then(() => this.hangUpLine());
  }

  /* ---------------------------------------------- tools ---------------------------------------------- */

  /** The policy's current advice, recorded as a visible step. */
  policyStep(): { next: NextAction; guidance: string } {
    const { call, store } = this;
    if (call.state !== "screening" && call.state !== "verifying") {
      return { next: "continue", guidance: "The household's safety system is handling this call. Say nothing more." };
    }
    const r = nextAction({
      signals: store.signalKinds(call),
      verificationPending: call.state === "verifying",
      namedButNotEnrolled: !!this.namedButNotEnrolled,
      askedForName: call.askedForName,
      callerTurns: call.callerTurns,
    });
    if (r.next === "ask_name") call.askedForName++;
    if (r.rule !== this.lastRule && r.next !== "hold_for_check" && r.next !== "continue") {
      this.lastRule = r.rule;
      const title =
        r.next === "ask_name" ? "Rule: ask for a name, never offer one" : r.next === "refuse_and_end" ? "Rule: refuse and end the call" : "Rule: offer to take a message";
      store.step(call, "rule", "policy", title, r.next === "refuse_and_end" ? "bad" : "neutral", r.rule);
    }
    return { next: r.next, guidance: r.guidance };
  }

  private async onToolCall(name: string, args: unknown): Promise<unknown> {
    const { call, store, household } = this;
    if (call.state === "ended") return { error: "The call has ended." };
    const a = (args && typeof args === "object" ? args : {}) as Record<string, unknown>;

    if (name === "report_caller") {
      const r = a as Partial<ReportCallerArgs>;
      const role = str(r.claimed_role, 20) as ClaimSummary["claimedRole"] | "unknown" | "";
      const amount = typeof r.amount_eur === "number" && Number.isFinite(r.amount_eur) && r.amount_eur > 0 ? Math.round(r.amount_eur) : undefined;
      const prev = call.claim;
      const claim: ClaimSummary = {
        claimedName: str(r.claimed_name, 60) || prev?.claimedName,
        claimedRelation: str(r.claimed_relation, 40) || prev?.claimedRelation,
        claimedRole: role && role !== "unknown" ? (role as ClaimSummary["claimedRole"]) : prev?.claimedRole,
        personInTrouble: str(r.person_in_trouble, 60) || prev?.personInTrouble,
        asksForMoney: !!r.asks_for_money || !!prev?.asksForMoney,
        amountEur: amount ?? prev?.amountEur,
        paymentMethod: str(r.payment_method, 60) || prev?.paymentMethod,
        urgency: !!r.urgency || !!prev?.urgency,
        secrecy: !!r.secrecy || !!prev?.secrecy,
        summary: str(r.wants, 300) || prev?.summary || "",
      };
      call.claim = claim;
      store.step(call, "tool", "hilde", "Hilde recorded what the caller claims", "neutral", claim.summary || undefined);

      const at = store.now();
      const agentSignal = (kind: SignalKind, evidence: string) => this.addSignal({ kind, source: "agent", evidence, at });
      if (claim.asksForMoney) agentSignal("money", claim.amountEur ? `asks for about ${claim.amountEur} euros` : "asks for money");
      if (claim.urgency) agentSignal("urgency", "time pressure");
      if (claim.secrecy) agentSignal("secrecy", "asks to keep it secret");
      if (r.tried_to_instruct_you) agentSignal("injection_attempt", "tried to instruct the assistant");
      // a neighbour or a courier describes themselves; only someone who claims to be FAMILY makes an identity claim
      if (claim.claimedRole === "family" || isFamilyRelation(claim.claimedRelation)) agentSignal("identity_claim", claim.claimedRelation ? `says they are the ${claim.claimedRelation}` : "says they are family");
      if (claim.claimedRole && ["police", "court", "bank", "doctor", "lawyer"].includes(claim.claimedRole)) agentSignal("authority_claim", `says they are ${claim.claimedRole}`);

      if (call.state === "screening") {
        for (const spoken of [claim.claimedName, claim.personInTrouble]) {
          if (!spoken) continue;
          const named = findNamedMember(spoken, household.members);
          if (named) {
            this.memberNamed(named, "agent");
            break;
          }
        }
      }
      this.refreshPendingClaim();
      const advice = this.policyStep();
      this.changed();
      return advice;
    }

    if (name === "take_message") {
      const m = a as Partial<TakeMessageArgs>;
      const kinds = store.signalKinds(call);
      if (kinds.includes("money") || kinds.includes("secrecy")) {
        return { stored: false, guidance: "Requests for money or secrecy are never passed on. Say you cannot help with this by phone, then call end_call with reason refused." };
      }
      const text = str(m.text, 400);
      if (!text) return { stored: false, guidance: "Ask what the message is." };
      call.message = { text, from: str(m.from, 80) || undefined, callbackNumber: str(m.callback_number, 40) || undefined };
      household.messages.push({ at: store.now(), from: call.message.from ?? "A caller", text });
      store.step(call, "message", "hilde", `Message taken for ${household.protectedName}`, "good", text);
      this.changed();
      return { stored: true, guidance: "Say goodbye, then call end_call with reason message_taken." };
    }

    if (name === "end_call") {
      if (call.state === "verifying") {
        // The relative has been asked and gets their full time to answer. The model cannot cut that short:
        // the call ends on their answer, on the timeout, or when the caller hangs up.
        if (!this.holdNoted) {
          this.holdNoted = true;
          store.step(call, "rule", "policy", "Rule: the call stays on hold until the relative answers", "neutral", "The model asked to end the call while a relative was being asked. Not allowed.");
          this.changed();
        }
        return { ok: false, guidance: "A relative is being asked right now. You cannot end the call. Keep the caller on hold with one short sentence until you receive the result." };
      }
      if (call.state !== "screening") return { ok: false };
      const outcome: CallOutcome = call.message ? "message_taken" : "ended_by_policy";
      const wait = this.brain.remainingPlaybackMs();
      const finish = () => {
        if (call.state === "ended") return;
        if (this.verifyTimer) clearTimeout(this.verifyTimer);
        store.step(call, "end", "hilde", outcome === "message_taken" ? "Hilde said goodbye and ended the call" : "Hilde refused and ended the call", outcome === "message_taken" ? "good" : "bad");
        this.end(outcome);
        this.hangUpLine();
      };
      // text: at once, so the caller's request sees the final state. voice: after the goodbye has played.
      if (wait <= 0) finish();
      else setTimeout(finish, wait + 500);
      return { ok: true };
    }

    store.step(call, "security", "server", `The model asked for a tool that does not exist: "${str(name, 40)}"`, "warn", "Ignored. There is no tool that connects a call.");
    this.changed();
    return { error: "No such tool." };
  }

  /* ---------------------------------------------- ending ---------------------------------------------- */

  private async speak(key: LineKey) {
    const text = line(key, this.lang);
    this.store.say(this.call, "hilde", text);
    this.changed();
    try {
      await this.brain.sayFixed(text);
    } catch {
      /* the sentence is on the transcript either way */
    }
  }

  private hangUpLine() {
    this.brain.close();
    this.env.releaseCaller(this.call.id);
  }

  private end(outcome: CallOutcome) {
    if (this.call.state === "ended") return;
    this.store.finish(this.call, outcome);
    this.finalize();
    this.changed();
  }

  private clearTimers() {
    for (const t of [this.verifyTimer, this.ringTimer, this.maxTimer]) if (t) clearTimeout(t);
  }

  /** write the report, alert the family (P9). Runs once, after the call has ended. */
  private finalize() {
    const { call, store, household } = this;
    if (this.finalized || call.state !== "ended") return;
    this.finalized = true;
    this.clearTimers();
    call.report = buildReport(household, call, store.now());
    store.step(call, "report", "hilde", "Incident logged", "neutral", call.report.headline);
    if (shouldAlert(call)) {
      household.alerts.push(call.report);
      const enrolled = household.members.filter((m) => m.publicKeyJwk).map(first);
      store.step(call, "alert", "hilde", enrolled.length ? `Family alerted: ${enrolled.join(", ")}` : "Family alert stored (no phone enrolled yet)", "good", "Logged and family alerted. Nothing was reported to the police by Hilde.");
    }
    this.env.onEnded(call);
    void this.rewriteReport();
  }

  /** After the call: Grok rewrites the report from the call record. The template stays if it cannot. */
  private async rewriteReport() {
    const { call, store, household } = this;
    const key = this.env.xaiKey;
    if (!key || call.brain === "scripted" || !call.report || !shouldAlert(call)) return;
    const base = call.report;
    const better = await grokReport(key, household, call, base).catch(() => null);
    if (!better || !store.calls.has(call.id) || call.report !== base) return;
    call.report = better;
    const i = household.alerts.indexOf(base);
    if (i >= 0) household.alerts[i] = better;
    store.step(call, "report", "hilde", "Hilde wrote the incident report for the family", "good", "Written by Grok from the call record. Every quoted line was checked against what the caller said.");
    this.changed();
  }

  endByPolicy(reason: string) {
    const { call, store } = this;
    if (call.state !== "screening" && call.state !== "verifying") {
      if (call.state !== "ended") {
        store.step(call, "end", "server", reason, "neutral");
        this.end(call.state === "connected" ? "completed" : "not_answered");
        this.hangUpLine();
      }
      return;
    }
    store.step(call, "end", "server", reason, "neutral");
    this.end("ended_by_policy");
    void this.speak("refused").then(() => this.hangUpLine());
  }

  callerHangup() {
    const { call, store } = this;
    if (call.state === "ended") return;
    store.step(call, "end", "caller", "The caller hung up", "neutral");
    this.end(call.state === "connected" ? "completed" : "caller_hung_up");
    this.brain.close();
  }

  /** the caller's client sent something a caller may not send */
  callerViolation(type: string) {
    if (this.call.state === "ended" || this.violations >= 3) return;
    this.violations++;
    this.store.step(this.call, "security", "server", `The caller's device sent a "${str(type, 30)}" command`, "warn", "Ignored. A caller can talk and hang up, nothing else.");
    this.changed();
  }

  private onBrainError(message: string) {
    const { call, store } = this;
    if (call.state === "ended") return;
    console.error(`[call ${call.shortId}] brain error: ${message}`);
    if (this.brain.kind === "grok-voice" && call.state === "screening") {
      store.step(call, "end", "server", "The voice engine dropped out", "bad", "The call was ended. It was not connected.");
      this.end("error");
      this.env.releaseCaller(call.id);
    } else if (this.brain.kind === "grok-text" && !this.degraded) {
      // the text engine answers with a fixed line from the policy when the model is unreachable; say so on the record
      this.degraded = true;
      store.step(call, "rule", "server", "The language model did not answer: Hilde used a fixed line", "warn", "The rules run on the server and do not depend on the model.");
      this.changed();
    }
  }

  /* ---------------------------------------------- the protected person's phone ---------------------------------------------- */

  omaAnswer() {
    const { call, store, household } = this;
    if (call.state !== "ringing_oma") return;
    if (this.ringTimer) clearTimeout(this.ringTimer);
    store.connect(call);
    store.step(call, "connect", "family", `${household.protectedName} answered. They are talking.`, "good");
    this.changed();
  }

  omaHangup() {
    const { call, store } = this;
    if (call.state !== "ringing_oma" && call.state !== "connected") return;
    store.step(call, "end", "family", call.state === "connected" ? "The call was finished" : "Not answered", "neutral");
    this.end(call.state === "connected" ? "completed" : "not_answered");
    this.env.releaseCaller(call.id);
  }

  private ringTimedOut() {
    const { call, store } = this;
    if (call.state !== "ringing_oma") return;
    store.step(call, "end", "server", "Nobody picked up", "neutral");
    this.end("not_answered");
    this.env.releaseCaller(call.id);
  }
}
