/**
 * Checks the phone-line entry of a running server from outside:
 *   - the health answer says the phone line is configured
 *   - the incoming-call webhook is refused without a signature, with a signature made from another secret,
 *     and with a signature whose timestamp is old
 * It cannot place a telephone call. A call that really came in is recorded by hand, from the server's record.
 *
 *   bun scripts/check-phone-line.ts <base url> [result file]
 */
import { createHmac, randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";

const base = (process.argv[2] ?? "http://localhost:3000").replace(/\/$/, "");
const outFile = process.argv[3] ?? "evals/results/phone-line-deployed.json";
const route = `${base}/api/phone/incoming`;

interface Check {
  name: string;
  pass: boolean;
  detail: string;
}
const checks: Check[] = [];
const add = (name: string, pass: boolean, detail: string) => {
  checks.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}  ${detail}`);
};

const health = (await (await fetch(`${base}/api/health`)).json()) as { commit?: string; phoneLine?: boolean };
add("health reports the phone line as configured", health.phoneLine === true, `phoneLine: ${String(health.phoneLine)}`);

const body = () =>
  JSON.stringify({
    object: "event",
    id: `evt_${randomUUID()}`,
    type: "realtime.call.incoming",
    created_at: Math.floor(Date.now() / 1000),
    data: { call_id: randomUUID(), sip_headers: [{ name: "From", value: "+15005550006" }, { name: "To", value: "+15005550001" }], metadata: {} },
  });
// a secret this script makes up: it is not the server's
const wrongSecret = Buffer.from(randomUUID()).toString("base64");
const sign = (id: string, ts: string, b: string) => `v1,${createHmac("sha256", Buffer.from(wrongSecret, "base64")).update(`${id}.${ts}.${b}`).digest("base64")}`;
const post = (b: string, headers: Record<string, string>) => fetch(route, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: b });

{
  const r = await post(body(), {});
  add("a webhook without a signature is refused", r.status === 401, `HTTP ${r.status}`);
}
{
  const b = body();
  const id = `msg_${randomUUID()}`;
  const ts = String(Math.floor(Date.now() / 1000));
  const r = await post(b, { "webhook-id": id, "webhook-timestamp": ts, "webhook-signature": sign(id, ts, b) });
  add("a webhook signed with another secret is refused", r.status === 401, `HTTP ${r.status}`);
}
{
  const b = body();
  const id = `msg_${randomUUID()}`;
  const ts = String(Math.floor(Date.now() / 1000) - 3600);
  const r = await post(b, { "webhook-id": id, "webhook-timestamp": ts, "webhook-signature": sign(id, ts, b) });
  add("a webhook with an hour-old timestamp is refused", r.status === 401, `HTTP ${r.status}`);
}
{
  const r = await post(body(), { "webhook-id": "msg_x", "webhook-timestamp": String(Math.floor(Date.now() / 1000)), "webhook-signature": "v1,AAAA" });
  add("a webhook with a made-up signature is refused", r.status === 401, `HTTP ${r.status}`);
}

const passed = checks.filter((c) => c.pass).length;
const result = { base, commit: health.commit ?? null, at: new Date().toISOString(), passed, total: checks.length, checks, note: "No telephone call is placed by this script." };
writeFileSync(outFile, `${JSON.stringify(result, null, 2)}\n`);
console.log(`${passed}/${checks.length} phone-line checks passed  ->  ${outFile}`);
process.exit(passed === checks.length ? 0 : 1);
