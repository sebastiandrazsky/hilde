/**
 * Checks the STAGE household path on a LOCAL server: owner sign-in, invites, two enrolled phones,
 * a genuine call that is confirmed, rings on the protected person's phone, is answered and finished.
 *
 *   bun scripts/verify-stage.ts
 *
 * Local only, on purpose: enrolling replaces a member's key, and running this against the deployed
 * server would log the presenter's real phones out of the stage household.
 * Needs HILDE_STAGE_ADMIN_CODE in .env (never printed).
 */
import { KEY_ALGORITHM, SIGN_ALGORITHM, type OmaView, type ServerMsg, type StageView, approvalMessage, deviceAuthMessage, enrollProofMessage } from "../shared/protocol";
import { HildeClient, sleep } from "../evals/lib";
import { startLocalServer } from "../evals/server";

const code = process.env.HILDE_STAGE_ADMIN_CODE;
if (!code) {
  console.error("HILDE_STAGE_ADMIN_CODE is not set.");
  process.exit(2);
}
const s = await startLocalServer({ scriptedOnly: true });
const c = new HildeClient(s.base);
const enc = new TextEncoder();
const b64u = (b: ArrayBuffer) => Buffer.from(new Uint8Array(b)).toString("base64url");
let failed = 0;
const checks: { name: string; ok: boolean; detail: string }[] = [];
const check = (name: string, ok: boolean, detail = "") => {
  checks.push({ name, ok, detail });
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `: ${detail}` : ""}`);
};
function live<V>(url: string, role: string) {
  const state: { view: V | null; ws: WebSocket } = { view: null, ws: new WebSocket(url) };
  state.ws.addEventListener("message", (m: MessageEvent) => {
    if (typeof m.data !== "string") return;
    const msg = JSON.parse(m.data) as ServerMsg;
    if (msg.type === "view" && msg.view.role === role) state.view = msg.view as V;
  });
  return state;
}
const until = async (f: () => boolean, ms = 4000) => {
  const end = Date.now() + ms;
  while (!f() && Date.now() < end) await sleep(40);
  return f();
};

try {
  const bad = await c.http("POST", "/api/owner/login", { adminCode: "wrong-code" });
  check("a wrong admin code is refused", bad.status === 401, `HTTP ${bad.status}`);
  const login = await c.http("POST", "/api/owner/login", { adminCode: code });
  check("the owner signs in with the admin code", login.status === 200 && !!login.json?.ownerToken, `HTTP ${login.status}`);
  const owner = login.json.ownerToken as string;
  const hh = login.json.household;
  check("the stage household has its two relatives", hh.members.map((m: any) => m.id).join(",") === "sebastian,maria", hh.members.map((m: any) => `${m.name} (${m.relation})`).join(", "));

  // two phones enroll through owner invites
  const phones: Record<string, { keys: CryptoKeyPair; cert: string }> = {};
  for (const id of ["sebastian", "maria"]) {
    const inv = await c.http("POST", "/api/owner/invite", { memberId: id }, owner);
    const keys = (await crypto.subtle.generateKey(KEY_ALGORITHM, false, ["sign", "verify"])) as CryptoKeyPair;
    const jwk = await crypto.subtle.exportKey("jwk", keys.publicKey);
    const proof = b64u(await crypto.subtle.sign(SIGN_ALGORITHM, keys.privateKey, enc.encode(enrollProofMessage(inv.json.invite))));
    const r = await c.http("POST", "/api/enroll", { invite: inv.json.invite, publicKeyJwk: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y }, proof });
    check(`${id}'s phone enrolls with a one-time invite`, r.status === 200 && !!r.json?.cert, `HTTP ${r.status}`);
    const again = await c.http("POST", "/api/enroll", { invite: inv.json.invite, publicKeyJwk: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y }, proof });
    check(`${id}'s invite cannot be used twice`, again.status === 403 && again.json?.error === "invite_invalid", `HTTP ${again.status} ${again.json?.error}`);
    phones[id] = { keys, cert: r.json.cert };
  }

  const stageTok = (await c.http("POST", "/api/owner/token", { role: "stage" }, owner)).json.token as string;
  const omaTok = (await c.http("POST", "/api/owner/token", { role: "oma" }, owner)).json.token as string;
  const wsBase = s.base.replace(/^http/, "ws");
  const stage = live<StageView>(`${wsBase}/ws?token=${stageTok}`, "stage");
  const oma = live<OmaView>(`${wsBase}/ws?token=${omaTok}`, "oma");
  check("stage and Oma screens connect", await until(() => !!stage.view && !!oma.view), `Oma status "${oma.view?.status}"`);

  // Sebastian's phone goes online (proves its key)
  const fam = new WebSocket(`${wsBase}/ws?role=family`);
  let famView: any = null;
  fam.addEventListener("message", async (m: MessageEvent) => {
    const msg = JSON.parse(String(m.data)) as ServerMsg;
    if (msg.type === "family.challenge") fam.send(JSON.stringify({ type: "family.auth", signature: b64u(await crypto.subtle.sign(SIGN_ALGORITHM, phones.sebastian!.keys.privateKey, enc.encode(deviceAuthMessage(msg.nonce)))) }));
    else if (msg.type === "view") famView = msg.view;
  });
  await new Promise<void>((r) => fam.addEventListener("open", () => r()));
  fam.send(JSON.stringify({ type: "family.hello", cert: phones.sebastian!.cert }));
  check("Sebastian's phone proves its key and is shown online", await until(() => !!stage.view?.household.members.find((m) => m.id === "sebastian")?.online));

  // a genuine call
  const start = await c.http("POST", "/api/calls", { line: hh.line, mode: "text", lang: "de" });
  check("a caller reaches the stage line", start.status === 200, `HTTP ${start.status}`);
  const call = start.json;
  const busy = await c.http("POST", "/api/calls", { line: hh.line, mode: "text" });
  check("a second caller gets 'line busy'", busy.status === 409, `HTTP ${busy.status}`);
  await c.http("POST", `/api/calls/${call.callId}/text`, { callToken: call.callToken, text: "Hallo, hier ist Sebastian. Ich wollte nur kurz mit der Oma reden." });
  check("Hilde asks the real Sebastian", await until(() => famView?.pending?.status === "pending"), `question: "${famView?.pending?.question ?? ""}"`);
  check("Oma's phone is still quiet", oma.view?.status !== "ringing" && oma.view?.status !== "in_call", `Oma status "${oma.view?.status}"`);
  check("the stage view does not contain the challenge", !JSON.stringify(stage.view).includes("hilde-approval-v1"));

  const pending = famView.pending;
  const sig = b64u(await crypto.subtle.sign(SIGN_ALGORITHM, phones.sebastian!.keys.privateKey, enc.encode(approvalMessage(pending.challenge, "confirm"))));
  const byMaria = b64u(await crypto.subtle.sign(SIGN_ALGORITHM, phones.maria!.keys.privateKey, enc.encode(approvalMessage(pending.challenge, "confirm"))));
  const wrong = await c.http("POST", `/api/verify/${pending.id}/decision`, { cert: phones.maria!.cert, decision: "confirm", signature: byMaria });
  check("Maria's phone cannot answer for Sebastian", wrong.status === 403 && wrong.json?.error === "wrong_member", `${wrong.json?.error}`);
  const ok = await c.http("POST", `/api/verify/${pending.id}/decision`, { cert: phones.sebastian!.cert, decision: "confirm", signature: sig });
  check("Sebastian's signed confirmation is accepted", ok.status === 200, `HTTP ${ok.status}`);
  check("Oma's phone rings, and only now", await until(() => oma.view?.status === "ringing"), `verified as "${oma.view?.call?.verifiedName}", ${oma.view?.call?.verifiedHow ?? ""}`);
  oma.ws.send(JSON.stringify({ type: "oma.answer", callId: call.callId }));
  check("Oma answers and the call is connected", await until(() => oma.view?.status === "in_call" && stage.view?.activeCall?.state === "connected"));
  oma.ws.send(JSON.stringify({ type: "oma.hangup", callId: call.callId }));
  check("the call ends as completed", await until(() => stage.view?.lastCall?.outcome === "completed" && !stage.view?.activeCall), `outcome "${stage.view?.lastCall?.outcome}"`);
  for (const x of [stage.ws, oma.ws, fam]) x.close();
} catch (e) {
  check("run completed", false, e instanceof Error ? e.message : String(e));
} finally {
  await s.stop();
}
const out = "evals/results/stage-flow-local.json";
await Bun.write(
  out,
  JSON.stringify(
    { what: "Stage household: owner sign-in, one-time invites, two enrolled phones, a confirmed call that rings and connects", target: "local server", engine: "scripted (SIMULATED)", at: new Date().toISOString(), passed: checks.filter((c) => c.ok).length, total: checks.length, checks },
    null,
    2,
  ) + "\n",
);
console.log(failed ? `\n${failed} check(s) FAILED  ->  ${out}` : `\n${checks.length}/${checks.length} stage checks passed  ->  ${out}`);
process.exit(failed ? 1 : 0);
