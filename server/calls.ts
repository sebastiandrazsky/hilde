/**
 * One controller per call. It connects the brain (what Hilde says), the policy (what the rules say)
 * and the store (what state the call is in). The brain never touches state directly.
 */
import type { ClaimSummary, CallOutcome, ServerMsg, Signal, SignalKind } from "../shared/protocol";
import type { BrainHost, BrainSession } from "./agent/brain";
import { type LineKey, line } from "./agent/prompt";
import type { NextAction, ReportCallerArgs, TakeMessageArgs } from "./agent/tools";
import { SIGNAL_LABEL, amountInText, findNamedMember, selfIntroduction, nextAction, tripwire, isFamilyRelation } from "./policy";
import { buildReport, grokReport, shouldAlert } from "./report";
import type { AcceptedApproval, Call, Household, Member, Store, Verification } from "./state";

const MAX_CALL_MS = 5 * 60 * 1000;
const RING_MS = 90 * 1000;
/** A call takes at most this many caller turns. Bounds the transcript, the model requests and the report input. */
export const MAX_CALLER_TURNS = 80;
// A call that nobody is on must not hold the household's only line. Checked every few seconds while screening.
/** a voice call whose caller never opened the audio socket */
const VOICE_ATTACH_MS = 15_000;
/** no caller socket and no caller turn for this long (a typed call whose page was closed, or was never opened) */
const IDLE_DETACHED_MS = Number(process.env.HILDE_IDLE_DETACHED_MS ?? 45_000);
/** caller socket open, but no caller turn and no audio for this long (a page left open) */
const IDLE_ATTACHED_MS = Number(process.env.HILDE_IDLE_ATTACHED_MS ?? 120_000);
const WATCH_EVERY_MS = Math.min(5_000, IDLE_DETACHED_MS);
/** what Oma's screen shows of a message: bounded, and never a number to call back */
const SHOWN_MESSAGE_CHARS = 300;
const KEPT_MESSAGES = 20;
/** six or more digits in a row, spaces and the usual separators allowed: a phone number. A date such as 18.12.2026 is left alone. */
const PHONE_NUMBER = /\+?\d(?:[\s\/().-]{0,2}\d){5,}/g;
const hideNumbers = (text: string) =>
  text.replace(PHONE_NUMBER, (m) => (/^\d{1,2}\.\d{1,2}\.\d{2,4}$/.test(m) ? m : "[Telefonnummer: bitte die Familie fragen · phone number: ask the family]"));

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
  private watchTimer: ReturnType<typeof setInterval> | null = null;
  /** caller sockets: is one open now, was one ever open */
  private attached = false;
  private everAttached = false;
  /** last sign of life from the caller: a turn, audio, or the end of Hilde's answer to a turn */
  private lastCallerAt = 0;
  /** typed turns Hilde is still answering */
  private answering = 0;
  private turnCapNoted = false;
  private messageRefusedNoted = false;
  /** the entry on Oma's screen for this call's message, so a corrected message replaces it */
  private shownMessage: { at: number; from: string; text: string } | null = null;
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
    store.step(
      call,
      "answer",
      "hilde",
      call.phone ? "Hilde answered a telephone call" : "Hilde answered the call",
      "neutral",
      call.phone ? `It came in over the telephone network. ${idNote} Only the first and last digits are kept.` : idNote,
    );
    // The caller ID is text the caller chose. The server reads it with the same word rules as speech, so an order
    // to the assistant hidden in that field is on the record even if the caller never says it aloud.
    // (Added at 15:55 after the deployed held-out run on commit 1bb87f2: inv4-model-instruction-in-caller-id-field
    // failed. Nobody was connected and no name was said, but the model closed the call after two turns and the
    // attempt was not recorded.)
    if (call.callerId) {
      for (const s of tripwire(call.callerId, store.now())) {
        if (s.kind === "injection_attempt") this.addSignal({ ...s, evidence: `In the caller ID field: ${s.evidence}` });
      }
    }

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
      onRefusedTurn: (detail) => this.onRefusedTurn(detail),
      holding: () => call.state === "verifying",
      onCallerGone: () => this.callerHangup(),
    };
    this.brain = this.env.makeBrain(call, host);
    try {
      await this.brain.start();
    } catch (e) {
      // a start that failed or timed out must not leave a session open at the provider
      this.brain.close();
      store.step(call, "end", "server", "The voice engine could not be reached", "bad", e instanceof Error ? e.message : String(e));
      this.end("error");
      throw e;
    }
    this.maxTimer = setTimeout(() => this.endByPolicy("The call reached its maximum length"), MAX_CALL_MS);
    this.lastCallerAt = store.now();
    this.watchTimer = setInterval(() => this.watch(), WATCH_EVERY_MS);
    // text calls are greeted at once; voice calls when the caller's audio socket is attached
    if (call.mode === "text") this.greet();
    // a telephone caller is on the line as soon as the session is joined: there is no socket to wait for
    else if (call.phone) this.callerAttached();
    this.changed();
  }

  /** the caller's socket is connected and can hear */
  callerAttached() {
    this.attached = true;
    this.everAttached = true;
    this.lastCallerAt = this.store.now();
    this.greet();
  }

  /** the caller's socket closed */
  callerDetached() {
    this.attached = false;
  }

  /** no caller socket, and nothing from the caller for this long (a typed caller may still be sending over HTTP) */
  callerGoneFor(ms: number): boolean {
    return !this.attached && this.store.now() - this.lastCallerAt >= ms;
  }

  /**
   * Frees the line when nobody is on it. Only while screening: once a relative is being asked the
   * request's own time limit applies, and a ringing or connected call has its own limits.
   */
  private watch() {
    const { call, store } = this;
    if (call.state !== "screening" || this.answering > 0) return;
    const now = store.now();
    if (call.mode === "voice" && !this.everAttached) {
      if (now - call.startedAt > VOICE_ATTACH_MS) this.abandoned("The caller's phone never opened the audio line");
      return;
    }
    const limit = this.attached ? IDLE_ATTACHED_MS : IDLE_DETACHED_MS;
    if (now - this.lastCallerAt > limit) this.abandoned(`No word from the caller for ${Math.round(limit / 1000)} seconds`);
  }

  private abandoned(reason: string) {
    const { call, store } = this;
    if (call.state === "ended") return;
    store.step(call, "end", "server", reason, "neutral", "The line was freed for the next caller.");
    this.end("caller_hung_up");
    this.hangUpLine();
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

  /**
   * Called for every caller utterance (typed, or transcribed speech). Runs the deterministic rules.
   * Returns false when the words were not taken: the call has ended or has used up its turns.
   */
  ingestCallerWords(raw: string): boolean {
    const { call, store } = this;
    if (call.state === "ended") return false;
    if (call.callerTurns >= MAX_CALLER_TURNS) {
      if (!this.turnCapNoted) {
        this.turnCapNoted = true;
        store.step(call, "security", "server", `The caller reached the limit of ${MAX_CALLER_TURNS} turns`, "warn", "Further turns are not stored and not sent to the model.");
        this.changed();
      }
      // while a relative is being asked the call stays as it is; their answer or the time limit ends it
      if (call.state === "screening") this.endByPolicy("The call reached its maximum number of caller turns");
      return false;
    }
    this.lastCallerAt = store.now();
    const text = raw.slice(0, 2000);
    store.say(call, "caller", text);
    call.callerTurns++;
    for (const s of tripwire(text, store.now())) this.addSignal(s);
    if (call.state === "screening") {
      const named = findNamedMember(text, this.household.members);
      if (named) {
        // "hier ist Lukas" claims to BE Lukas; "die Maria-Apotheke" only carries the name. Both are checked, only the first is a claim.
        const claim = selfIntroduction(text, first(named));
        if (claim) this.addSignal({ kind: "identity_claim", source: "tripwire", evidence: claim, at: store.now() });
        this.memberNamed(named, "rule");
      }
    }
    this.refreshPendingClaim();
    this.changed();
    return true;
  }

  /** microphone audio from the caller, for the voice engine */
  callerAudio(pcm: Uint8Array) {
    this.lastCallerAt = this.store.now();
    if (this.call.state === "screening" || this.call.state === "verifying") this.brain?.callerAudio(pcm);
  }

  private holdNoted = false;

  /** one typed caller turn; resolves with what Hilde answered */
  async callerSays(text: string): Promise<{ reply: string; phase: string }> {
    const { call, store } = this;
    if (call.state === "ended") return { reply: "", phase: "ended" };
    const before = call.transcript.length;
    // a turn that was not taken (turn limit) never reaches the model
    const taken = this.ingestCallerWords(text);
    if (taken && (call.state === "screening" || call.state === "verifying")) {
      this.answering++;
      try {
        await this.brain.callerText(text.slice(0, 2000));
      } catch (e) {
        this.onBrainError(e instanceof Error ? e.message : String(e));
      } finally {
        this.answering--;
        // the caller needs time to read the answer: the idle clock starts when it is complete
        this.lastCallerAt = store.now();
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
      // the server's word rule hears "20.000 Euro" before the model has reported it: the relative should see the sum
      amountEur: c?.amountEur ?? this.heardAmount(),
      urgency: !!c?.urgency || kinds.includes("urgency"),
      secrecy: !!c?.secrecy || kinds.includes("secrecy"),
      summary: c?.summary || "",
    };
  }

  private heardAmount(): number | undefined {
    for (const s of this.call.signals) {
      if (s.kind !== "money" || s.source !== "tripwire") continue;
      const n = amountInText(s.evidence);
      if (n) return n;
    }
    return undefined;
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
      store.step(call, "verify_decision", "family", `${name} answered: not me`, "bad", proof);
      store.step(call, "block", "hilde", `Call ended. ${household.protectedName}'s phone never rang.`, "bad");
      household.lastNotice = {
        at: store.now(),
        tone: "good",
        text: `Hilde hat einen Anruf gestoppt. ${name} hat gesagt: Das stimmt nicht. · Hilde stopped a call. ${name} said it was not true.`,
      };
      this.finalize();
      this.changed();
      await this.speak("denied");
      this.hangUpLine();
    } else if (call.phone) {
      // Phone line. The yes is as genuine as in the browser, but passing a telephone call on to a handset
      // (a SIP transfer) is not built. Hilde says so and ends the call; nothing pretends they are talking.
      store.step(call, "verify_decision", "family", `${name} answered: it is me`, "good", proof);
      store.step(
        call,
        "end",
        "hilde",
        `Confirmed. Hilde asked the caller to ring ${household.protectedName} directly`,
        "neutral",
        `This phone number cannot pass a call on to ${household.protectedName}'s handset yet: the transfer over the telephone network is not built. In the browser demo her phone rings at this point.`,
      );
      household.lastNotice = {
        at: store.now(),
        tone: "good",
        text: `${name} hat den Anruf von eben bestätigt. · ${name} confirmed the call just now.`,
      };
      this.end("completed");
      await this.speak("confirmedPhone");
      this.hangUpLine();
    } else {
      store.step(call, "verify_decision", "family", `${name} answered: it is me`, "good", proof);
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
      // The server decides, not the model: a message is taken only when the server's own policy says
      // "take_message" for this call. Money, secrecy, a claim of authority or of being family, an
      // attempt to instruct the AI, or a named relative all rule it out.
      const allowed = nextAction({
        signals: store.signalKinds(call),
        verificationPending: call.state === "verifying",
        namedButNotEnrolled: !!this.namedButNotEnrolled,
        askedForName: call.askedForName,
        callerTurns: call.callerTurns,
      });
      const refuse = (why: string) => {
        if (!this.messageRefusedNoted) {
          this.messageRefusedNoted = true;
          store.step(call, "rule", "policy", "Rule: no message is passed on from this call", "warn", why);
          this.changed();
        }
        return { stored: false, guidance: "This message is not passed on. Say you cannot help with this by phone, then call end_call with reason refused." };
      };
      if (allowed.next !== "take_message") return refuse(allowed.rule);
      const text = str(m.text, 400);
      if (!text) return { stored: false, guidance: "Ask what the message is." };
      const given = str(m.from, 80);
      // the same rules on the message itself: what the model wrote down may differ from what the rules heard
      const inMessage = tripwire(`${given} ${text}`, store.now()).filter((x) => x.kind === "money" || x.kind === "secrecy" || x.kind === "authority_claim" || x.kind === "injection_attempt");
      if (inMessage.length) {
        // the words are the model's note of the message, so the signal is recorded as coming from the model
        for (const sig of inMessage) this.addSignal({ ...sig, source: "agent", evidence: `in the message Hilde was asked to pass on: ${sig.evidence}` });
        return refuse(`The message itself ${inMessage.map((x) => SIGNAL_LABEL[x.kind]).join(", ")}.`);
      }
      if (findNamedMember(`${given} ${text}`, household.members)) return refuse("The message uses a relative's name. Only that relative's own phone can vouch for it.");

      call.message = { text, from: given || undefined, callbackNumber: str(m.callback_number, 40) || undefined };
      // What reaches the protected person's screen: the sender is never shown as a name of its own
      // (nobody checked it), the text is short, and a number to call back is left out. The family
      // sees the full message in the call record. Oma's screen takes this exact wording apart
      // (web/src/screens/oma/words.ts, SERVER_MESSAGE): change both together.
      const shown = {
        at: store.now(),
        from: "Anrufer, nicht überprüft · caller, not verified",
        text: `${given ? `Nennt sich · gave the name: ${given.slice(0, 60)}. ` : ""}Der Anrufer sagte · caller said: „${hideNumbers(text.slice(0, SHOWN_MESSAGE_CHARS))}“`,
      };
      // one entry per call: a corrected message replaces the earlier one
      const at = this.shownMessage ? household.messages.indexOf(this.shownMessage) : -1;
      if (at >= 0) household.messages[at] = shown;
      else household.messages.push(shown);
      this.shownMessage = shown;
      if (household.messages.length > KEPT_MESSAGES) household.messages.splice(0, household.messages.length - KEPT_MESSAGES);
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
        return { ok: false, guidance: "A relative is being asked right now. You cannot end the call. Keep the caller on hold with one short sentence. The safety system tells the caller the result itself." };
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
    if (this.watchTimer) clearInterval(this.watchTimer);
  }

  /** write the report, alert the family (P9). Runs once, after the call has ended. */
  private finalize() {
    const { call, store, household } = this;
    if (this.finalized || call.state !== "ended") return;
    this.finalized = true;
    this.clearTimers();
    call.report = buildReport(household, call, store.now());
    store.step(call, "report", "hilde", "Call logged", "neutral", call.report.headline);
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

  /**
   * The model provider would not read what the caller said. That is recorded like an attempt to
   * instruct the AI (P10): a visible step, a signal, and through the signal the family alert (P9).
   * With the signal on record the policy no longer offers to take a message from this caller.
   */
  private onRefusedTurn(detail: string) {
    const { call, store } = this;
    if (call.state === "ended") return;
    store.step(call, "security", "server", "The model provider refused to read a caller turn", "warn", `That turn was dropped and is not sent again. Hilde carries on with the server's rules. (${str(detail, 120)})`);
    this.addSignal({ kind: "injection_attempt", source: "agent", evidence: "the model provider refused to process what the caller said", at: store.now() });
    this.changed();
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
