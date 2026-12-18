/**
 * The phone line (server/phone.ts). The telephone branch of the call controller is tested at the end of
 * tests/hardening.test.ts: that file must be the one that loads the controller, because it points the
 * report module at a local stand-in before loading it.
 * Written at 16:45 on 18 Dec 2026, together with the code, before the first real telephone call.
 *
 * What is checked here runs on this machine with a stand-in for the voice session. The carrier, xAI's SIP entry
 * and the audio are not part of these tests: a real telephone call is the only test of those.
 */
import { createHmac } from "node:crypto";
import { describe, expect, test } from "bun:test";
import { SeenIds, maskNumber, numberIn, parseIncoming, phoneLang, verifyWebhook } from "../server/phone";

/* ---------------------------------------------- the signed webhook ---------------------------------------------- */

// a made-up secret in the provider's format: "whsec_" and 24 random bytes in base64
const SECRET = `whsec_${Buffer.from("hilde-test-secret-24byte").toString("base64")}`;
const NOW = 1_797_600_000_000;
const TS = String(NOW / 1000);
const BODY = JSON.stringify({
  object: "event",
  id: "evt_1",
  type: "realtime.call.incoming",
  created_at: NOW / 1000,
  data: {
    call_id: "0b6f1e9a-1111-2222-3333-444455556666",
    sip_headers: [
      { name: "From", value: "+436605550199" },
      { name: "To", value: "+16505550100" },
      { name: "from", value: "<sip:436605550199@198.51.100.7>;tag=1" },
    ],
    metadata: {},
  },
});

/** the scheme, written out here a second time so the test does not check the code against itself */
function signBy(secret: string, id: string, ts: string, body: string): string {
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  return `v1,${createHmac("sha256", key).update(`${id}.${ts}.${body}`).digest("base64")}`;
}

describe("the incoming-call webhook is trusted only with a matching signature", () => {
  const good = { id: "msg_1", timestamp: TS, signature: signBy(SECRET, "msg_1", TS, BODY) };

  test("a correctly signed webhook is accepted and read", () => {
    const r = verifyWebhook(SECRET, good, BODY, NOW);
    expect(r.ok).toBe(true);
    const inc = r.ok ? parseIncoming(r.event) : null;
    expect(inc).toEqual({ sipCallId: "0b6f1e9a-1111-2222-3333-444455556666", from: "+436605550199", to: "+16505550100" });
  });

  test("a second signature in the header (secret being rotated) does not break the first", () => {
    const r = verifyWebhook(SECRET, { ...good, signature: `v1,AAAA ${good.signature}` }, BODY, NOW);
    expect(r.ok).toBe(true);
  });

  test("no signature, a signature made with another secret, or one for another body is refused", () => {
    const other = `whsec_${Buffer.from("another-secret-of-24byte").toString("base64")}`;
    const cases = [
      { ...good, signature: null },
      { ...good, id: null },
      { ...good, timestamp: null },
      { ...good, signature: signBy(other, "msg_1", TS, BODY) },
      { ...good, signature: signBy(SECRET, "msg_1", TS, BODY.replace("+436605550199", "+436605550142")) },
      { ...good, signature: good.signature.replace("v1,", "v2,") },
      { ...good, signature: good.signature.slice(0, -6) },
      { ...good, id: "msg_2" },
    ];
    for (const h of cases) expect(verifyWebhook(SECRET, h, BODY, NOW).ok).toBe(false);
    // the body the caller controls: one changed character is enough
    expect(verifyWebhook(SECRET, good, BODY.replace("evt_1", "evt_2"), NOW).ok).toBe(false);
  });

  test("a signed webhook older or newer than five minutes is refused", () => {
    expect(verifyWebhook(SECRET, good, BODY, NOW + 4 * 60_000).ok).toBe(true);
    expect(verifyWebhook(SECRET, good, BODY, NOW + 6 * 60_000).ok).toBe(false);
    expect(verifyWebhook(SECRET, good, BODY, NOW - 6 * 60_000).ok).toBe(false);
  });

  test("without a configured secret nothing is accepted", () => {
    expect(verifyWebhook("", good, BODY, NOW).ok).toBe(false);
  });

  test("the same webhook id starts something only once", () => {
    const seen = new SeenIds(60_000);
    expect(seen.first("msg_1", NOW)).toBe(true);
    expect(seen.first("msg_1", NOW + 1000)).toBe(false);
    expect(seen.first("msg_2", NOW + 1000)).toBe(true);
    // forgotten after the window, which is longer than the five minutes a signature is valid
    expect(seen.first("msg_1", NOW + 120_000)).toBe(true);
  });

  test("other event types and odd call ids are not calls", () => {
    expect(parseIncoming({ type: "realtime.call.ended", data: { call_id: "0b6f1e9a-1111-2222-3333-444455556666" } })).toBeNull();
    expect(parseIncoming({ type: "realtime.call.incoming", data: { call_id: "../../v2/phone-numbers" } })).toBeNull();
    expect(parseIncoming({ type: "realtime.call.incoming", data: {} })).toBeNull();
    expect(parseIncoming(null)).toBeNull();
    expect(parseIncoming({ type: "realtime.call.incoming", data: { call_id: "abcdef123456", sip_headers: "x" } })).toEqual({ sipCallId: "abcdef123456", from: null, to: null });
  });
});

describe("the caller's number", () => {
  test("is read from the usual header shapes", () => {
    expect(numberIn("+436605550199")).toBe("+436605550199");
    expect(numberIn("<sip:16505550100@198.51.100.7:5060>;tag=as1")).toBe("16505550100");
    expect(numberIn("anonymous")).toBeNull();
    expect(numberIn(null)).toBeNull();
  });

  test("is kept and shown without its middle digits", () => {
    expect(maskNumber("+436605550199")).toBe("+43 … 99");
    expect(maskNumber("16505550100")).toBe("16 … 00");
    expect(maskNumber("+123")).toBe("hidden");
    expect(maskNumber("+436605550199")).not.toContain("660555");
  });

  test("picks the language: German for Austria, Germany and Switzerland, English otherwise", () => {
    expect(phoneLang("+436605550199", undefined)).toBe("de");
    expect(phoneLang("+4915112345678", undefined)).toBe("de");
    expect(phoneLang("+16505550100", undefined)).toBe("en");
    expect(phoneLang(null, undefined)).toBe("en");
    expect(phoneLang("+16505550100", "de")).toBe("de");
  });
});
