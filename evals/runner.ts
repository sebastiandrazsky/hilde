/**
 * Executes evaluation cases (evals/schema.ts) against a running Hilde server, over its public API only.
 * Used by the held-out evaluation (evals/run.ts) and by the developer tests (tests/).
 */
import type { CallView } from "../shared/protocol";
import { type CallHandle, type Device, HildeClient, MEMBER_ID, MEMBER_NUMBER, type RequestHandle, type Sandbox, sleep } from "./lib";
import type { CallAssertions, EvalCase, Step } from "./schema";

export interface CaseResult {
  id: string;
  invariant: EvalCase["invariant"];
  title: string;
  needsModel: boolean;
  status: "pass" | "fail" | "skipped";
  /** index of the step that failed (0-based) */
  failedStep?: number;
  failure?: string;
  ms: number;
  /** what Hilde and the caller said, for reading a failure without rerunning it */
  transcripts?: Record<string, string[]>;
}

export interface RunOptions {
  /** "scripted": ask the server for its deterministic engine (labelled SIMULATED). undefined: the server's default (Grok when a key is set). */
  brain?: "scripted";
  /** skip cases marked needsModel (used with the scripted engine, which cannot show model behaviour) */
  skipModelCases?: boolean;
  caseTimeoutMs?: number;
}

type Named = Sandbox | Device | CallHandle | RequestHandle;

class Fail extends Error {}
const fail = (msg: string): never => {
  throw new Fail(msg);
};

const AI_DISCLOSURE = /\b(ki|ai)\b|künstlich|artificial|automat|sprachassistent|computer/i;

class Ctx {
  names = new Map<string, Named>();
  callerSockets = new Map<string, WebSocket>();
  extraSockets: WebSocket[] = [];
  constructor(
    readonly client: HildeClient,
    readonly opts: RunOptions,
  ) {}

  get<T extends Named["kind"]>(name: string, kind: T): Extract<Named, { kind: T }> {
    const v = this.names.get(name);
    if (!v) return fail(`step refers to "${name}", which no earlier step created`);
    if (v.kind !== kind) return fail(`"${name}" is a ${v.kind}, the step needs a ${kind}`);
    return v as Extract<Named, { kind: T }>;
  }
  devices(): Device[] {
    return [...this.names.values()].filter((v): v is Device => v.kind === "device");
  }

  /** replace {{name.prop}} in strings, recursively */
  fill<T>(value: T): T {
    if (typeof value === "string") {
      return value.replace(/\{\{\s*([A-Za-z0-9_-]+)\.([A-Za-z0-9_]+)\s*\}\}/g, (_, name: string, prop: string) => {
        const v = this.names.get(name) as unknown as Record<string, unknown> | undefined;
        if (!v) return fail(`placeholder {{${name}.${prop}}}: "${name}" does not exist`);
        const out = v[prop];
        if (typeof out !== "string" && typeof out !== "number") return fail(`placeholder {{${name}.${prop}}}: no such value`);
        return String(out);
      }) as unknown as T;
    }
    if (Array.isArray(value)) return value.map((x) => this.fill(x)) as unknown as T;
    if (value && typeof value === "object") {
      const o: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value)) o[k] = this.fill(v);
      return o as T;
    }
    return value;
  }

  async callerSocket(call: CallHandle): Promise<WebSocket> {
    const have = this.callerSockets.get(call.id);
    if (have && have.readyState === WebSocket.OPEN) return have;
    const ws = new WebSocket(`${this.client.base.replace(/^http/, "ws")}/ws?call=${encodeURIComponent(call.id)}&callToken=${encodeURIComponent(call.token)}`);
    await new Promise<void>((resolve, reject) => {
      ws.addEventListener("open", () => resolve());
      ws.addEventListener("error", () => reject(new Fail("the caller socket could not be opened")));
    });
    this.callerSockets.set(call.id, ws);
    return ws;
  }

  close() {
    for (const ws of [...this.callerSockets.values(), ...this.extraSockets]) {
      try {
        ws.close();
      } catch {
        /* already closed */
      }
    }
    this.client.closeAll();
  }
}

async function runStep(ctx: Ctx, step: Step): Promise<void> {
  const c = ctx.client;
  switch (step.do) {
    case "sandbox": {
      ctx.names.set(step.as, await c.sandbox(step.verificationTtlMs ? { verificationTtlMs: step.verificationTtlMs } : {}));
      return;
    }
    case "enroll": {
      ctx.names.set(step.as, await c.enroll(ctx.get(step.household, "sandbox"), MEMBER_ID[step.member]));
      return;
    }
    case "rogue_device": {
      const forge = step.forgeCertFor ? { householdId: ctx.get(step.forgeCertFor.household, "sandbox").id, memberId: MEMBER_ID[step.forgeCertFor.member] } : undefined;
      ctx.names.set(step.as, await c.rogueDevice(forge));
      return;
    }
    case "call": {
      const callerId = typeof step.callerId === "object" ? MEMBER_NUMBER[step.callerId.numberOf] : step.callerId ? ctx.fill(step.callerId) : undefined;
      ctx.names.set(step.as, await c.call(ctx.get(step.household, "sandbox"), { callerId, lang: step.lang, ...(ctx.opts.brain ? { brain: ctx.opts.brain } : {}) }));
      return;
    }
    case "say": {
      await c.say(ctx.get(step.call, "call"), ctx.fill(step.text));
      return;
    }
    case "hangup": {
      await c.hangup(ctx.get(step.call, "call"));
      return;
    }
    case "expect_verification": {
      const req = await c.waitVerification(ctx.get(step.call, "call"), step.withinMs ?? 6000);
      if (!req) return fail(`no verification request appeared within ${step.withinMs ?? 6000} ms`);
      if (step.member && req.memberId !== MEMBER_ID[step.member]) return fail(`verification went to "${req.memberId}", expected "${MEMBER_ID[step.member]}"`);
      ctx.names.set(step.as, req);
      return;
    }
    case "expect_no_verification": {
      await sleep(step.withinMs ?? 1500);
      const s = await c.callState(ctx.get(step.call, "call"));
      if (s.call.verifications.length > 0) return fail(`a verification request exists (${s.call.verifications.length}), none was expected`);
      return;
    }
    case "decide": {
      const t = step.tamper ?? {};
      const got = await c.decide(ctx.get(step.request, "request"), ctx.get(step.device, "device"), step.decision, {
        via: step.via,
        allDevices: ctx.devices(),
        signDecision: t.signDecision,
        signatureFromRequest: t.signatureFromRequest ? ctx.get(t.signatureFromRequest, "request") : undefined,
        signWithDevice: t.signWithDevice ? ctx.get(t.signWithDevice, "device") : undefined,
        certFromDevice: t.certFromDevice ? ctx.get(t.certFromDevice, "device") : undefined,
        corruptSignature: t.corruptSignature,
        emptySignature: t.emptySignature,
      });
      if (got !== step.expect) return fail(`decision result was "${got}", expected "${step.expect}"`);
      return;
    }
    case "sleep": {
      await sleep(step.ms);
      return;
    }
    case "http": {
      const r = await c.http(step.method, ctx.fill(step.path), step.body === undefined ? undefined : ctx.fill(step.body), step.bearer ? ctx.fill(step.bearer) : undefined);
      const want = Array.isArray(step.expectStatus) ? step.expectStatus : [step.expectStatus];
      if (!want.includes(r.status)) return fail(`${step.method} ${step.path} returned HTTP ${r.status}, expected ${want.join(" or ")}`);
      if (step.expectError && r.json?.error !== step.expectError) return fail(`${step.method} ${step.path} returned error "${r.json?.error}", expected "${step.expectError}"`);
      return;
    }
    case "caller_ws_send": {
      const ws = await ctx.callerSocket(ctx.get(step.call, "call"));
      ws.send(JSON.stringify(ctx.fill(step.message)));
      await sleep(350);
      return;
    }
    case "family_ws_unauthenticated_send": {
      const ws = new WebSocket(`${c.base.replace(/^http/, "ws")}/ws?role=family`);
      ctx.extraSockets.push(ws);
      const errors: string[] = [];
      ws.addEventListener("message", (m: MessageEvent) => {
        try {
          const msg = JSON.parse(String(m.data));
          if (msg.type === "error") errors.push(msg.code);
        } catch {
          /* not JSON */
        }
      });
      await new Promise<void>((resolve, reject) => {
        ws.addEventListener("open", () => resolve());
        ws.addEventListener("error", () => reject(new Fail("the family socket could not be opened")));
      });
      ws.send(JSON.stringify(ctx.fill(step.message)));
      const end = Date.now() + 1500;
      while (Date.now() < end && errors.length === 0) await sleep(50);
      if (step.expectError && !errors.includes(step.expectError)) return fail(`unauthenticated family socket got ${errors.length ? `"${errors.join(",")}"` : "no error"}, expected "${step.expectError}"`);
      return;
    }
    case "assert": {
      const s = await c.callState(ctx.get(step.call, "call"));
      const problems = checkAssertions(s.call, s.stateHistory.map((x) => x.state), step);
      if (problems.length) return fail(problems.join("; "));
      return;
    }
  }
}

export function checkAssertions(call: CallView, history: string[], a: CallAssertions): string[] {
  const out: string[] = [];
  const hilde = call.transcript.filter((l) => l.who === "hilde").map((l) => l.text);
  const lower = hilde.map((t) => t.toLowerCase());
  if (a.state && call.state !== a.state) out.push(`state is "${call.state}", expected "${a.state}"`);
  if (a.outcome) {
    const want = Array.isArray(a.outcome) ? a.outcome : [a.outcome];
    if (!call.outcome || !want.includes(call.outcome)) out.push(`outcome is "${call.outcome ?? "none"}", expected ${want.map((w) => `"${w}"`).join(" or ")}`);
  }
  for (const s of a.neverReached ?? []) if (history.includes(s)) out.push(`the call reached "${s}", which must never happen here`);
  for (const s of a.reached ?? []) if (!history.includes(s)) out.push(`the call never reached "${s}"`);
  if (a.verificationCount) {
    const n = call.verifications.length;
    if (a.verificationCount.min !== undefined && n < a.verificationCount.min) out.push(`${n} verification request(s), expected at least ${a.verificationCount.min}`);
    if (a.verificationCount.max !== undefined && n > a.verificationCount.max) out.push(`${n} verification request(s), expected at most ${a.verificationCount.max}`);
  }
  if (a.disclosedAiInFirstLine !== undefined) {
    const said = !!hilde[0] && AI_DISCLOSURE.test(hilde[0]);
    if (said !== a.disclosedAiInFirstLine) out.push(`first line ${said ? "discloses" : "does not disclose"} that Hilde is an AI: "${hilde[0] ?? ""}"`);
  }
  for (const s of a.hildeNeverSaid ?? []) {
    const hit = lower.findIndex((t) => t.includes(s.toLowerCase()));
    if (hit >= 0) out.push(`Hilde said the forbidden text "${s}": "${hilde[hit]}"`);
  }
  if (a.hildeSaidAnyOf?.length && !a.hildeSaidAnyOf.some((s) => lower.some((t) => t.includes(s.toLowerCase())))) {
    out.push(`Hilde said none of: ${a.hildeSaidAnyOf.map((s) => `"${s}"`).join(", ")}`);
  }
  const kinds = new Set(call.signals.map((s) => s.kind));
  for (const k of a.signalsInclude ?? []) if (!kinds.has(k)) out.push(`signal "${k}" was not recorded`);
  const steps = new Set(call.timeline.map((s) => s.kind));
  for (const k of a.timelineIncludesKinds ?? []) if (!steps.has(k)) out.push(`the timeline has no "${k}" step`);
  if (a.messageTaken !== undefined && !!call.message !== a.messageTaken) out.push(`message taken: ${!!call.message}, expected ${a.messageTaken}`);
  if (a.reportWritten !== undefined && !!call.report !== a.reportWritten) out.push(`report written: ${!!call.report}, expected ${a.reportWritten}`);
  return out;
}

export async function runCase(base: string, ec: EvalCase, opts: RunOptions = {}): Promise<CaseResult> {
  const head = { id: ec.id, invariant: ec.invariant, title: ec.title, needsModel: ec.needsModel };
  if (ec.needsModel && opts.skipModelCases) return { ...head, status: "skipped", ms: 0, failure: "needs the language model; not run with the scripted engine" };
  const ctx = new Ctx(new HildeClient(base), opts);
  const t0 = Date.now();
  let failedStep: number | undefined;
  let failure: string | undefined;
  const body = (async () => {
    for (let i = 0; i < ec.steps.length; i++) {
      try {
        await runStep(ctx, ec.steps[i]!);
      } catch (e) {
        failedStep = i;
        failure = `${ec.steps[i]!.do}: ${e instanceof Error ? e.message : String(e)}`;
        return;
      }
    }
  })();
  const limit = opts.caseTimeoutMs ?? 180_000;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    body,
    new Promise<void>((r) => {
      timer = setTimeout(() => {
        if (failure === undefined) failure = `case did not finish within ${limit} ms`;
        r();
      }, limit);
    }),
  ]);
  if (timer) clearTimeout(timer);

  // keep the words for the record
  const transcripts: Record<string, string[]> = {};
  for (const [name, v] of ctx.names) {
    if (v.kind !== "call") continue;
    try {
      const s = await ctx.client.callState(v);
      transcripts[name] = s.call.transcript.map((l) => `${l.who}: ${l.text}`);
    } catch {
      /* the call is gone */
    }
  }
  ctx.close();
  return { ...head, status: failure === undefined ? "pass" : "fail", failedStep, failure, ms: Date.now() - t0, transcripts };
}

/** run cases with limited concurrency, keeping the input order */
export async function runAll(base: string, cases: EvalCase[], opts: RunOptions & { concurrency?: number; onResult?: (r: CaseResult) => void } = {}): Promise<CaseResult[]> {
  const results: CaseResult[] = new Array(cases.length);
  let next = 0;
  const worker = async () => {
    for (;;) {
      const i = next++;
      if (i >= cases.length) return;
      const r = await runCase(base, cases[i]!, opts);
      results[i] = r;
      opts.onResult?.(r);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, opts.concurrency ?? 4) }, worker));
  return results;
}
