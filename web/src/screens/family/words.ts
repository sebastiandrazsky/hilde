/**
 * Wording of the relative's phone. Pure functions, no browser state.
 * Which case a claim falls into is decided by the shared, tested helper in phone/text.ts; only the sentences are new.
 */
import type { CallState, ClaimSummary, IncidentReport, VerificationView } from "../../../../shared/protocol";
import type { Tone } from "../../design/ui";
import type { Connection } from "../contracts";
import { claimWording, euros, possessive } from "../phone/text";

/** "a", "a and b", "a, b and c" */
export function sentenceList(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? "";
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/** "grandson" -> "Grandson" */
export function capital(text: string): string {
  const t = text.trim();
  return t ? t.charAt(0).toLocaleUpperCase("en") + t.slice(1) : t;
}

/**
 * Keeps a short name on one line of a headline ("Oma Erika" never breaks after "Oma").
 * Long names may still wrap, so a narrow screen never overflows.
 */
export function tie(text: string): string {
  const t = text.trim();
  return t.length <= 14 ? t.replace(/ /g, "\u00a0") : t;
}

function lowerFirst(text: string): string {
  const t = text.trim();
  return t ? t.charAt(0).toLocaleLowerCase("en") + t.slice(1) : t;
}

const ROLE: Partial<Record<NonNullable<ClaimSummary["claimedRole"]>, string>> = {
  police: "a police officer",
  court: "from a court",
  bank: "from a bank",
  doctor: "a doctor",
  lawyer: "a lawyer",
  friend: "a friend",
  delivery: "a delivery driver",
  business: "from a company",
};

export interface Question {
  /** the claim as one sentence, in the terms of the person holding this phone */
  headline: string;
  /** what else the caller did (role, time pressure, secrecy), or null */
  detail: string | null;
  /** the two answers. The decision sent is the same; only the words follow the question. */
  yes: string;
  no: string;
}

/**
 * "Someone on Oma Erika's line claims to be you and wants 10,000 euros."
 * "The caller pressed for time and asked for secrecy."
 */
export function question(pending: VerificationView, protectedName: string): Question {
  const c = pending.claim;
  const shared = claimWording(pending, protectedName);
  const line = `${tie(possessive(protectedName))} line`;

  let money = "";
  if (c.asksForMoney) money = c.amountEur && c.amountEur > 0 ? ` and wants ${euros(c.amountEur)}\u00a0euros` : " and asks for money";

  const did: string[] = [];
  if (c.urgency) did.push("pressed for time");
  if (c.secrecy) did.push("asked for secrecy");
  const detail = (parts: string[]) => (parts.length > 0 ? `The caller ${sentenceList(parts)}.` : null);

  if (shared.kind === "is_you") {
    return { headline: `Someone on ${line} claims to be you${money}.`, detail: detail(did), yes: "It Is Me", no: "Not Me" };
  }

  if (shared.kind === "about_you") {
    const role = c.claimedRole ? ROLE[c.claimedRole] : undefined;
    return {
      headline: `A caller on ${line} says you are in trouble${money}.`,
      detail: detail(role ? [`claims to be ${role}`, ...did] : did),
      yes: "It Is True",
      no: "Not True",
    };
  }

  // Not enough structure in the claim: the sentence the server wrote. The server's word rules may already have
  // heard the money, so it is named here, first.
  const wanted = c.asksForMoney ? [c.amountEur && c.amountEur > 0 ? `wanted ${euros(c.amountEur)}\u00a0euros` : "wanted money"] : [];
  return { headline: shared.lead, detail: detail([...wanted, ...did]), yes: "It Is Me", no: "Not Me" };
}

export interface StatusWords {
  tone: Tone;
  live: boolean;
  text: string;
}

/** The connection as a status line. `asked` is true while a decision is on screen. */
export function connectionWords(connection: Connection, asked: boolean): StatusWords {
  if (connection === "online") return { tone: "safe", live: false, text: "Connected" };
  const lead = connection === "offline" ? "No connection." : "Reconnecting.";
  const rest = asked
    ? "Your answer can only be sent when the connection is back."
    : connection === "offline"
      ? "Hilde cannot ask this phone."
      : "Hilde cannot ask this phone until it is connected again.";
  return { tone: "danger", live: connection === "reconnecting", text: `${lead} ${rest}` };
}

/** A call that is going on while this phone has not been asked (or is no longer asked). */
export function callWords(state: CallState, protectedName: string): StatusWords {
  switch (state) {
    case "screening":
      return { tone: "idle", live: true, text: "Hilde is talking to a caller and has not asked you anything." };
    case "verifying":
      return { tone: "ask", live: true, text: "Hilde is checking a caller with the family." };
    case "ringing_oma":
      return { tone: "safe", live: true, text: `A confirmed call is ringing on ${possessive(protectedName)} phone.` };
    case "connected":
      return { tone: "safe", live: true, text: `${protectedName} is talking to a confirmed caller.` };
    case "ended":
      return { tone: "idle", live: false, text: "The last call has ended." };
  }
}

export const VERDICT: Record<IncidentReport["verdict"], string> = {
  scam_blocked: "Scam blocked",
  unverified: "Not verified",
  verified_family: "Verified family",
  harmless_message: "Message taken",
};

/** "Hilde asked Sebastian. Sebastian said no after 6 seconds." */
export function answerSentence(v: NonNullable<IncidentReport["verification"]>): string {
  const d = v.decision.toLowerCase();
  let did: string | null = null;
  if (d.includes("den")) did = "said no";
  else if (d.includes("confirm")) did = "confirmed";
  else if (d.includes("expire") || d.includes("no_answer") || d.includes("timeout")) did = "did not answer in time";
  const seconds = v.decidedAfterMs !== undefined ? Math.max(1, Math.round(v.decidedAfterMs / 1000)) : null;
  const after = seconds === null ? "" : ` after ${seconds} ${seconds === 1 ? "second" : "seconds"}`;
  // a value this screen does not know is shown as it was recorded, not turned into a sentence that may be wrong
  if (did === null) return `Hilde asked ${v.askedMember}. Recorded answer: ${v.decision}.`;
  return `Hilde asked ${v.askedMember}. ${v.askedMember} ${did}${after}.`;
}

/** The tactics as one plain sentence: "Pretending to be family (“Oma, it's me.”), money (“…”) and secrecy (“…”)." */
export function warningSigns(tactics: IncidentReport["tactics"]): string {
  const parts = tactics.map((t, i) => {
    const name = i === 0 ? capital(t.name) : lowerFirst(t.name);
    const said = t.evidence.trim();
    return said ? `${name} (${said})` : name;
  });
  return `${sentenceList(parts)}.`;
}
