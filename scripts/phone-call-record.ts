/**
 * Saves the record of the last telephone call on the stage household of a running server, as evidence.
 *
 *   bun scripts/phone-call-record.ts <base url> [result file]
 *
 * It signs in as the owner (HILDE_STAGE_ADMIN_CODE from .env, never printed), opens the stage view and
 * takes the last call whose first step says it came in over the telephone network.
 * What is saved: states with times, outcome, every step of the record, what Hilde said, and for the caller
 * only the number of words of each turn. The caller's words are a real person's speech and stay out of the
 * repository; the caller's number is already masked by the server. No audio exists on the server.
 */
import { writeFileSync } from "node:fs";
import type { CallView, StageView } from "../shared/protocol";

const base = (process.argv[2] ?? "").replace(/\/$/, "");
const outFile = process.argv[3] ?? "evals/results/phone-call-deployed.json";
const code = process.env.HILDE_STAGE_ADMIN_CODE;
if (!base || !code) {
  console.error("usage: bun scripts/phone-call-record.ts <base url> [result file]   (needs HILDE_STAGE_ADMIN_CODE)");
  process.exit(1);
}
const post = async (path: string, body: unknown, bearer?: string) => {
  const r = await fetch(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json", ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) }, body: JSON.stringify(body) });
  return { status: r.status, json: (await r.json().catch(() => null)) as any };
};
const health = (await (await fetch(`${base}/api/health`)).json()) as { commit?: string };
const login = await post("/api/owner/login", { adminCode: code });
if (login.status !== 200) {
  console.error(`owner sign-in failed: HTTP ${login.status}`);
  process.exit(1);
}
const stageTok = (await post("/api/owner/token", { role: "stage" }, login.json.ownerToken)).json?.token as string;
const view = await new Promise<StageView | null>((resolve) => {
  const ws = new WebSocket(`${base.replace(/^http/, "ws")}/ws?token=${stageTok}`);
  const t = setTimeout(() => (ws.close(), resolve(null)), 8000);
  ws.addEventListener("message", (m: MessageEvent) => {
    const msg = JSON.parse(String(m.data));
    if (msg.type === "view") {
      clearTimeout(t);
      ws.close();
      resolve(msg.view as StageView);
    }
  });
});
if (!view) {
  console.error("no stage view received");
  process.exit(1);
}
const isPhone = (c: CallView | null | undefined) => !!c && c.timeline[0]?.title === "Hilde answered a telephone call";
const call = isPhone(view.activeCall) ? view.activeCall! : isPhone(view.lastCall) ? view.lastCall! : null;
if (!call) {
  console.error("the stage household's last call was not a telephone call");
  process.exit(1);
}
const words = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;
const t0 = call.startedAt;
const record = {
  base,
  commit: health.commit ?? null,
  savedAt: new Date().toISOString(),
  note: "A real telephone call to the demo number, read from the server's own record. The caller's words are replaced by word counts. The server holds no audio of the call.",
  call: {
    shortId: call.shortId,
    startedAt: new Date(call.startedAt).toISOString(),
    endedAt: call.endedAt ? new Date(call.endedAt).toISOString() : null,
    seconds: call.endedAt ? Math.round((call.endedAt - call.startedAt) / 1000) : null,
    state: call.state,
    outcome: call.outcome ?? null,
    lang: call.lang,
    mode: call.mode,
    brain: call.brain,
    callerIdShown: call.callerId,
    signals: call.signals.map((s) => s.kind),
    // a "signal" step quotes the caller word for word: the quote is replaced by its length
    steps: call.timeline.map((s) => ({
      atSecond: Math.round((s.at - t0) / 100) / 10,
      actor: s.actor,
      kind: s.kind,
      title: s.title,
      detail: s.kind === "signal" && s.detail ? `[the caller's words, ${words(s.detail)} words]` : (s.detail ?? null),
    })),
    turns: call.transcript.map((l) => ({ atSecond: Math.round((l.at - t0) / 100) / 10, who: l.who, ...(l.who === "caller" ? { words: words(l.text) } : { text: l.text }) })),
  },
};
const callerTurns = record.call.turns.filter((t) => t.who === "caller").length;
const hildeTurns = record.call.turns.filter((t) => t.who === "hilde").length;
const summary = {
  callerTurns,
  hildeTurns,
  twoWay: callerTurns > 0 && hildeTurns > 1,
  saidSheIsAnAI: call.timeline.some((s) => s.kind === "disclose"),
  everRangOrConnected: call.timeline.some((s) => s.kind === "connect"),
  lineFreeWhenSaved: view.activeCall === null,
};
writeFileSync(outFile, `${JSON.stringify({ ...record, summary }, null, 2)}\n`);
console.log(`call ${call.shortId}: ${record.call.state}/${record.call.outcome}, ${record.call.seconds} s, caller turns ${callerTurns}, Hilde turns ${hildeTurns}  ->  ${outFile}`);
