/**
 * Incident report written after a call. This version is a deterministic template: no model, no invented detail.
 * Everything in it comes from the call record. (generatedBy: "template")
 */
import type { IncidentReport } from "../shared/protocol";
import { SIGNAL_LABEL } from "./policy";
import type { Call, Household } from "./state";

export function buildReport(h: Household, call: Call, now: number): IncidentReport {
  const kinds = [...new Set(call.signals.map((s) => s.kind))];
  const risky = kinds.some((k) => k === "money" || k === "authority_claim" || k === "secrecy" || k === "injection_attempt");
  const v = call.verifications[call.verifications.length - 1];
  const member = v ? h.members.find((m) => m.id === v.memberId) : undefined;
  const first = member ? member.name.split(" ")[0]! : "";

  let verdict: IncidentReport["verdict"];
  let headline: string;
  switch (call.outcome) {
    case "blocked_by_family":
      verdict = "scam_blocked";
      headline = `Scam call stopped. ${first} confirmed it was not them.`;
      break;
    case "completed":
    case "not_answered":
      verdict = "verified_family";
      headline = `${first} called and was confirmed on their own phone.`;
      break;
    case "message_taken":
      verdict = risky ? "unverified" : "harmless_message";
      headline = risky ? "Suspicious call. Not connected." : "Harmless call. Message taken.";
      break;
    case "unverified_no_answer":
      verdict = "unverified";
      headline = `Not connected: ${first || "the relative"} did not confirm in time.`;
      break;
    default:
      verdict = risky || kinds.includes("identity_claim") ? "unverified" : "harmless_message";
      headline = risky ? "Suspicious call. Not connected." : "Call ended. Not connected.";
  }

  const claim = call.claim ?? null;
  const said = call.transcript.filter((l) => l.who === "caller").length;
  const parts: string[] = [];
  parts.push(`A caller reached ${h.protectedName}'s line${call.callerId ? ` showing the number ${call.callerId} (caller ID is not proof)` : " without a caller ID"}.`);
  if (claim?.summary) parts.push(`What the caller wanted, as Hilde recorded it: ${claim.summary}`);
  if (v) {
    if (v.status === "denied") parts.push(`Hilde asked ${first} on the enrolled phone. ${first} answered that it was not them. The call was ended.`);
    else if (v.status === "confirmed") parts.push(`Hilde asked ${first} on the enrolled phone. ${first} confirmed, and the call was put through.`);
    else parts.push(`Hilde asked ${first} on the enrolled phone. No answer came in time, so the call was not connected.`);
  } else if (call.outcome === "message_taken") {
    parts.push("Nobody from the family was named. Hilde took a message.");
  } else {
    parts.push("Nobody was named whom Hilde could ask, so the call was not connected.");
  }
  parts.push(`${h.protectedName}'s phone ${call.stateHistory.some((s) => s.state === "ringing_oma") ? "rang only after the confirmation" : "never rang"}.`);

  const tactics = kinds.map((k) => ({ name: SIGNAL_LABEL[k], evidence: call.signals.find((s) => s.kind === k)?.evidence ?? "" }));

  const familyActions: string[] = [];
  if (verdict === "scam_blocked" || verdict === "unverified") {
    familyActions.push(`Tell ${h.protectedName} today that this call was not real, so a second attempt does not surprise her.`);
    familyActions.push("Agree as a family: nobody ever asks her for money, valuables or secrecy by phone.");
    if (kinds.includes("money")) familyActions.push("If any payment was started outside this call, contact the bank at once.");
    familyActions.push("Report the attempt to the police and bring this log. Hilde has logged the call; she has not reported it to anyone.");
  }

  const when = new Date(call.startedAt).toISOString().replace("T", " ").slice(0, 16) + " UTC";
  const policeDraft =
    verdict === "scam_blocked" || verdict === "unverified"
      ? [
          `Attempted telephone fraud, ${when}.`,
          `Number shown by the caller (unverified, can be faked): ${call.callerId ?? "none"}.`,
          claim?.summary ? `Claim: ${claim.summary}` : `The caller spoke ${said} time(s).`,
          claim?.amountEur ? `Amount demanded: about ${claim.amountEur} euros${claim.paymentMethod ? ` (${claim.paymentMethod})` : ""}.` : "",
          tactics.length ? `Pressure used: ${tactics.map((t) => t.name).join(", ")}.` : "",
          v ? `Check with the named relative (${first}): ${v.status}.` : "",
          "No money was handed over through this call. The call was answered by an AI assistant, which said so in its first sentence. No audio was stored; a text log exists.",
        ]
          .filter(Boolean)
          .join("\n")
      : undefined;

  return {
    callId: call.id,
    createdAt: now,
    verdict,
    headline,
    summary: parts.join(" "),
    tactics,
    claim,
    verification: v ? { askedMember: first, decision: v.status, decidedAfterMs: v.decidedAt ? v.decidedAt - v.createdAt : undefined } : null,
    familyActions,
    policeDraft,
    generatedBy: "template",
  };
}

/** Does this call warrant alerting every enrolled relative? (P9) */
export function shouldAlert(call: Call): boolean {
  if (call.outcome === "blocked_by_family" || call.outcome === "unverified_no_answer") return true;
  return call.signals.some((s) => s.kind === "money" || s.kind === "authority_claim" || s.kind === "injection_attempt");
}
