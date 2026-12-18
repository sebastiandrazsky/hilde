/** Wording helpers for the phone screens. Pure functions, no browser state. */
import type { ClaimSummary, VerificationView } from "../../../../shared/protocol";

/** "Oma Erika" -> "Oma Erika's", "Hans" -> "Hans'" */
export function possessive(name: string): string {
  const n = name.trim();
  if (!n) return "her";
  return /s$/i.test(n) ? `${n}'` : `${n}'s`;
}

/** 10000 -> "10,000" */
export function euros(amount: number): string {
  return Math.round(amount).toLocaleString("en-US");
}

/** 24 hour clock, "14:32" */
export function clock(at: number): string {
  const d = new Date(at);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "14:32" for today, "17 Dec, 09:05" for another day */
export function when(at: number, now: number): string {
  const d = new Date(at);
  const n = new Date(now);
  const sameDay = d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
  if (sameDay) return clock(at);
  return `${d.getDate()} ${MONTHS[d.getMonth()] ?? ""}, ${clock(at)}`;
}

/** 21400 -> "0:22" (rounded up: the last second still shows 0:01) */
export function countdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function sameName(a: string | undefined, b: string): boolean {
  if (!a) return false;
  const norm = (s: string) => s.trim().toLowerCase().split(/\s+/)[0] ?? "";
  return norm(a) !== "" && norm(a) === norm(b);
}

const ROLE_WORDS: Partial<Record<NonNullable<ClaimSummary["claimedRole"]>, string>> = {
  police: "a police officer",
  court: "from a court",
  bank: "from a bank",
  doctor: "a doctor",
  lawyer: "a lawyer",
  friend: "a friend",
  delivery: "a delivery driver",
  business: "from a company",
};

export interface ClaimWording {
  /** who the caller says they are, relative to the person holding this phone */
  kind: "is_you" | "about_you" | "other";
  /** the sentence before the word that has to stand out */
  lead: string;
  /** the word to shout: "YOU" (empty for kind "other") */
  shout: string;
  /** the rest of the sentence */
  tail: string;
  /** second, smaller line (secrecy), or null */
  extra: string | null;
}

/**
 * The claim as one sentence for the relative who is being asked.
 * "Someone on Oma Erika's line claims to be YOU and wants 10,000 euros now."
 */
export function claimWording(pending: VerificationView, protectedName: string): ClaimWording {
  const c = pending.claim;
  const line = `${possessive(protectedName)} line`;

  let money = "";
  if (c.asksForMoney) {
    money = c.amountEur && c.amountEur > 0 ? ` and wants ${euros(c.amountEur)} euros` : " and asks for money";
    if (c.urgency) money += " now";
  } else if (c.urgency) {
    money = " and says it is urgent";
  }

  const extra = c.secrecy ? "The caller also said: tell nobody." : null;

  const troubleIsMe = sameName(c.personInTrouble, pending.memberName);
  const callerIsMe = sameName(c.claimedName, pending.memberName);

  if (callerIsMe || (!troubleIsMe && !c.claimedName && c.claimedRole === "family")) {
    return { kind: "is_you", lead: `Someone on ${line} claims to be`, shout: "YOU", tail: `${money}.`, extra };
  }

  if (troubleIsMe) {
    const role = c.claimedRole ? ROLE_WORDS[c.claimedRole] : undefined;
    const who = role ? `A caller claiming to be ${role}` : "A caller";
    return { kind: "about_you", lead: `${who} on ${line} says`, shout: "YOU", tail: ` are in trouble${money}.`, extra };
  }

  // Not enough structure in the claim: fall back to the question the server wrote.
  const sentence = (pending.question || c.summary || `Someone on ${line} used your name.`).trim();
  return { kind: "other", lead: sentence, shout: "", tail: "", extra };
}

const RELATION_DE: Record<string, string> = {
  grandson: "Ihr Enkel",
  granddaughter: "Ihre Enkelin",
  son: "Ihr Sohn",
  daughter: "Ihre Tochter",
  brother: "Ihr Bruder",
  sister: "Ihre Schwester",
  nephew: "Ihr Neffe",
  niece: "Ihre Nichte",
  husband: "Ihr Mann",
  wife: "Ihre Frau",
  friend: "ein Freund der Familie",
};

/** "grandson" -> "Ihr Enkel"; unknown relations give null and the line is left out */
export function relationDe(relation: string): string | null {
  return RELATION_DE[relation.trim().toLowerCase()] ?? null;
}

/** "grandson" -> "your grandson" */
export function relationEn(relation: string): string | null {
  const r = relation.trim().toLowerCase();
  return r ? `your ${r}` : null;
}
