/**
 * The phone line: calls that arrive over the telephone network.
 * Written from 16:40 on 18 Dec 2026, after Sebastian bought a number at a SIP carrier.
 *
 * Path: carrier -> sip.voice.x.ai (xAI's SIP entry) -> xAI sends this server a signed webhook
 * "realtime.call.incoming" -> the server joins the call's realtime session with the call id.
 * xAI carries the audio between the phone caller and the voice model. On this path the server never
 * receives or stores audio: it sees transcripts and tool calls and applies the same policy as for a
 * call from the browser.
 *
 * A webhook is trusted only when its signature matches (Standard Webhooks: HMAC-SHA256 over
 * "<id>.<timestamp>.<body>"), its timestamp is within five minutes, and its id was not seen before.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Lang } from "../shared/protocol";

const API_BASE = process.env.XAI_API_BASE ?? "https://api.x.ai";
const TOLERANCE_S = 5 * 60;

export type WebhookCheck = { ok: true; event: unknown } | { ok: false; reason: string };

export interface WebhookHeaders {
  id: string | null;
  timestamp: string | null;
  signature: string | null;
}

export function webhookSignature(secret: string, id: string, timestamp: string, rawBody: string): string {
  const key = Buffer.from(secret.startsWith("whsec_") ? secret.slice(6) : secret, "base64");
  return createHmac("sha256", key).update(`${id}.${timestamp}.${rawBody}`).digest("base64");
}

export function verifyWebhook(secret: string, headers: WebhookHeaders, rawBody: string, nowMs: number): WebhookCheck {
  if (!secret) return { ok: false, reason: "no signing secret configured" };
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature) return { ok: false, reason: "signature headers missing" };
  if (id.length > 200 || !/^\d{1,12}$/.test(timestamp)) return { ok: false, reason: "malformed signature headers" };
  if (Math.abs(nowMs / 1000 - Number(timestamp)) > TOLERANCE_S) return { ok: false, reason: "timestamp outside the five-minute window" };
  const expected = Buffer.from(webhookSignature(secret, id, timestamp, rawBody), "base64");
  let match = false;
  // the header may carry several signatures ("v1,<base64> v1,<base64>") while a secret is rotated
  for (const part of signature.split(" ").slice(0, 8)) {
    const comma = part.indexOf(",");
    if (comma < 0 || part.slice(0, comma) !== "v1") continue;
    const got = Buffer.from(part.slice(comma + 1), "base64");
    if (got.length === expected.length && timingSafeEqual(got, expected)) match = true;
  }
  if (!match) return { ok: false, reason: "signature does not match" };
  try {
    return { ok: true, event: JSON.parse(rawBody) };
  } catch {
    return { ok: false, reason: "body is not JSON" };
  }
}

/** Webhook ids already acted on. A webhook that is sent again, by the provider or by anyone who recorded it, starts nothing. */
export class SeenIds {
  private seen = new Map<string, number>();
  constructor(private ttlMs = 15 * 60 * 1000) {}
  /** true the first time an id is shown, false after that */
  first(id: string, nowMs: number): boolean {
    for (const [k, at] of this.seen) if (nowMs - at > this.ttlMs) this.seen.delete(k);
    if (this.seen.has(id)) return false;
    this.seen.set(id, nowMs);
    return true;
  }
}

export interface IncomingPhoneCall {
  sipCallId: string;
  from: string | null;
  to: string | null;
}

/** Reads a "realtime.call.incoming" event. Anything else, or a call id that is not a plain token, gives null. */
export function parseIncoming(event: unknown): IncomingPhoneCall | null {
  const e = event as { type?: unknown; data?: { call_id?: unknown; sip_headers?: unknown } } | null;
  if (!e || e.type !== "realtime.call.incoming") return null;
  const id = e.data?.call_id;
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{8,80}$/.test(id)) return null;
  const headers = Array.isArray(e.data?.sip_headers) ? (e.data!.sip_headers as unknown[]) : [];
  const get = (name: string) => {
    for (const h of headers) {
      const x = h as { name?: unknown; value?: unknown } | null;
      if (x && typeof x.name === "string" && x.name.toLowerCase() === name && typeof x.value === "string") return x.value.slice(0, 200);
    }
    return null;
  };
  return { sipCallId: id, from: numberIn(get("from")), to: numberIn(get("to")) };
}

/** the telephone number inside a header value such as "+4366012345", "sip:16505550100@host" or "<tel:+1650…>" */
export function numberIn(value: string | null): string | null {
  if (!value) return null;
  const m = /\+?\d{6,15}/.exec(value);
  return m ? m[0] : null;
}

/**
 * A caller's number as it may be shown on the board and kept in the call record: country digits and
 * the last two digits. The stage screen is public, and a caller's full number is nobody's business there.
 */
export function maskNumber(number: string): string {
  const plus = number.startsWith("+") ? "+" : "";
  const digits = number.replace(/\D/g, "");
  if (digits.length < 6) return "hidden";
  return `${plus}${digits.slice(0, 2)} … ${digits.slice(-2)}`;
}

/** German for callers from Austria, Germany and Switzerland, English for everybody else. HILDE_PHONE_LANG overrides. */
export function phoneLang(from: string | null, forced = process.env.HILDE_PHONE_LANG): Lang {
  if (forced === "de" || forced === "en") return forced;
  const digits = (from ?? "").replace(/\D/g, "").replace(/^00/, "");
  return /^(43|49|41)/.test(digits) ? "de" : "en";
}

/** Ends the phone call at xAI. Safe to repeat: a call that has already ended still answers 2xx. */
export async function sipHangup(apiKey: string, sipCallId: string): Promise<boolean> {
  if (!apiKey) return false;
  try {
    const r = await fetch(`${API_BASE}/v1/realtime/calls/${encodeURIComponent(sipCallId)}/hangup`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(8000),
    });
    return r.ok;
  } catch {
    return false;
  }
}
