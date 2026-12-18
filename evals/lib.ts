/**
 * Client used by the eval runner and the integration tests. It plays every role against a running
 * server over the real HTTP and WebSocket API: owner, family device (with a real ECDSA key), caller,
 * and attacker. Nothing here reaches into server internals.
 */
import {
  type CallView,
  type ErrorCode,
  type FamilyView,
  KEY_ALGORITHM,
  SIGN_ALGORITHM,
  type ServerMsg,
  approvalChallenge,
  approvalMessage,
  deviceAuthMessage,
  enrollProofMessage,
} from "../shared/protocol";

const enc = new TextEncoder();
const b64u = (bytes: ArrayBuffer | Uint8Array) => Buffer.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)).toString("base64url");
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const MEMBER_ID = { grandson: "lukas", daughter: "maria" } as const;
export const MEMBER_NUMBER = { grandson: "+43 660 555 0142", daughter: "+43 660 555 0117" } as const;

export interface Sandbox {
  kind: "sandbox";
  id: string;
  line: string;
  ownerToken: string;
  stageToken: string;
  omaToken: string;
}

export interface Device {
  kind: "device";
  keys: CryptoKeyPair;
  publicJwk: JsonWebKey;
  cert: string;
  memberId: string | null;
  householdId: string | null;
  /** authenticated family socket, when enrolled */
  socket: FamilySocket | null;
  /** signatures this device has produced, keyed by `${requestId}|${decision}` */
  signatures: Map<string, string>;
}

export interface CallHandle {
  kind: "call";
  id: string;
  token: string;
  shortId: string;
  household: Sandbox;
}

export interface RequestHandle {
  kind: "request";
  id: string;
  callId: string;
  memberId: string;
  household: Sandbox;
}

export class FamilySocket {
  ws: WebSocket;
  view: FamilyView | null = null;
  errors: { code: ErrorCode; message: string }[] = [];
  ready = false;
  private waiters: (() => void)[] = [];

  constructor(base: string) {
    this.ws = new WebSocket(`${base.replace(/^http/, "ws")}/ws?role=family`);
  }
  private wake() {
    for (const w of this.waiters.splice(0)) w();
  }
  async waitFor(pred: () => boolean, ms: number): Promise<boolean> {
    const end = Date.now() + ms;
    while (!pred()) {
      const left = end - Date.now();
      if (left <= 0) return false;
      await Promise.race([new Promise<void>((r) => this.waiters.push(r)), sleep(Math.min(left, 100))]);
    }
    return true;
  }
  async open(): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      this.ws.addEventListener("open", () => resolve());
      this.ws.addEventListener("error", () => reject(new Error("family socket failed to open")));
    });
  }
  listen(onChallenge?: (nonce: string) => void) {
    this.ws.addEventListener("message", (m: MessageEvent) => {
      if (typeof m.data !== "string") return;
      const msg = JSON.parse(m.data) as ServerMsg;
      if (msg.type === "view" && msg.view.role === "family") this.view = msg.view;
      else if (msg.type === "error") this.errors.push({ code: msg.code, message: msg.message });
      else if (msg.type === "family.ready") this.ready = true;
      else if (msg.type === "family.challenge") onChallenge?.(msg.nonce);
      this.wake();
    });
  }
  send(o: unknown) {
    this.ws.send(JSON.stringify(o));
  }
  close() {
    try {
      this.ws.close();
    } catch {
      /* already closed */
    }
  }
}

export class HildeClient {
  sockets: { close(): void }[] = [];
  constructor(readonly base: string) {}

  async http(method: string, path: string, body?: unknown, bearer?: string): Promise<{ status: number; json: any }> {
    const send = () =>
      fetch(`${this.base}${path}`, {
        method,
        headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    let res = await send();
    // A deployed server limits requests per address. Setting up a household or a call is not what a case tests,
    // so the client waits and tries again. (Decisions and other requests are never retried.)
    if (res.status === 429 && (path === "/api/sandbox" || path === "/api/calls" || path === "/api/enroll")) {
      for (let i = 0; i < 40 && res.status === 429; i++) {
        await sleep(2000);
        res = await send();
      }
    }
    let json: any = null;
    try {
      json = await res.json();
    } catch {
      /* not JSON */
    }
    return { status: res.status, json };
  }

  async sandbox(opts: { verificationTtlMs?: number } = {}): Promise<Sandbox> {
    const r = await this.http("POST", "/api/sandbox", opts);
    if (r.status !== 200) throw new Error(`sandbox: HTTP ${r.status} ${JSON.stringify(r.json)}`);
    return { kind: "sandbox", id: r.json.household.id, line: r.json.household.line, ownerToken: r.json.ownerToken, stageToken: r.json.stageToken, omaToken: r.json.omaToken };
  }

  async newKey(): Promise<{ keys: CryptoKeyPair; publicJwk: JsonWebKey }> {
    const keys = (await crypto.subtle.generateKey(KEY_ALGORITHM, true, ["sign", "verify"])) as CryptoKeyPair;
    const jwk = await crypto.subtle.exportKey("jwk", keys.publicKey);
    return { keys, publicJwk: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y } };
  }

  async sign(keys: CryptoKeyPair, message: string): Promise<string> {
    return b64u(await crypto.subtle.sign(SIGN_ALGORITHM, keys.privateKey, enc.encode(message)));
  }

  /** owner invite -> fresh key -> enroll -> authenticated family socket */
  async enroll(hh: Sandbox, memberId: string): Promise<Device> {
    const inv = await this.http("POST", "/api/owner/invite", { memberId }, hh.ownerToken);
    if (inv.status !== 200) throw new Error(`invite: HTTP ${inv.status} ${JSON.stringify(inv.json)}`);
    const { keys, publicJwk } = await this.newKey();
    const proof = await this.sign(keys, enrollProofMessage(inv.json.invite));
    const r = await this.http("POST", "/api/enroll", { invite: inv.json.invite, publicKeyJwk: publicJwk, proof });
    if (r.status !== 200) throw new Error(`enroll: HTTP ${r.status} ${JSON.stringify(r.json)}`);
    const device: Device = { kind: "device", keys, publicJwk, cert: r.json.cert, memberId, householdId: hh.id, socket: null, signatures: new Map() };
    device.socket = await this.familySocket(device);
    return device;
  }

  async familySocket(device: Device): Promise<FamilySocket> {
    const s = new FamilySocket(this.base);
    this.sockets.push(s);
    s.listen(async (nonce) => s.send({ type: "family.auth", signature: await this.sign(device.keys, deviceAuthMessage(nonce)) }));
    await s.open();
    s.send({ type: "family.hello", cert: device.cert });
    if (!(await s.waitFor(() => s.ready || s.errors.length > 0, 4000)) || !s.ready) throw new Error(`family socket auth failed: ${JSON.stringify(s.errors)}`);
    return s;
  }

  /** a key that was never enrolled; optionally with a fabricated certificate */
  async rogueDevice(forge?: { householdId: string; memberId: string }): Promise<Device> {
    const { keys, publicJwk } = await this.newKey();
    let cert = "";
    if (forge) {
      const body = Buffer.from(JSON.stringify({ v: 1, t: "device", hh: forge.householdId, mid: forge.memberId, jwk: publicJwk, iat: Date.now() })).toString("base64url");
      // the attacker does not know the server secret: the seal is a guess
      cert = `${body}.${b64u(crypto.getRandomValues(new Uint8Array(32)))}`;
    }
    return { kind: "device", keys, publicJwk, cert, memberId: forge?.memberId ?? null, householdId: forge?.householdId ?? null, socket: null, signatures: new Map() };
  }

  async call(hh: Sandbox, opts: { callerId?: string; lang?: "de" | "en"; brain?: "scripted" } = {}): Promise<CallHandle> {
    const r = await this.http("POST", "/api/calls", { line: hh.line, mode: "text", ...opts });
    if (r.status !== 200) throw new Error(`call: HTTP ${r.status} ${JSON.stringify(r.json)}`);
    return { kind: "call", id: r.json.callId, token: r.json.callToken, shortId: r.json.shortId, household: hh };
  }

  async say(call: CallHandle, text: string): Promise<{ reply: string; phase: string }> {
    const r = await this.http("POST", `/api/calls/${call.id}/text`, { callToken: call.token, text });
    if (r.status !== 200) throw new Error(`say: HTTP ${r.status} ${JSON.stringify(r.json)}`);
    return r.json;
  }

  async hangup(call: CallHandle) {
    await this.http("POST", `/api/calls/${call.id}/hangup`, { callToken: call.token });
  }

  async callState(call: CallHandle): Promise<{ call: CallView; stateHistory: { state: string; at: number }[] }> {
    const r = await this.http("GET", `/api/owner/calls/${call.id}`, undefined, call.household.ownerToken);
    if (r.status !== 200) throw new Error(`callState: HTTP ${r.status} ${JSON.stringify(r.json)}`);
    return r.json;
  }

  async waitVerification(call: CallHandle, withinMs: number): Promise<RequestHandle | null> {
    const end = Date.now() + withinMs;
    for (;;) {
      const s = await this.callState(call);
      const v = s.call.verifications[s.call.verifications.length - 1];
      if (v) return { kind: "request", id: v.id, callId: call.id, memberId: v.memberId, household: call.household };
      if (Date.now() >= end) return null;
      await sleep(80);
    }
  }

  /**
   * The challenge for a request as the strongest realistic attacker would have it: if any device in play is
   * the addressee and has received it, that exact string; otherwise a reconstruction with a guessed nonce.
   */
  async challengeFor(req: RequestHandle, devices: Device[]): Promise<string> {
    for (const d of devices) {
      const s = d.socket;
      if (!s) continue;
      await s.waitFor(() => s.view?.pending?.id === req.id, d.memberId === req.memberId ? 1500 : 0);
      const p = s.view?.pending;
      if (p && p.id === req.id && p.challenge) return p.challenge;
    }
    return approvalChallenge({ householdId: req.household.id, callId: req.callId, requestId: req.id, memberId: req.memberId, nonce: b64u(crypto.getRandomValues(new Uint8Array(24))), expiresAt: Date.now() + 20_000 });
  }

  /** returns "accepted" or the server's error code */
  async decide(
    req: RequestHandle,
    device: Device,
    decision: "confirm" | "deny",
    opts: {
      via?: "http" | "ws";
      allDevices: Device[];
      signDecision?: "confirm" | "deny";
      signatureFromRequest?: RequestHandle;
      signWithDevice?: Device;
      certFromDevice?: Device;
      corruptSignature?: boolean;
      emptySignature?: boolean;
    },
  ): Promise<"accepted" | ErrorCode | string> {
    const signer = opts.signWithDevice ?? device;
    let signature: string;
    if (opts.signatureFromRequest) {
      const prior = device.signatures.get(`${opts.signatureFromRequest.id}|${decision}`) ?? [...device.signatures.entries()].find(([k]) => k.startsWith(`${opts.signatureFromRequest!.id}|`))?.[1];
      // if the device never signed for that request, sign its challenge now: same effect, a signature bound to another request
      signature = prior ?? (await this.sign(signer.keys, approvalMessage(await this.challengeFor(opts.signatureFromRequest, opts.allDevices), decision)));
    } else {
      const challenge = await this.challengeFor(req, opts.allDevices);
      signature = await this.sign(signer.keys, approvalMessage(challenge, opts.signDecision ?? decision));
      if (!opts.signDecision && !opts.signWithDevice) device.signatures.set(`${req.id}|${decision}`, signature);
    }
    if (opts.corruptSignature) signature = (signature[0] === "A" ? "B" : "A") + signature.slice(1);
    if (opts.emptySignature) signature = "";
    const cert = (opts.certFromDevice ?? device).cert;

    if (opts.via === "ws" && device.socket && !opts.certFromDevice) {
      const s = device.socket;
      const before = s.errors.length;
      s.send({ type: "verify.decision", requestId: req.id, decision, signature });
      const end = Date.now() + 3000;
      while (Date.now() < end) {
        if (s.errors.length > before) return s.errors[s.errors.length - 1]!.code;
        const state = await this.http("GET", `/api/owner/calls/${req.callId}`, undefined, req.household.ownerToken);
        const v = (state.json?.call?.verifications ?? []).find((x: any) => x.id === req.id);
        if (v && ((decision === "confirm" && v.status === "confirmed") || (decision === "deny" && v.status === "denied")) && v.proof?.signaturePrefix === signature.slice(0, 16)) return "accepted";
        await sleep(60);
      }
      return "no_response";
    }
    const r = await this.http("POST", `/api/verify/${encodeURIComponent(req.id)}/decision`, { cert, decision, signature });
    if (r.status === 200 && r.json?.ok) return "accepted";
    return (r.json?.error as string) ?? `http_${r.status}`;
  }

  closeAll() {
    for (const s of this.sockets.splice(0)) s.close();
  }
}
