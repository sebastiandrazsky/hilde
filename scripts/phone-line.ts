/**
 * Registers, lists or removes the telephone number at xAI (Direct SIP, origin "byo_trunk").
 *
 *   bun scripts/phone-line.ts register <+E.164 number> <https webhook url>
 *   bun scripts/phone-line.ts list
 *   bun scripts/phone-line.ts remove <phone_number_id>
 *
 * xAI accepts calls for the number only from the carrier's signalling addresses given below. The signing
 * secret for the webhook is returned once: it is written to .env (git-ignored) as XAI_SIP_WEBHOOK_SECRET
 * and never printed.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const API = process.env.XAI_API_BASE ?? "https://api.x.ai";
const KEY = process.env.XAI_API_KEY ?? "";
/**
 * Callcentric's networks. The first two are the ones it publishes for firewalls
 * (callcentric.com/faq/51/552); the third belongs to the same operator (AS27537).
 */
const CARRIER_RANGES = (process.env.HILDE_PHONE_ALLOW ?? "199.87.144.0/21,204.11.192.0/22,66.193.176.0/23").split(",").map((s) => s.trim());

if (!KEY) {
  console.error("XAI_API_KEY is not set (expected in .env).");
  process.exit(1);
}
const headers = { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" };
const [cmd, a, b] = process.argv.slice(2);

/** what may be printed of a response: no secret, and only the first and last digits of numbers are not needed here (the number is ours) */
function printable(v: unknown): unknown {
  return JSON.parse(JSON.stringify(v, (k, val) => (/secret|password/i.test(k) ? "[not printed]" : val)));
}

function saveSecret(secret: string) {
  const file = ".env";
  const line = `XAI_SIP_WEBHOOK_SECRET=${secret}`;
  const old = existsSync(file) ? readFileSync(file, "utf8") : "";
  const next = /^XAI_SIP_WEBHOOK_SECRET=.*$/m.test(old) ? old.replace(/^XAI_SIP_WEBHOOK_SECRET=.*$/m, line) : `${old.replace(/\n*$/, "\n")}${line}\n`;
  writeFileSync(file, next);
}

if (cmd === "register") {
  if (!a || !/^\+\d{8,15}$/.test(a) || !b || !b.startsWith("https://")) {
    console.error("usage: bun scripts/phone-line.ts register <+E.164 number> <https webhook url>");
    process.exit(1);
  }
  const r = await fetch(`${API}/v2/phone-numbers`, {
    method: "POST",
    headers,
    body: JSON.stringify({ origin: "byo_trunk", name: "Hilde demo line", phone_number: a, webhook: { url: b }, sip_auth: { allowed_addresses: CARRIER_RANGES } }),
  });
  const text = await r.text();
  let body: any = null;
  try {
    body = JSON.parse(text);
  } catch {
    /* printed below as text */
  }
  const secret = body?.webhook?.dispatch_signing_secret;
  if (r.ok && typeof secret === "string" && secret) {
    saveSecret(secret);
    console.log(`registered: HTTP ${r.status}`);
    console.log(JSON.stringify(printable(body), null, 2));
    console.log("The signing secret was written to .env as XAI_SIP_WEBHOOK_SECRET.");
  } else {
    console.error(`not registered: HTTP ${r.status}`);
    console.error(body ? JSON.stringify(printable(body), null, 2) : text.slice(0, 600));
    process.exit(1);
  }
} else if (cmd === "list") {
  const r = await fetch(`${API}/v2/phone-numbers`, { headers });
  const text = await r.text();
  try {
    console.log(`HTTP ${r.status}\n${JSON.stringify(printable(JSON.parse(text)), null, 2)}`);
  } catch {
    console.log(`HTTP ${r.status}\n${text.slice(0, 600)}`);
  }
} else if (cmd === "remove" && a) {
  const r = await fetch(`${API}/v2/phone-numbers/${encodeURIComponent(a)}`, { method: "DELETE", headers });
  console.log(`HTTP ${r.status} ${r.status === 204 ? "removed" : (await r.text()).slice(0, 300)}`);
} else {
  console.error("usage: bun scripts/phone-line.ts register|list|remove …");
  process.exit(1);
}
