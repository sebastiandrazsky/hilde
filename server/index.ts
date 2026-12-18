/**
 * Hilde server: HTTP API, WebSocket hub, static front end. One Bun process, state in memory.
 * Contract: vault/spec/interfaces.md and shared/protocol.ts.
 */
import { timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import { join, normalize } from "node:path";
import type { ServerWebSocket } from "bun";
import type { ClientMsg, ErrorCode, HealthResponse, Lang, ServerMsg } from "../shared/protocol";
import type { BrainHost, BrainSession } from "./agent/brain";
import { GrokRealtimeBrain } from "./agent/grok-realtime";
import { GrokTextBrain } from "./agent/grok-text";
import { ScriptedBrain } from "./agent/scripted";
import { Approvals, HTTP_STATUS } from "./approvals";
import { CallController } from "./calls";
import { randomId, seal, unseal } from "./crypto";
import { type IncomingPhoneCall, SeenIds, maskNumber, parseIncoming, phoneLang, sipHangup, verifyWebhook } from "./phone";
import { type Call, type Household, STAGE_HOUSEHOLD_ID, Store } from "./state";

const PORT = Number(process.env.PORT ?? 3000);
const XAI_KEY = process.env.XAI_API_KEY || "";
const FORCE_BRAIN = process.env.HILDE_FORCE_BRAIN || "";
const ADMIN_CODE = process.env.HILDE_STAGE_ADMIN_CODE || "";
const COMMIT = process.env.RAILWAY_GIT_COMMIT_SHA || process.env.HILDE_COMMIT || "dev";
const PUBLIC_ORIGIN = process.env.HILDE_PUBLIC_ORIGIN || "";
const MAX_VOICE_SESSIONS = Number(process.env.HILDE_MAX_VOICE ?? 6);
const WEB_DIR = join(import.meta.dir, "..", "dist", "web");

let SECRET = process.env.HILDE_SERVER_SECRET || "";
if (!SECRET) {
  SECRET = randomId(48);
  console.warn("[hilde] HILDE_SERVER_SECRET is not set: using a random secret. Enrolled devices will have to enroll again after a restart.");
} else if (SECRET.length < 32) {
  // One key seals every token, the public practice tokens included, so a short one can be guessed offline. Warn, do not stop.
  console.warn("[hilde] HILDE_SERVER_SECRET is shorter than 32 characters. Use a long random value.");
}
if (ADMIN_CODE && ADMIN_CODE.length < 16) {
  console.warn("[hilde] HILDE_STAGE_ADMIN_CODE is shorter than 16 characters. It is the only gate to the stage household: use a long random value.");
}

/**
 * HILDE_STAGE_MIN_IAT (optional): stage certificates issued before this moment are refused after a
 * restart. Keys live in memory, so this is how a replaced stage phone is kept out across a redeploy
 * without a database: after the last enrollment you want to cut off, set it to the current time.
 * Accepts milliseconds since 1970 (Date.now()) or an ISO time such as 2026-12-18T14:30:00Z.
 * A value that cannot be read refuses every certificate from before the restart (phones enroll again).
 */
function readStageMinIat(): number | undefined {
  const raw = (process.env.HILDE_STAGE_MIN_IAT ?? "").trim();
  if (!raw) return undefined;
  const at = /^\d+$/.test(raw) ? Number(raw) : Date.parse(raw);
  if (Number.isFinite(at)) return at;
  console.warn("[hilde] HILDE_STAGE_MIN_IAT could not be read as a time: no stage certificate from before this start is accepted.");
  return Number.POSITIVE_INFINITY;
}

const store = new Store();
const approvals = new Approvals(store, SECRET, { stageMinIat: readStageMinIat() });
const controllers = new Map<string, CallController>();

/* ----------------------------------------------------------------------------------------------
 * Sockets
 * -------------------------------------------------------------------------------------------- */

interface SocketData {
  kind: "observer" | "caller" | "family";
  role: "owner" | "stage" | "oma" | "caller" | "family";
  householdId: string | null;
  callId?: string;
  memberId?: string;
  authed: boolean;
  nonce?: string;
  cert?: string;
  origin: string;
}
type WS = ServerWebSocket<SocketData>;

const socketsByHousehold = new Map<string, Set<WS>>();
const callerSockets = new Map<string, WS>();

function register(ws: WS) {
  const hh = ws.data.householdId;
  if (!hh) return;
  let set = socketsByHousehold.get(hh);
  if (!set) socketsByHousehold.set(hh, (set = new Set()));
  set.add(ws);
}

function onlineMembers(householdId: string): Set<string> {
  const out = new Set<string>();
  for (const ws of socketsByHousehold.get(householdId) ?? []) {
    if (ws.data.role === "family" && ws.data.authed && ws.data.memberId) out.add(ws.data.memberId);
  }
  return out;
}

function send(ws: WS, msg: ServerMsg) {
  try {
    ws.send(JSON.stringify(msg));
  } catch {
    /* socket already gone */
  }
}

function sendError(ws: WS, code: ErrorCode, message: string) {
  send(ws, { type: "error", code, message });
}

function pushView(ws: WS) {
  const d = ws.data;
  if (d.role === "caller") {
    const call = d.callId ? store.calls.get(d.callId) : undefined;
    if (call) send(ws, { type: "view", view: store.callerView(call) });
    return;
  }
  const h = d.householdId ? store.households.get(d.householdId) : undefined;
  if (!h) return;
  const online = onlineMembers(h.id);
  const env = { origin: PUBLIC_ORIGIN || d.origin, voiceReady: !!XAI_KEY };
  if (d.role === "stage") send(ws, { type: "view", view: store.stageView(h, online, env) });
  else if (d.role === "owner") send(ws, { type: "view", view: store.ownerView(h, online, env) });
  else if (d.role === "oma") send(ws, { type: "view", view: store.omaView(h, online) });
  else if (d.role === "family" && d.authed && d.memberId) {
    const me = store.member(h, d.memberId);
    if (me) send(ws, { type: "view", view: store.familyView(h, me, online) });
  }
}

// Views are pushed at most every 60 ms per household, so a burst of transcript updates becomes one snapshot.
const dirty = new Set<string>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;
store.onChange = (householdId) => {
  dirty.add(householdId);
  if (!flushTimer) flushTimer = setTimeout(flush, 60);
};
function flush() {
  flushTimer = null;
  const ids = [...dirty];
  dirty.clear();
  for (const id of ids) {
    for (const ws of socketsByHousehold.get(id) ?? []) pushView(ws);
    // caller sockets live under their own key: they get the caller view only
    for (const ws of socketsByHousehold.get(`caller:${id}`) ?? []) pushView(ws);
  }
}

/* ----------------------------------------------------------------------------------------------
 * Calls
 * -------------------------------------------------------------------------------------------- */

let voiceSessions = 0;
/** Practice households leave two voice lines free, so the stage household can always get one. */
const voiceCap = (h: Household) => (h.kind === "stage" ? MAX_VOICE_SESSIONS : Math.max(1, MAX_VOICE_SESSIONS - 2));

function makeBrain(h: Household, call: Call, host: BrainHost): BrainSession {
  if (call.brain === "grok-voice") {
    voiceSessions++;
    const names = h.members.map((m) => m.name.split(" ")[0]!);
    return new GrokRealtimeBrain(host, XAI_KEY, [...names, "Oma", "Kaution", "Polizei", "Euro"], call.phone?.sipCallId ?? null);
  }
  if (call.brain === "grok-text") return new GrokTextBrain(host, XAI_KEY);
  return new ScriptedBrain(host);
}

function controllerEnv(h: Household) {
  return {
    store,
    isMemberOnline: (householdId: string, memberId: string) => onlineMembers(householdId).has(memberId),
    sendAudioToCaller: (callId: string, pcm: Uint8Array) => {
      const ws = callerSockets.get(callId);
      if (ws) {
        try {
          ws.sendBinary(pcm);
        } catch {
          /* socket already gone */
        }
      }
    },
    sendToCaller: (callId: string, msg: ServerMsg) => {
      const ws = callerSockets.get(callId);
      if (ws) send(ws, msg);
    },
    releaseCaller: (callId: string) => {
      // a telephone caller has no socket: the call is ended at the provider, after the last sentence
      const sip = store.calls.get(callId)?.phone?.sipCallId;
      if (sip) {
        setTimeout(() => void sipHangup(XAI_KEY, sip).then((ok) => console.log(`[phone] hang-up at the provider: ${ok ? "accepted" : "NOT accepted"}`)), 1500);
        return;
      }
      const ws = callerSockets.get(callId);
      // leave the socket open briefly so the final view and the last audio arrive
      if (ws) setTimeout(() => ws.close(1000, "call ended"), 1500);
    },
    makeBrain: (call: Call, host: BrainHost) => makeBrain(h, call, host),
    xaiKey: XAI_KEY || undefined,
    onEnded: (call: Call) => {
      if (call.brain === "grok-voice") voiceSessions = Math.max(0, voiceSessions - 1);
      // the controller is kept for five minutes so late messages get a clean answer, then dropped
      setTimeout(() => controllers.delete(call.id), 5 * 60 * 1000);
    },
  };
}

/* ----------------------------------------------------------------------------------------------
 * The phone line. Calls from the telephone network reach xAI's SIP entry; xAI tells this server with a
 * signed webhook, and the server joins the call. They go to the stage household, one at a time.
 * -------------------------------------------------------------------------------------------- */

const PHONE_SECRET = process.env.XAI_SIP_WEBHOOK_SECRET || "";
const phoneWebhooksSeen = new SeenIds();

async function answerPhoneCall(inc: IncomingPhoneCall) {
  const refuse = (why: string) => {
    console.warn(`[phone] call not taken: ${why}`);
    void sipHangup(XAI_KEY, inc.sipCallId);
  };
  const h = store.households.get(STAGE_HOUSEHOLD_ID);
  if (!h) return refuse("no household");
  if (h.activeCallId) return refuse("the line is busy");
  if (voiceSessions >= voiceCap(h)) return refuse("all voice lines are in use");
  // the caller's number is kept and shown with its middle digits removed
  const call = store.startCall(h, {
    callerId: inc.from ? maskNumber(inc.from) : null,
    mode: "voice",
    brain: "grok-voice",
    lang: phoneLang(inc.from),
    phone: { sipCallId: inc.sipCallId },
  });
  const controller = new CallController(controllerEnv(h), h, call);
  controllers.set(call.id, controller);
  console.log(`[phone] call ${call.shortId} joined (language ${call.lang})`);
  try {
    await controller.start();
  } catch (e) {
    console.error(`[phone] call ${call.shortId} could not be joined: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/* ----------------------------------------------------------------------------------------------
 * HTTP helpers
 * -------------------------------------------------------------------------------------------- */

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const err = (code: ErrorCode, message: string, status = HTTP_STATUS[code]) => json({ error: code, message }, status);

/** Bodies above MAX_BODY_BYTES never get here: Bun.serve answers 413 before reading them (maxRequestBodySize below). */
const MAX_BODY_BYTES = 256 * 1024;
async function readBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const text = await req.text();
    if (text.length > 64_000) return {};
    const v = text ? JSON.parse(text) : {};
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** wrong admin codes in the current minute, from all addresses together */
let loginFailures = { n: 0, reset: 0 };

interface SessionPayload extends Record<string, unknown> {
  t: "session";
  hh: string;
  role: "owner" | "stage" | "oma";
  exp: number;
}
function sessionToken(hh: string, role: SessionPayload["role"], ttlMs = 12 * 60 * 60 * 1000): string {
  return seal(SECRET, { t: "session", hh, role, exp: Date.now() + ttlMs } satisfies SessionPayload);
}
function readSession(token: unknown): SessionPayload | null {
  const p = unseal<SessionPayload>(SECRET, token);
  if (!p || p.t !== "session" || !store.households.has(p.hh)) return null;
  return p;
}
function ownerOf(req: Request): Household | null {
  const auth = req.headers.get("authorization") ?? "";
  const p = readSession(auth.startsWith("Bearer ") ? auth.slice(7) : "");
  return p && p.role === "owner" ? (store.households.get(p.hh) ?? null) : null;
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

// Small fixed-window rate limiter, per client address and bucket.
const hits = new Map<string, { n: number; reset: number }>();
function limited(ip: string, bucket: string, max: number, windowMs = 60_000): boolean {
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const rec = hits.get(key);
  if (!rec || rec.reset < now) {
    hits.set(key, { n: 1, reset: now + windowMs });
    if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    return false;
  }
  return ++rec.n > max;
}
const LIMIT_SCALE = Number(process.env.HILDE_RATE_SCALE ?? 1);

/**
 * The address the limits are keyed on. A header is believed only when the platform's proxy is in
 * front (Railway sets these variables and its edge sets X-Real-IP); on a direct connection the
 * client could write any address into it. X-Forwarded-For is never used: its first entry is the client's.
 */
const BEHIND_RAILWAY = !!(process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_GIT_COMMIT_SHA);
function clientAddress(req: Request, direct: string | undefined): string {
  return (BEHIND_RAILWAY ? req.headers.get("x-real-ip")?.trim() : "") || direct || "unknown";
}

function originOf(req: Request, url: URL): string {
  if (PUBLIC_ORIGIN) return PUBLIC_ORIGIN;
  const proto = req.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? url.host;
  return `${proto}://${host}`;
}

/* ----------------------------------------------------------------------------------------------
 * API
 * -------------------------------------------------------------------------------------------- */

async function api(req: Request, url: URL, ip: string): Promise<Response> {
  const path = url.pathname;
  const method = req.method;
  const origin = originOf(req, url);

  if (path === "/api/health" && method === "GET") {
    const body: HealthResponse = { ok: true, version: "0.1.0", commit: COMMIT, voiceReady: !!XAI_KEY, textReady: !!XAI_KEY, phoneLine: !!XAI_KEY && !!PHONE_SECRET, now: Date.now() };
    return json(body);
  }

  // xAI calls this when the telephone number is dialled. Nothing here is trusted before the signature matches.
  if (path === "/api/phone/incoming" && method === "POST") {
    if (limited(ip, "phone", 120 * LIMIT_SCALE)) return err("rate_limited", "Too many requests.");
    const raw = await req.text();
    if (!PHONE_SECRET || !XAI_KEY) return err("voice_unavailable", "The phone line is not configured.", 503);
    const id = req.headers.get("webhook-id");
    const check = verifyWebhook(PHONE_SECRET, { id, timestamp: req.headers.get("webhook-timestamp"), signature: req.headers.get("webhook-signature") }, raw, Date.now());
    if (!check.ok) {
      console.warn(`[phone] webhook refused: ${check.reason}`);
      return err("unauthorized", "The signature check failed.");
    }
    // a webhook that is delivered twice, or replayed by someone who recorded it, starts nothing
    if (!phoneWebhooksSeen.first(id!, Date.now())) return json({ ok: true, duplicate: true });
    const inc = parseIncoming(check.event);
    if (!inc) return json({ ok: true, ignored: true });
    // answer the webhook first, then join the call
    void answerPhoneCall(inc);
    return json({ ok: true });
  }

  if (path === "/api/sandbox" && method === "POST") {
    if (limited(ip, "sandbox", 90 * LIMIT_SCALE)) return err("rate_limited", "Too many practice households from this address. Try again in a minute.");
    const body = await readBody(req);
    try {
      const h = store.createSandbox({ verificationTtlMs: typeof body.verificationTtlMs === "number" ? body.verificationTtlMs : undefined });
      return json({
        household: store.householdPublic(h, new Set()),
        ownerToken: sessionToken(h.id, "owner", 6 * 60 * 60 * 1000),
        stageToken: sessionToken(h.id, "stage", 6 * 60 * 60 * 1000),
        omaToken: sessionToken(h.id, "oma", 6 * 60 * 60 * 1000),
      });
    } catch {
      return err("rate_limited", "The server is full of practice households right now. Try again shortly.");
    }
  }

  if (path === "/api/owner/login" && method === "POST") {
    if (limited(ip, "login", 8 * LIMIT_SCALE)) return err("rate_limited", "Too many attempts. Wait a minute.");
    // Wrong codes are also counted for the whole server, whatever address they come from: at most 60
    // guesses a minute in total. While that is used up nobody can sign in, the right code included
    // (answering it would tell a guesser when a guess is right).
    if (loginFailures.reset > Date.now() && loginFailures.n >= 60 * LIMIT_SCALE) return err("rate_limited", "Too many wrong admin codes. Wait a minute.");
    const body = await readBody(req);
    if (!ADMIN_CODE || typeof body.adminCode !== "string" || !safeEqual(body.adminCode, ADMIN_CODE)) {
      if (loginFailures.reset <= Date.now()) loginFailures = { n: 0, reset: Date.now() + 60_000 };
      loginFailures.n++;
      return err("unauthorized", "Wrong admin code.");
    }
    const h = store.households.get(STAGE_HOUSEHOLD_ID)!;
    return json({ ownerToken: sessionToken(h.id, "owner"), household: store.householdPublic(h, onlineMembers(h.id)) });
  }

  if (path.startsWith("/api/owner/")) {
    const h = ownerOf(req);
    if (!h) return err("unauthorized", "An owner token is required.");

    if (path === "/api/owner/invite" && method === "POST") {
      const body = await readBody(req);
      const r = approvals.createInvite(h, body.memberId);
      if (!r.ok) return err(r.error, r.message);
      return json({ invite: r.value.invite, expiresAt: r.value.expiresAt, url: `${origin}/family#invite=${r.value.invite}` });
    }
    if (path === "/api/owner/token" && method === "POST") {
      const body = await readBody(req);
      if (body.role !== "stage" && body.role !== "oma") return err("bad_request", 'role must be "stage" or "oma".');
      const token = sessionToken(h.id, body.role);
      return json({ token, url: `${origin}/${body.role}#t=${token}` });
    }
    if (path === "/api/owner/household" && method === "GET") {
      return json({ household: store.householdPublic(h, onlineMembers(h.id)), activeCallId: h.activeCallId });
    }
    const m = /^\/api\/owner\/calls\/([A-Za-z0-9_-]{1,64})$/.exec(path);
    if (m && method === "GET") {
      const call = store.calls.get(m[1]!);
      if (!call || call.householdId !== h.id) return err("not_found", "No such call in this household.");
      return json({ call: store.callView(h, call), stateHistory: call.stateHistory });
    }
    return err("not_found", "No such owner endpoint.");
  }

  if (path === "/api/enroll" && method === "POST") {
    if (limited(ip, "enroll", 120 * LIMIT_SCALE)) return err("rate_limited", "Too many attempts. Wait a minute.");
    const body = await readBody(req);
    const r = await approvals.enroll(body);
    if (!r.ok) return err(r.error, r.message);
    const { household: h, member, cert } = r.value;
    return json({ cert, member: store.memberPublic(member, false), household: store.householdPublic(h, onlineMembers(h.id)) });
  }

  // public: what a caller page needs before dialling
  const lineMatch = /^\/api\/line\/([A-Za-z0-9]{1,12})$/.exec(path);
  if (lineMatch && method === "GET") {
    const h = store.householdByLine(lineMatch[1]);
    if (!h) return err("not_found", "This line does not exist.");
    // No name and no "busy": an anonymous caller learns nothing about the household before Hilde speaks.
    return json({ line: h.line, voiceReady: !!XAI_KEY && voiceSessions < voiceCap(h) });
  }

  if (path === "/api/calls" && method === "POST") {
    const body = await readBody(req);
    const h = store.householdByLine(body.line);
    if (!h) return err("not_found", "This line does not exist.");
    // One budget per line and address: dialling lines that do not exist, or other lines, does not
    // use up the budget of this line for everybody behind the same address.
    if (limited(ip, `calls:${h.id}`, 240 * LIMIT_SCALE)) return err("rate_limited", "Too many calls from this address. Wait a minute.");
    if (h.activeCallId) return err("bad_request", "The line is busy: Hilde is already on a call.", 409);
    const mode = body.mode === "voice" ? "voice" : "text";
    const lang: Lang = body.lang === "en" ? "en" : "de";
    let brain: Call["brain"];
    if (mode === "voice") {
      if (!XAI_KEY) return err("voice_unavailable", "The voice engine is not configured. Use a text call.");
      if (voiceSessions >= voiceCap(h)) return err("voice_unavailable", "All voice lines are in use. Try again in a moment, or use a text call.");
      brain = "grok-voice";
    } else if (!XAI_KEY || FORCE_BRAIN === "scripted" || (body.brain === "scripted" && h.kind === "sandbox")) {
      brain = "scripted";
    } else {
      brain = "grok-text";
    }
    const callerId = typeof body.callerId === "string" && body.callerId.trim() ? body.callerId.trim().slice(0, 32) : null;
    const call = store.startCall(h, { callerId, mode, brain, lang });
    const controller = new CallController(controllerEnv(h), h, call);
    controllers.set(call.id, controller);
    try {
      await controller.start();
    } catch {
      return err("voice_unavailable", "The voice engine could not be reached. Use a text call.");
    }
    return json({ callId: call.id, callToken: call.token, shortId: call.shortId });
  }

  const callMatch = /^\/api\/calls\/([A-Za-z0-9_-]{1,64})\/(text|hangup)$/.exec(path);
  if (callMatch && method === "POST") {
    const body = await readBody(req);
    const call = store.calls.get(callMatch[1]!);
    if (!call || typeof body.callToken !== "string" || !safeEqual(body.callToken, call.token)) return err("unauthorized", "Unknown call or wrong call token.");
    const controller = controllers.get(call.id);
    if (callMatch[2] === "hangup") {
      controller?.callerHangup();
      return json({ ok: true });
    }
    if (typeof body.text !== "string" || !body.text.trim()) return err("bad_request", "text is required.");
    if (!controller) return json({ reply: "", phase: "ended" });
    return json(await controller.callerSays(body.text));
  }

  const decisionMatch = /^\/api\/verify\/([^/]{1,200})\/decision$/.exec(path);
  if (decisionMatch && method === "POST") {
    if (limited(ip, "decide", 600 * LIMIT_SCALE)) return err("rate_limited", "Too many attempts. Wait a minute.");
    const body = await readBody(req);
    let requestId = decisionMatch[1]!;
    try {
      requestId = decodeURIComponent(requestId);
    } catch {
      /* keep the raw value: it will simply not be found */
    }
    return decisionResponse(await decide(requestId, body));
  }

  return err("not_found", "No such endpoint.");
}

/** Shared by the HTTP endpoint and the socket message. */
async function decide(requestId: unknown, body: { cert?: unknown; decision?: unknown; signature?: unknown }) {
  const r = await approvals.decide(requestId, body);
  if (!r.ok) return r;
  const controller = controllers.get(r.value.callId);
  if (!controller) return { ok: false as const, error: "not_pending" as ErrorCode, message: "This call is no longer open." };
  // not awaited: the verdict sentence takes seconds to speak, the decision is already final
  void controller.onApproval(r.value).catch((e) => console.error("[hilde] onApproval failed:", e));
  return { ok: true as const, value: { status: r.value.decision === "confirm" ? ("confirmed" as const) : ("denied" as const) } };
}

function decisionResponse(r: Awaited<ReturnType<typeof decide>>): Response {
  return r.ok ? json({ ok: true, status: r.value.status }) : err(r.error, r.message);
}

/* ----------------------------------------------------------------------------------------------
 * Static files
 * -------------------------------------------------------------------------------------------- */

const hasWeb = existsSync(join(WEB_DIR, "index.html"));

async function serveStatic(url: URL): Promise<Response> {
  if (!hasWeb) return new Response("Hilde server is running. The web client has not been built (run: bun run build).", { status: 200 });
  try {
    const rel = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, "");
    const file = Bun.file(join(WEB_DIR, rel));
    if (rel !== "/" && !rel.endsWith("/") && (await file.exists())) {
      const immutable = rel.startsWith("/assets/");
      return new Response(file, { headers: { "cache-control": immutable ? "public, max-age=31536000, immutable" : "no-cache" } });
    }
  } catch {
    // a path that cannot be decoded (bad percent escape, a zero byte) is no file: fall through to the page
  }
  return new Response(Bun.file(join(WEB_DIR, "index.html")), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
}

/* ----------------------------------------------------------------------------------------------
 * Server
 * -------------------------------------------------------------------------------------------- */

const server = Bun.serve<SocketData, never>({
  port: PORT,
  hostname: "0.0.0.0",
  idleTimeout: 120,
  // larger bodies are answered 413 before they are read into memory (the largest honest body is a few kilobytes)
  maxRequestBodySize: MAX_BODY_BYTES,
  // never answer an error with a page that shows source code, whatever NODE_ENV says
  development: false,

  async fetch(req, srv) {
    const url = new URL(req.url);
    const ip = clientAddress(req, srv.requestIP(req)?.address);

    if (url.pathname === "/health") return new Response("ok");

    if (url.pathname === "/ws") {
      const origin = originOf(req, url);
      let data: SocketData | null = null;
      const token = url.searchParams.get("token");
      const callId = url.searchParams.get("call");
      if (token) {
        const p = readSession(token);
        if (p) data = { kind: "observer", role: p.role, householdId: p.hh, authed: true, origin };
      } else if (callId) {
        const call = store.calls.get(callId);
        const ct = url.searchParams.get("callToken") ?? "";
        if (call && safeEqual(ct, call.token)) data = { kind: "caller", role: "caller", householdId: null, callId: call.id, authed: true, origin };
      } else if (url.searchParams.get("role") === "family") {
        data = { kind: "family", role: "family", householdId: null, authed: false, origin };
      }
      if (!data) return err("unauthorized", "A valid token is required to open a socket.");
      if (srv.upgrade(req, { data })) return undefined as unknown as Response;
      return err("bad_request", "WebSocket upgrade failed.");
    }

    if (url.pathname.startsWith("/api/")) {
      try {
        return await api(req, url, ip);
      } catch (e) {
        console.error("[hilde] api error:", e);
        return err("internal", "Something went wrong on the server.");
      }
    }
    return serveStatic(url);
  },

  websocket: {
    idleTimeout: 120,
    maxPayloadLength: 512 * 1024,
    sendPings: true,

    open(ws) {
      const d = ws.data;
      if (d.kind === "observer") {
        register(ws);
        pushView(ws);
      } else if (d.kind === "caller" && d.callId) {
        // one socket per call: a newer one replaces the older
        const old = callerSockets.get(d.callId);
        if (old && old !== ws) old.close(1000, "replaced");
        callerSockets.set(d.callId, ws);
        const call = store.calls.get(d.callId);
        if (call) {
          // caller sockets are grouped under a private key so household broadcasts never reach them
          const key = `caller:${call.householdId}`;
          let set = socketsByHousehold.get(key);
          if (!set) socketsByHousehold.set(key, (set = new Set()));
          set.add(ws);
        }
        pushView(ws);
        controllers.get(d.callId)?.callerAttached();
      }
    },

    async message(ws, raw) {
      const d = ws.data;

      // ---- binary: audio ----
      if (typeof raw !== "string") {
        const bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
        if (d.kind === "caller" && d.callId) {
          const call = store.calls.get(d.callId);
          if (!call) return;
          if (call.state === "connected") {
            // bridge: caller -> the protected person's phone
            for (const o of socketsByHousehold.get(call.householdId) ?? []) if (o.data.role === "oma") o.sendBinary(bytes);
          } else if (call.state === "screening" || call.state === "verifying") {
            controllers.get(call.id)?.callerAudio(bytes);
          }
        } else if (d.role === "oma" && d.householdId) {
          const h = store.households.get(d.householdId);
          const call = h?.activeCallId ? store.calls.get(h.activeCallId) : undefined;
          // bridge: protected person -> caller, only on a connected (approved) call
          if (call && call.state === "connected") callerSockets.get(call.id)?.sendBinary(bytes);
        }
        return;
      }

      // ---- text: JSON control ----
      if (raw.length > 16_000) return;
      let msg: ClientMsg;
      try {
        msg = JSON.parse(raw);
      } catch {
        return;
      }
      if (!msg || typeof msg !== "object" || typeof (msg as { type?: unknown }).type !== "string") return;
      if (msg.type === "ping") return send(ws, { type: "pong" });

      // A caller can talk and hang up. Everything else from a caller socket is ignored and noted.
      if (d.kind === "caller") {
        const controller = d.callId ? controllers.get(d.callId) : undefined;
        if (!controller) return;
        if (msg.type === "caller.text") {
          if (typeof msg.text === "string" && msg.text.trim()) {
            await controller.callerSays(msg.text);
            pushView(ws);
          }
        } else if (msg.type === "caller.hangup") {
          controller.callerHangup();
          pushView(ws);
        } else {
          controller.callerViolation(msg.type);
        }
        return;
      }

      if (d.kind === "family") {
        if (msg.type === "family.hello") {
          const dev = approvals.resolveDevice(msg.cert);
          if (!dev) return sendError(ws, "unknown_device", "This phone is not enrolled.");
          d.cert = String(msg.cert);
          d.nonce = randomId(24);
          return send(ws, { type: "family.challenge", nonce: d.nonce });
        }
        if (msg.type === "family.auth") {
          if (!d.cert || !d.nonce) return sendError(ws, "unauthorized", "Say hello first.");
          const nonce = d.nonce;
          d.nonce = undefined; // a nonce works once
          const who = await approvals.checkDeviceAuth(d.cert, nonce, msg.signature);
          if (!who) return sendError(ws, "bad_signature", "This phone could not prove its key.");
          d.authed = true;
          d.householdId = who.household.id;
          d.memberId = who.member.id;
          register(ws);
          send(ws, { type: "family.ready", memberId: who.member.id });
          // a request that was waiting for this member has now reached a phone
          const active = who.household.activeCallId ? controllers.get(who.household.activeCallId) : undefined;
          const pending = active?.pendingRequestFor(who.member.id);
          if (active && pending) active.markDelivered(pending);
          store.changed(who.household.id);
          return;
        }
        if (msg.type === "verify.decision") {
          if (!d.authed || !d.cert) return sendError(ws, "unauthorized", "This socket has not proven a device key.");
          const r = await decide(msg.requestId, { cert: d.cert, decision: msg.decision, signature: msg.signature });
          if (!r.ok) sendError(ws, r.error, r.message);
          return;
        }
        return;
      }

      // observers
      const h = d.householdId ? store.households.get(d.householdId) : undefined;
      if (!h) return;
      const active = h.activeCallId ? controllers.get(h.activeCallId) : undefined;
      if (d.role === "oma") {
        if (msg.type === "oma.answer" && active && active.call.id === msg.callId) active.omaAnswer();
        else if (msg.type === "oma.hangup" && active && active.call.id === msg.callId) active.omaHangup();
        return;
      }
      if (d.role === "owner" && msg.type === "owner.reset") {
        active?.endByPolicy("The household owner reset the line");
        h.alerts = [];
        h.messages = [];
        h.lastNotice = undefined;
        for (const id of h.callIds.splice(0)) {
          if (id === h.activeCallId) {
            h.callIds.push(id);
            continue;
          }
          store.calls.delete(id);
        }
        store.changed(h.id);
      }
      // stage sockets are read-only
    },

    close(ws) {
      const d = ws.data;
      for (const [key, set] of socketsByHousehold) {
        set.delete(ws);
        if (set.size === 0) socketsByHousehold.delete(key);
      }
      if (d.kind === "caller" && d.callId && callerSockets.get(d.callId) === ws) {
        callerSockets.delete(d.callId);
        controllers.get(d.callId)?.callerDetached();
        const call = store.calls.get(d.callId);
        // A caller whose socket closed and did not come back has hung up. Voice: after 8 s. Text: after
        // 20 s without a typed turn either, so a page reload or a short loss of signal does not end the call.
        if (call && call.state !== "ended") {
          const id = d.callId;
          const voice = call.mode === "voice";
          const grace = voice ? 8000 : 20_000;
          setTimeout(() => {
            const c = controllers.get(id);
            if (c && !callerSockets.has(id) && (voice || c.callerGoneFor(grace))) c.callerHangup();
          }, grace);
        }
      }
      if (d.role === "family" && d.householdId) store.changed(d.householdId);
    },
  },
});

console.log(`[hilde] listening on :${server.port}  voice=${XAI_KEY ? "ready" : "no key"}  web=${hasWeb ? "built" : "not built"}  commit=${COMMIT}`);

export { server, store };
