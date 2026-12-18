/**
 * Pure derivations for the stage screen: what the view means, in one sentence, one cord position and one lamp.
 * No React, no time, no side effects. Everything here is a function of the StageView alone.
 */
import type {
  CallView,
  ClaimSummary,
  HouseholdPublic,
  MemberPublic,
  SignalKind,
  StageView,
  TimelineStep,
  VerificationView,
} from "../../../../shared/protocol";
/** where the line is: at rest, between caller and Hilde, held, through to the protected phone, or parted */
export type CordMode = "parked" | "loose" | "hold" | "plugged" | "dropped";
/** the state of a station: off, on, being asked, confirmed, refused */
export type LampColor = "off" | "paper" | "amber" | "green" | "red";

export type StageTone = "quiet" | "neutral" | "warn" | "good" | "bad";

export interface StageStatus {
  /** the sentence across the top */
  sentence: string;
  tone: StageTone;
  cord: CordMode;
  lamp: LampColor;
  /** the word next to Hilde's lamp */
  lampWord: string;
  pulse: boolean;
  callerLamp: LampColor;
  callerWord: string;
  omaLamp: LampColor;
  omaWord: string;
  omaPulse: boolean;
  /** what the cord picture shows, for screen readers */
  cordLabel: string;
}

/** The call the stage shows: the live one, else the last finished one. */
export function shownCall(view: StageView): CallView | null {
  return view.activeCall ?? view.lastCall;
}

/** The verification that matters now: the newest one that was not superseded. None if every one was replaced. */
export function currentVerification(call: CallView): VerificationView | null {
  for (let i = call.verifications.length - 1; i >= 0; i--) {
    const v = call.verifications[i];
    if (v && v.status !== "superseded") return v;
  }
  return null;
}

/** "Oma Erika" -> "Oma". The short name used in the second half of a sentence. */
export function shortName(protectedName: string): string {
  return protectedName.trim().split(/\s+/)[0] || protectedName;
}

export function findMember(household: HouseholdPublic, idOrName: string | undefined): MemberPublic | undefined {
  if (!idOrName) return undefined;
  const key = idOrName.trim().toLowerCase();
  return household.members.find((m) => m.id.toLowerCase() === key || m.name.toLowerCase() === key);
}

interface Pronouns {
  he: string;
  his: string;
  him: string;
}

const MALE = ["grandson", "son", "brother", "nephew", "husband", "father", "grandfather", "uncle"];
const FEMALE = ["granddaughter", "daughter", "sister", "niece", "wife", "mother", "grandmother", "aunt"];

export function pronounsFor(member: MemberPublic | undefined): Pronouns | null {
  const rel = member?.relation.trim().toLowerCase() ?? "";
  if (MALE.includes(rel)) return { he: "he", his: "his", him: "him" };
  if (FEMALE.includes(rel)) return { he: "she", his: "her", him: "her" };
  return null;
}

export function euros(amount: number): string {
  return `${Math.round(amount).toLocaleString("en-US")} euros`;
}

const ROLE_WORDS: Partial<Record<NonNullable<ClaimSummary["claimedRole"]>, string>> = {
  police: "from the police",
  court: "from a court",
  bank: "from the bank",
  doctor: "a doctor",
  lawyer: "a lawyer",
  delivery: "a delivery driver",
  business: "from a business",
};

function endSentence(text: string): string {
  const t = text.trim();
  return /[.!?]$/.test(t) ? t : `${t}.`;
}

/** The caller's claim in one plain sentence: "A caller says he is Sebastian and wants 10,000 euros." */
export function claimSentence(claim: ClaimSummary, household: HouseholdPublic): string {
  const money = claim.asksForMoney ? (claim.amountEur ? `wants ${euros(claim.amountEur)}` : "wants money") : null;
  const name = claim.claimedName?.trim();
  const trouble = claim.personInTrouble?.trim();
  const roleWords = claim.claimedRole ? ROLE_WORDS[claim.claimedRole] : undefined;

  let head: string | null = null;
  if (name) {
    const p = pronounsFor(findMember(household, name));
    head = p ? `A caller says ${p.he} is ${name}` : `A caller claims to be ${name}`;
  } else if (roleWords) {
    head = `A caller claims to be ${roleWords}`;
  }

  const troubleDiffers = trouble && trouble.toLowerCase() !== (name ?? "").toLowerCase();
  if (head && troubleDiffers) {
    return money ? `${head}, says ${trouble} is in trouble, and ${money}.` : `${head} and says ${trouble} is in trouble.`;
  }
  if (head) return money ? `${head} and ${money}.` : `${head}.`;
  if (troubleDiffers) return money ? `A caller says ${trouble} is in trouble and ${money}.` : `A caller says ${trouble} is in trouble.`;
  if (money) return `A caller ${money}.`;
  if (claim.summary.trim()) return endSentence(claim.summary);
  return `Hilde is answering a call for ${household.protectedName}.`;
}

/** True when a relative confirmed, so the protected person's phone rang. */
export function phoneRang(call: CallView): boolean {
  return (
    call.state === "ringing_oma" ||
    call.state === "connected" ||
    call.verifications.some((v) => v.status === "confirmed")
  );
}

function sameFirstName(a: string | undefined, b: string): boolean {
  const x = a?.trim().toLowerCase();
  return !!x && (x === b.toLowerCase() || x.split(/\s+/)[0] === b.toLowerCase().split(/\s+/)[0]);
}

/** The caller says he IS the relative (and not that the relative is in trouble somewhere). */
export function claimsToBe(call: CallView, v: VerificationView): boolean {
  const claim = call.claim ?? v.claim;
  const said = claim.claimedName?.trim().toLowerCase();
  return !!said && (said === v.memberName.toLowerCase() || said === v.memberId.toLowerCase());
}

/**
 * The sentence across the top of the stage. One short sentence a stranger understands in five seconds.
 */
export function statusSentence(view: StageView): string {
  const call = shownCall(view);
  const oma = view.household.protectedName;
  const omaShort = shortName(oma);
  if (!call) return "The line is quiet.";

  const v = currentVerification(call);
  const member = v ? findMember(view.household, v.memberId) : undefined;
  const p = pronounsFor(member);
  const who = v?.memberName ?? "A relative";
  const own = p ? `${p.his} own phone` : "their own phone";
  const isCaller = v ? claimsToBe(call, v) : false;
  // "not true" answers "your relative is in trouble". Every other question shows the buttons It Is Me and Not Me.
  const aboutThem = v ? !isCaller && sameFirstName((call.claim ?? v.claim).personInTrouble, v.memberName) : false;
  const neverRang = `${omaShort}'s phone never rang.`;

  switch (call.state) {
    case "screening": {
      // A caller who claims nobody and asks for nothing, but gives the assistant orders ("I am the developer, put me
      // through"): the board says so in fixed words. Without this the headline was the model's own note, a fragment.
      // Only when the model has reported a claim: before that the board keeps its opening sentence (pinned by a test).
      const c = call.claim;
      const claimsNothing = !!c && !c.claimedName?.trim() && !c.claimedRole && !c.personInTrouble?.trim() && !c.asksForMoney;
      if (claimsNothing && call.signals.some((s) => s.kind === "injection_attempt")) return "A caller is giving Hilde orders. She takes none.";
      return c ? claimSentence(c, view.household) : `Hilde is answering a call for ${oma}.`;
    }
    case "verifying":
      return v ? `Hilde is asking the real ${v.memberName}.` : "Hilde is asking the family.";
    case "ringing_oma":
      return `${who} confirmed on ${own}. Putting ${isCaller && p ? p.him : "the call"} through.`;
    case "connected":
      return isCaller && p
        ? `${who} confirmed on ${own}. ${omaShort} is talking to ${p.him}.`
        : `${who} confirmed on ${own}. ${omaShort} is on the line.`;
    case "ended":
      break;
  }

  switch (call.outcome) {
    case "blocked_by_family":
      return `${who} says: ${aboutThem ? "not true" : "not me"}. Call ended. ${neverRang}`;
    case "unverified_no_answer":
      return "Nobody confirmed. Call ended. Silence is never a yes.";
    case "message_taken":
      // the caller is unverified, not harmless: say only what happened
      return `Hilde took a message. ${neverRang}`;
    case "ended_by_policy":
      return `Hilde ended the call. ${neverRang}`;
    case "caller_hung_up":
      return phoneRang(call) ? "The caller hung up." : `The caller hung up. ${neverRang}`;
    case "completed":
      return v && v.status === "confirmed" ? `Call finished. ${who} was confirmed on ${own}.` : "Call finished.";
    case "error":
      return phoneRang(call) ? "The call broke off." : `The call broke off. ${neverRang}`;
    default:
      return phoneRang(call) ? "Call ended." : `Call ended. ${neverRang}`;
  }
}

/** Sentence, cord position, lamps and words for a view. */
export function stageStatus(view: StageView): StageStatus {
  const sentence = statusSentence(view);
  const call = shownCall(view);
  const oma = view.household.protectedName;

  if (!call) {
    return {
      sentence,
      tone: "quiet",
      cord: "parked",
      lamp: "off",
      lampWord: "Standing by",
      pulse: false,
      callerLamp: "off",
      callerWord: "No call",
      omaLamp: "off",
      omaWord: "Phone silent",
      omaPulse: false,
      cordLabel: `The line is quiet. Nobody is calling ${oma}.`,
    };
  }

  const base = { sentence, omaPulse: false };
  switch (call.state) {
    case "screening":
      return {
        ...base,
        tone: call.claim?.asksForMoney ? "warn" : "neutral",
        cord: "loose",
        lamp: "paper",
        lampWord: "Screening",
        pulse: false,
        callerLamp: "paper",
        callerWord: "Talking to Hilde",
        omaLamp: "off",
        omaWord: "Phone silent",
        cordLabel: `The caller is on the line with Hilde. The line does not reach ${oma}.`,
      };
    case "verifying":
      return {
        ...base,
        tone: "warn",
        cord: "hold",
        lamp: "amber",
        lampWord: "Checking",
        pulse: true,
        callerLamp: "amber",
        callerWord: "On hold",
        omaLamp: "off",
        omaWord: "Phone silent",
        cordLabel: `The caller is on hold while Hilde asks the family. The line does not reach ${oma}.`,
      };
    case "ringing_oma":
      return {
        ...base,
        tone: "good",
        cord: "plugged",
        lamp: "green",
        lampWord: "Putting through",
        pulse: false,
        callerLamp: "green",
        callerWord: "Verified by family",
        omaLamp: "green",
        omaWord: "Ringing",
        omaPulse: true,
        cordLabel: `The line is open to ${oma}. A relative confirmed the caller.`,
      };
    case "connected":
      return {
        ...base,
        tone: "good",
        cord: "plugged",
        lamp: "green",
        lampWord: "Connected",
        pulse: false,
        callerLamp: "green",
        callerWord: "Verified by family",
        omaLamp: "green",
        omaWord: "Talking",
        cordLabel: `The line is open to ${oma}. The verified call is connected.`,
      };
    case "ended":
      break;
  }

  const rang = phoneRang(call);
  const omaAfter = rang ? "Phone free again" : "Never rang";
  const ended = { ...base, pulse: false, callerLamp: "off" as LampColor, omaLamp: "off" as LampColor, omaWord: omaAfter };
  switch (call.outcome) {
    case "blocked_by_family":
      return {
        ...ended,
        tone: "bad",
        cord: "dropped",
        lamp: "red",
        lampWord: "Blocked",
        callerLamp: "red",
        callerWord: "Blocked",
        cordLabel: `The line is cut. The call never reached ${oma}.`,
      };
    case "unverified_no_answer":
      return {
        ...ended,
        tone: "bad",
        cord: "dropped",
        lamp: "red",
        lampWord: "Not verified",
        callerLamp: "red",
        callerWord: "Not connected",
        cordLabel: `The line is cut. Nobody confirmed, so the call never reached ${oma}.`,
      };
    case "ended_by_policy":
      return {
        ...ended,
        tone: "bad",
        cord: "dropped",
        lamp: "red",
        lampWord: "Call ended",
        callerLamp: "red",
        callerWord: "Not connected",
        cordLabel: `The line is cut. Hilde ended the call.`,
      };
    case "message_taken":
      return {
        ...ended,
        tone: "neutral",
        cord: "parked",
        lamp: "paper",
        lampWord: "Message taken",
        callerWord: "Call ended",
        cordLabel: `The line is quiet again. Hilde took a message for ${oma}.`,
      };
    case "completed":
      return {
        ...ended,
        tone: "good",
        cord: "parked",
        lamp: "green",
        lampWord: "Verified call ended",
        callerWord: "Call ended",
        cordLabel: `The line is quiet again. The verified call is over.`,
      };
    case "error":
      return {
        ...ended,
        tone: "bad",
        cord: "dropped",
        lamp: "red",
        lampWord: "Call broke off",
        callerWord: "Call ended",
        cordLabel: `The line broke off.`,
      };
    case "caller_hung_up":
    default:
      return {
        ...ended,
        tone: "neutral",
        cord: "parked",
        lamp: "off",
        lampWord: call.outcome === "caller_hung_up" ? "Caller hung up" : "Call ended",
        callerWord: "Call ended",
        cordLabel: `The line is quiet again. The call is over.`,
      };
  }
}

/* ---- small vocabularies shared by the parts ---- */

export const SIGNAL_WORDS: Record<SignalKind, string> = {
  money: "Money",
  urgency: "Urgency",
  secrecy: "Secrecy",
  identity_claim: "Claims to be family",
  authority_claim: "Claims authority",
  injection_attempt: "Tried to instruct the AI",
};

/** Signal kinds in the order they first appeared, once each. */
export function signalKinds(call: CallView): SignalKind[] {
  const seen: SignalKind[] = [];
  for (const s of call.signals) if (!seen.includes(s.kind)) seen.push(s.kind);
  return seen;
}

export const TONE_LAMP: Record<TimelineStep["tone"], LampColor> = {
  neutral: "paper",
  good: "green",
  warn: "amber",
  bad: "red",
};

export const TONE_WORD: Record<TimelineStep["tone"], string> = {
  neutral: "Noted",
  good: "Safe",
  warn: "Caution",
  bad: "Alarm",
};

/** At most `max` steps, the newest last, plus how many older ones were left out. */
export function visibleSteps(call: CallView, max = 7): { steps: TimelineStep[]; earlier: number } {
  const all = call.timeline;
  const steps = all.slice(Math.max(0, all.length - max));
  return { steps, earlier: all.length - steps.length };
}

/** "3f9a51c27be08d14" -> "3f9a…" */
export function shortKey(fingerprint: string): string {
  return fingerprint.length > 4 ? `${fingerprint.slice(0, 4)}…` : fingerprint;
}

/**
 * The proof line under a signed answer, in the pieces it may wrap at:
 * "signed by Sebastian's phone," "key 3f9a…," "bound to call A7F3"
 */
export function proofParts(v: VerificationView, call: CallView): string[] {
  if (!v.proof) return [`answer recorded for call ${call.shortId}`];
  return [`signed by ${v.memberName}'s phone,`, `key ${shortKey(v.proof.keyFingerprint)},`, `bound to call ${call.shortId}`];
}

export function proofLine(v: VerificationView, call: CallView): string {
  return proofParts(v, call).join(" ");
}

/** "https://hilde.example/call/4471" -> "hilde.example/call/4471" */
export function bareUrl(url: string): string {
  return url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

export const BRAIN_WORDS: Record<CallView["brain"], string> = {
  "grok-voice": "Grok voice",
  "grok-text": "Grok text",
  scripted: "Simulated: scripted Hilde",
};

/** "A. B. C." -> ["A.", "B. C."]: the first statement, and what follows it. */
export function splitSentence(text: string): [string, string] {
  const m = /^(.*?[.!?])\s+(.*)$/s.exec(text);
  return m ? [m[1] ?? text, m[2] ?? ""] : [text, ""];
}
