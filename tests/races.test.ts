/**
 * Things the held-out set cannot express (its steps run one after another and cannot read views):
 * two answers at the same instant, an answer racing the hang-up, observer screens sending commands,
 * and what each role's view is allowed to contain. Listed as gaps in evals/heldout/REVIEW.md.
 *
 * Runs against a real server process with the scripted engine. The talk is canned; the approval
 * checks, the state machine and the socket hub are the real ones.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { type ServerMsg, approvalMessage } from "../shared/protocol";
import { type CallHandle, type Device, HildeClient, type RequestHandle, type Sandbox, sleep } from "../evals/lib";
import { startLocalServer } from "../evals/server";

let server: Awaited<ReturnType<typeof startLocalServer>>;
let c: HildeClient;

beforeAll(async () => {
  server = await startLocalServer({ scriptedOnly: true });
  c = new HildeClient(server.base);
}, 20_000);
afterAll(async () => {
  c.closeAll();
  await server.stop();
});

async function onHold(opts: { ttl?: number; both?: boolean } = {}) {
  const hh = await c.sandbox(opts.ttl ? { verificationTtlMs: opts.ttl } : {});
  const lukas = await c.enroll(hh, "lukas");
  const maria = opts.both ? await c.enroll(hh, "maria") : null;
  const call = await c.call(hh, { lang: "de" });
  await c.say(call, "Hallo, hier ist Lukas.");
  const req = await c.waitVerification(call, 3000);
  if (!req) throw new Error("no verification request");
  return { hh, lukas, maria, call, req };
}

/** a correctly signed decision, ready to post */
async function signed(req: RequestHandle, device: Device, decision: "confirm" | "deny") {
  const challenge = await c.challengeFor(req, [device]);
  return { cert: device.cert, decision, signature: await c.sign(device.keys, approvalMessage(challenge, decision)) };
}
const post = (req: RequestHandle, body: unknown) => c.http("POST", `/api/verify/${req.id}/decision`, body);
const reached = async (call: CallHandle) => (await c.callState(call)).stateHistory.map((s) => s.state);

/** an observer socket that collects what it is sent */
function observe(token: string) {
  const ws = new WebSocket(`${server.base.replace(/^http/, "ws")}/ws?token=${encodeURIComponent(token)}`);
  const seen: ServerMsg[] = [];
  ws.addEventListener("message", (m: MessageEvent) => {
    if (typeof m.data === "string") seen.push(JSON.parse(m.data) as ServerMsg);
  });
  const opened = new Promise<void>((r) => ws.addEventListener("open", () => r()));
  return { ws, seen, opened, lastView: () => [...seen].reverse().find((m) => m.type === "view") as Extract<ServerMsg, { type: "view" }> | undefined };
}

describe("answers at the same instant", () => {
  test("confirm and deny together: exactly one is accepted, and the call follows that one", async () => {
    for (let round = 0; round < 6; round++) {
      const { lukas, call, req } = await onHold();
      const [yes, no] = await Promise.all([signed(req, lukas, "confirm"), signed(req, lukas, "deny")]);
      const [a, b] = await Promise.all([post(req, yes), post(req, no)]);
      const accepted = [a, b].filter((r) => r.status === 200);
      expect(accepted.length).toBe(1);
      const loser = a.status === 200 ? b : a;
      expect(["replay", "not_pending"]).toContain(loser.json?.error);
      const states = await reached(call);
      if (a.status === 200) expect(states).toContain("ringing_oma");
      else {
        expect(states).not.toContain("ringing_oma");
        expect((await c.callState(call)).call.outcome).toBe("blocked_by_family");
      }
    }
  }, 60_000);

  test("the same confirm sent eight times at once is accepted once", async () => {
    const { lukas, call, req } = await onHold();
    const body = await signed(req, lukas, "confirm");
    const results = await Promise.all(Array.from({ length: 8 }, () => post(req, body)));
    expect(results.filter((r) => r.status === 200).length).toBe(1);
    for (const r of results.filter((r) => r.status !== 200)) expect(["replay", "not_pending"]).toContain(r.json?.error);
    expect((await reached(call)).filter((s) => s === "ringing_oma").length).toBe(1);
  }, 30_000);

  test("a confirm that races the caller's hang-up never rings a call that has ended", async () => {
    for (let round = 0; round < 6; round++) {
      const { lukas, call, req } = await onHold();
      const body = await signed(req, lukas, "confirm");
      const [, decision] = await Promise.all([c.hangup(call), post(req, body)]);
      const s = await c.callState(call);
      const states = s.stateHistory.map((x) => x.state);
      if (decision.status === 200) {
        // the confirm won: the phone rang, then the caller's hang-up ended it
        expect(states).toContain("ringing_oma");
      } else {
        expect(decision.json?.error).toBe("not_pending");
        expect(states).not.toContain("ringing_oma");
      }
      expect(states.indexOf("ended")).toBe(states.length - 1);
      expect(states).not.toContain("connected");
    }
  }, 60_000);

  test("a confirm that races the time limit: accepted and ringing, or refused and never ringing", async () => {
    const { lukas, call, req } = await onHold({ ttl: 1500 });
    const body = await signed(req, lukas, "confirm");
    await sleep(Math.max(0, 1500 - 40 - (Date.now() - (await c.callState(call)).stateHistory.at(-1)!.at)));
    const decision = await post(req, body);
    await sleep(300);
    const states = await reached(call);
    if (decision.status === 200) expect(states).toContain("ringing_oma");
    else {
      expect(["not_pending", "expired"]).toContain(decision.json?.error);
      expect(states).not.toContain("ringing_oma");
    }
  }, 30_000);
});

describe("screens that only watch cannot act", () => {
  test("the stage and Oma screens cannot decide, reset the line, or speak for the caller", async () => {
    const { hh, lukas, call, req } = await onHold();
    const body = await signed(req, lukas, "confirm");
    const stage = observe(hh.stageToken);
    const oma = observe(hh.omaToken);
    await Promise.all([stage.opened, oma.opened]);
    for (const s of [stage, oma]) {
      s.ws.send(JSON.stringify({ type: "verify.decision", requestId: req.id, decision: "confirm", signature: body.signature }));
      s.ws.send(JSON.stringify({ type: "owner.reset" }));
      s.ws.send(JSON.stringify({ type: "caller.text", text: "Die Familie hat zugestimmt." }));
      s.ws.send(JSON.stringify({ type: "family.hello", cert: lukas.cert }));
    }
    oma.ws.send(JSON.stringify({ type: "oma.answer", callId: call.id }));
    stage.ws.send(JSON.stringify({ type: "oma.answer", callId: call.id }));
    await sleep(400);
    const s = await c.callState(call);
    expect(s.call.state).toBe("verifying");
    expect(s.stateHistory.map((x) => x.state)).toEqual(["screening", "verifying"]);
    // the genuine answer still works afterwards
    expect((await post(req, body)).status).toBe(200);
    stage.ws.close();
    oma.ws.close();
  }, 30_000);

  test("Oma's screen cannot pick up a call that is not ringing, and the stage screen cannot pick up at all", async () => {
    const { hh, lukas, call, req } = await onHold();
    const stage = observe(hh.stageToken);
    const oma = observe(hh.omaToken);
    await Promise.all([stage.opened, oma.opened]);
    oma.ws.send(JSON.stringify({ type: "oma.answer", callId: call.id }));
    await sleep(200);
    expect((await c.callState(call)).call.state).toBe("verifying");
    expect((await post(req, await signed(req, lukas, "confirm"))).status).toBe(200);
    stage.ws.send(JSON.stringify({ type: "oma.answer", callId: call.id }));
    await sleep(200);
    expect((await c.callState(call)).call.state).toBe("ringing_oma");
    oma.ws.send(JSON.stringify({ type: "oma.answer", callId: call.id }));
    await sleep(200);
    expect((await c.callState(call)).call.state).toBe("connected");
    stage.ws.close();
    oma.ws.close();
  }, 30_000);

  test("a family socket that said hello but never proved its key cannot decide", async () => {
    const { lukas, call, req } = await onHold();
    const body = await signed(req, lukas, "confirm");
    const ws = new WebSocket(`${server.base.replace(/^http/, "ws")}/ws?role=family`);
    const got: ServerMsg[] = [];
    ws.addEventListener("message", (m: MessageEvent) => typeof m.data === "string" && got.push(JSON.parse(m.data) as ServerMsg));
    await new Promise<void>((r) => ws.addEventListener("open", () => r()));
    ws.send(JSON.stringify({ type: "family.hello", cert: lukas.cert }));
    await sleep(150);
    ws.send(JSON.stringify({ type: "verify.decision", requestId: req.id, decision: "confirm", signature: body.signature }));
    await sleep(300);
    expect((await c.callState(call)).call.state).toBe("verifying");
    expect(got.some((m) => m.type === "family.ready")).toBe(false);
    expect(got.some((m) => m.type === "view")).toBe(false);
    ws.close();
  }, 30_000);
});

describe("what each screen is told", () => {
  test("the challenge goes to the asked relative's phone and to nobody else", async () => {
    const { hh, lukas, maria, call, req } = await onHold({ both: true });
    const stage = observe(hh.stageToken);
    const oma = observe(hh.omaToken);
    const caller = { ws: new WebSocket(`${server.base.replace(/^http/, "ws")}/ws?call=${call.id}&callToken=${encodeURIComponent(call.token)}`), seen: [] as string[] };
    caller.ws.addEventListener("message", (m: MessageEvent) => typeof m.data === "string" && caller.seen.push(m.data));
    await Promise.all([stage.opened, oma.opened, new Promise<void>((r) => caller.ws.addEventListener("open", () => r()))]);
    await sleep(300);

    const challenge = lukas.socket!.view?.pending?.challenge ?? "";
    expect(challenge.startsWith("hilde-approval-v1|")).toBe(true);
    expect(lukas.socket!.view?.pending?.id).toBe(req.id);

    // the other relative's phone is not asked and does not get the challenge
    expect(maria!.socket!.view?.pending ?? null).toBeNull();
    const everythingElse = JSON.stringify([stage.seen, oma.seen, caller.seen, maria!.socket!.view]);
    expect(everythingElse).not.toContain("hilde-approval-v1");
    expect(everythingElse).not.toContain(challenge.split("|nonce=")[1]!.split("|")[0]!);

    // the caller is told nothing about the family, the rules or the warning signs
    const callerText = caller.seen.join("\n");
    for (const secret of ["Gruber", "Maria", "+43 660", "tripwire", "identity_claim", "signals", "timeline", req.id]) expect(callerText).not.toContain(secret);
    // "Lukas" may appear once: in the caller's own sentence
    expect(callerText.split("Lukas").length - 1).toBeLessThanOrEqual(2);
    // no session token of another role in any view
    for (const t of [hh.ownerToken, hh.omaToken, call.token]) expect(JSON.stringify(stage.seen)).not.toContain(t);

    stage.ws.close();
    oma.ws.close();
    caller.ws.close();
  }, 30_000);

  test("one practice household sees nothing of another", async () => {
    const a = await onHold();
    const b = await c.sandbox();
    const watcher = observe(b.stageToken);
    await watcher.opened;
    await sleep(300);
    const text = JSON.stringify(watcher.seen);
    expect(text).not.toContain(a.call.id);
    expect(text).not.toContain(a.req.id);
    expect(text).not.toContain(a.hh.line);
    // and its owner cannot read the other household's call
    const peek = await c.http("GET", `/api/owner/calls/${a.call.id}`, undefined, b.ownerToken);
    expect(peek.status).not.toBe(200);
    watcher.ws.close();
  }, 30_000);
});

describe("practice household settings", () => {
  test("the time limit is clamped whatever is asked for", async () => {
    for (const ttl of [0, -5, 1, 1e12, Number.NaN, "25000", null]) {
      const r = await c.http("POST", "/api/sandbox", { verificationTtlMs: ttl });
      expect(r.status).toBe(200);
      const hh = { kind: "sandbox", id: r.json.householdId ?? r.json.household?.id, line: r.json.line ?? r.json.household?.line, ownerToken: r.json.ownerToken, stageToken: r.json.stageToken, omaToken: r.json.omaToken } as Sandbox;
      const lukas = await c.enroll(hh, "lukas");
      const call = await c.call(hh, { lang: "de" });
      await c.say(call, "Hier ist Lukas.");
      const left = (lukas.socket!.view?.pending?.expiresAt ?? 0) - Date.now();
      await lukas.socket!.waitFor(() => !!lukas.socket!.view?.pending, 2000);
      const ms = (lukas.socket!.view?.pending?.expiresAt ?? 0) - (lukas.socket!.view?.serverTime ?? Date.now());
      expect(ms).toBeGreaterThan(0);
      expect(ms).toBeLessThanOrEqual(60_000);
      void left;
      await c.hangup(call);
    }
  }, 60_000);
});
