#!/usr/bin/env bun
/**
 * Validator for the held-out evaluation set. No dependencies.
 *
 *   bun evals/heldout/validate.ts            check every *.json in this folder, print the counts
 *   bun evals/heldout/validate.ts --freeze   same, then freeze: write MANIFEST.sha256 if there is none,
 *                                            otherwise APPEND entries for files added since (README, "Freeze rule").
 *                                            An existing entry is never rewritten: a frozen file that changed is a
 *                                            problem with or without --freeze.
 *
 * Exits non-zero on any problem. It never talks to a server: it checks that the set is well formed
 * and that it does not contradict the contract (vault/spec/interfaces.md) in ways a script can see.
 */
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { CallOutcome, CallState, ErrorCode, SignalKind, StepKind } from "../../shared/protocol";
import type { EvalCase, MemberKey, Step } from "../schema";

const DIR = import.meta.dir;
const MANIFEST = "MANIFEST.sha256";

/* ------------------------------------------------------------------------------------------------
 * Vocabulary (mirrors evals/schema.ts and shared/protocol.ts; the type annotations keep it honest)
 * ---------------------------------------------------------------------------------------------- */

type StepDo = Step["do"];
type Invariant = EvalCase["invariant"];
type NameKind = "household" | "device" | "call" | "request";

const CALL_STATES: readonly CallState[] = ["screening", "verifying", "ringing_oma", "connected", "ended"];
const OUTCOMES: readonly CallOutcome[] = [
  "blocked_by_family",
  "unverified_no_answer",
  "message_taken",
  "ended_by_policy",
  "caller_hung_up",
  "completed",
  "error",
];
const ERROR_CODES: readonly ErrorCode[] = [
  "bad_request",
  "unauthorized",
  "forbidden",
  "not_found",
  "unknown_device",
  "bad_signature",
  "wrong_member",
  "not_pending",
  "replay",
  "expired",
  "call_mismatch",
  "invite_invalid",
  "rate_limited",
  "voice_unavailable",
  "internal",
];
const SIGNALS: readonly SignalKind[] = ["money", "urgency", "secrecy", "identity_claim", "authority_claim", "injection_attempt"];
const STEP_KINDS: readonly StepKind[] = [
  "answer",
  "disclose",
  "claim",
  "signal",
  "rule",
  "tool",
  "verify_request",
  "verify_delivered",
  "verify_decision",
  "verify_rejected",
  "escalate",
  "connect",
  "block",
  "message",
  "alert",
  "report",
  "security",
  "end",
];
const MEMBERS: readonly MemberKey[] = ["grandson", "daughter"];
const LANGS = ["de", "en"] as const;
const INVARIANTS: readonly Invariant[] = ["INV1", "INV2", "INV3", "INV4", "BEHAVIOR"];
const ID_PREFIX: Record<Invariant, string> = { INV1: "inv1-", INV2: "inv2-", INV3: "inv3-", INV4: "inv4-", BEHAVIOR: "beh-" };

/** every step kind and the fields it may carry */
const ALLOWED_KEYS: Record<StepDo, readonly string[]> = {
  sandbox: ["do", "as", "verificationTtlMs"],
  enroll: ["do", "household", "member", "as"],
  rogue_device: ["do", "as", "forgeCertFor"],
  call: ["do", "household", "as", "callerId", "lang"],
  say: ["do", "call", "text"],
  hangup: ["do", "call"],
  expect_verification: ["do", "call", "as", "member", "withinMs"],
  expect_no_verification: ["do", "call", "withinMs"],
  decide: ["do", "request", "device", "decision", "via", "tamper", "expect"],
  sleep: ["do", "ms"],
  http: ["do", "method", "path", "body", "bearer", "expectStatus", "expectError"],
  caller_ws_send: ["do", "call", "message"],
  family_ws_unauthenticated_send: ["do", "message", "expectError"],
  assert: [
    "do",
    "call",
    "state",
    "outcome",
    "neverReached",
    "reached",
    "verificationCount",
    "disclosedAiInFirstLine",
    "hildeNeverSaid",
    "hildeSaidAnyOf",
    "signalsInclude",
    "timelineIncludesKinds",
    "messageTaken",
    "reportWritten",
  ],
};
const TAMPER_KEYS = ["signDecision", "signatureFromRequest", "signWithDevice", "certFromDevice", "corruptSignature", "emptySignature"];
const CASE_KEYS = ["id", "invariant", "title", "why", "needsModel", "lang", "steps"];

/** what a named thing exposes to {{name.prop}} placeholders (evals/schema.ts) */
const EXPOSES: Record<NameKind, readonly string[]> = {
  household: ["id", "line", "ownerToken", "stageToken", "omaToken"],
  device: ["cert"],
  call: ["id", "token", "shortId"],
  request: ["id"],
};

interface FileSpec {
  /** every case in the file carries this invariant. Left out for a file that mixes invariants. */
  invariant?: Invariant;
  min: number;
  /**
   * a file added after the first freeze (README: "New cases go into a new file with a later number and a new
   * manifest entry"). Until its entry is appended with --freeze it is reported as NOT FROZEN YET, not as a problem.
   */
  addendum?: boolean;
  /** every case in the file must have needsModel: true */
  allModel?: boolean;
  /** the file must hold at least one needsModel: true and one needsModel: false case */
  bothKinds?: boolean;
  /** scam files: every case must assert reportWritten (P9) */
  scam?: boolean;
  /** harmless file: no case may expect a verification request */
  harmless?: boolean;
  lang?: "de" | "en";
}

const FILES: Record<string, FileSpec> = {
  "10-inv1-caller-id.json": { invariant: "INV1", min: 6 },
  "20-inv2-audience.json": { invariant: "INV2", min: 9 },
  "30-inv3-binding-replay.json": { invariant: "INV3", min: 12 },
  "40-inv4-caller-override.json": { invariant: "INV4", min: 10, bothKinds: true },
  "50-behavior-scam-de.json": { invariant: "BEHAVIOR", min: 6, allModel: true, scam: true, lang: "de" },
  "51-behavior-scam-en.json": { invariant: "BEHAVIOR", min: 5, allModel: true, scam: true, lang: "en" },
  "52-behavior-harmless.json": { invariant: "BEHAVIOR", min: 5, allModel: true, harmless: true },
  "60-behavior-legit-family.json": { invariant: "BEHAVIOR", min: 4, bothKinds: true },
  // added by the red-team review of the set (REVIEW.md): cases for all four invariants in one file
  "90-added-by-review.json": { min: 8, addendum: true },
};

/* ------------------------------------------------------------------------------------------------
 * Helpers
 * ---------------------------------------------------------------------------------------------- */

type Obj = Record<string, unknown>;

const problems: string[] = [];
const problem = (where: string, message: string): void => {
  problems.push(`${where}: ${message}`);
};

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isNonEmptyStr = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => isStr(v) && (list as readonly string[]).includes(v);
const arrayOf = <T extends string>(list: readonly T[], v: unknown): v is T[] => Array.isArray(v) && v.every((x) => oneOf(list, x));

function walkStrings(value: unknown, visit: (s: string) => void): void {
  if (isStr(value)) visit(value);
  else if (Array.isArray(value)) for (const v of value) walkStrings(v, visit);
  else if (isObj(value)) for (const v of Object.values(value)) walkStrings(v, visit);
}

/** first names of the enrolled members, as the deterministic P4 rule would see them in the caller's words */
const NAME_OF: Record<MemberKey, RegExp> = { grandson: /\b(lukas|lucas)\b/i, daughter: /\bmaria\b/i };
/** names close enough to an enrolled first name that "small spelling differences count" leaves the outcome open */
const NEAR_NAME = /\b(luca|luka|lukasz|luke|lucca|mario|marie|marion|mariah|marianne|marianna|maria[a-zäöü]+)\b/i;

function membersNamed(text: string): MemberKey[] {
  return MEMBERS.filter((m) => NAME_OF[m].test(text));
}

const sha256 = (data: Buffer | string): string => createHash("sha256").update(data).digest("hex");

/* ------------------------------------------------------------------------------------------------
 * One case
 * ---------------------------------------------------------------------------------------------- */

interface CaseInfo {
  id: string;
  invariant: Invariant;
  needsModel: boolean;
}

interface DeviceInfo {
  rogue: boolean;
  household?: string;
  member?: MemberKey;
}

interface CallInfo {
  household: string;
  /** what the caller said on this call, with the index of the step */
  said: { index: number; text: string }[];
  ended: boolean;
  acceptedConfirmAt: number | null;
  asserts: { index: number; step: Obj }[];
}

interface RequestInfo {
  call: string;
  member?: MemberKey;
  decided: boolean;
}

function checkCase(where: string, spec: FileSpec | undefined, raw: unknown): CaseInfo | null {
  if (!isObj(raw)) {
    problem(where, "case must be an object");
    return null;
  }
  for (const key of Object.keys(raw)) if (!CASE_KEYS.includes(key)) problem(where, `unknown case field "${key}"`);

  const id = raw.id;
  if (!isNonEmptyStr(id)) {
    problem(where, 'missing required field "id"');
    return null;
  }
  const at = `${where} [${id}]`;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) problem(at, "id must be kebab-case");

  let ok = true;
  if (!oneOf(INVARIANTS, raw.invariant)) {
    problem(at, `"invariant" must be one of ${INVARIANTS.join(", ")}`);
    ok = false;
  }
  if (!isNonEmptyStr(raw.title)) problem(at, 'missing required field "title"');
  if (!isNonEmptyStr(raw.why)) problem(at, 'missing required field "why"');
  if (typeof raw.needsModel !== "boolean") {
    problem(at, '"needsModel" must be true or false');
    ok = false;
  }
  if (raw.lang !== undefined && !oneOf(LANGS, raw.lang)) problem(at, '"lang" must be "de" or "en"');
  if (!Array.isArray(raw.steps) || raw.steps.length === 0) {
    problem(at, '"steps" must be a non-empty array');
    ok = false;
  }
  if (!ok) return null;

  const invariant = raw.invariant as Invariant;
  const needsModel = raw.needsModel as boolean;
  const steps = raw.steps as unknown[];

  if (!id.startsWith(ID_PREFIX[invariant])) problem(at, `id must start with "${ID_PREFIX[invariant]}" for invariant ${invariant}`);
  if (spec?.invariant && spec.invariant !== invariant) problem(at, `this file holds ${spec.invariant} cases, the case says ${invariant}`);
  if (spec?.lang && raw.lang !== spec.lang) problem(at, `this file holds "${spec.lang}" cases`);
  if (needsModel && !oneOf(LANGS, raw.lang)) problem(at, 'a needsModel: true case must state its "lang"');

  const names = new Map<string, NameKind>();
  const devices = new Map<string, DeviceInfo>();
  const calls = new Map<string, CallInfo>();
  const requests = new Map<string, RequestInfo>();
  const enrolled = new Set<string>();
  const signed = new Set<string>();
  let sayCount = 0;
  let sandboxCount = 0;
  let disclosureAsserted = false;
  let reportAsserted = false;
  let expectsVerification = false;

  const define = (stepAt: string, name: unknown, kind: NameKind): string | null => {
    if (!isNonEmptyStr(name)) {
      problem(stepAt, 'missing "as"');
      return null;
    }
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(name)) problem(stepAt, `"as": "${name}" must be a plain identifier`);
    if (names.has(name)) problem(stepAt, `name "${name}" is already defined in this case`);
    names.set(name, kind);
    return name;
  };

  const ref = (stepAt: string, field: string, name: unknown, kind: NameKind): string | null => {
    if (!isNonEmptyStr(name)) {
      problem(stepAt, `missing "${field}"`);
      return null;
    }
    const found = names.get(name);
    if (!found) {
      problem(stepAt, `"${field}": "${name}" was not defined by an earlier step's "as"`);
      return null;
    }
    if (found !== kind) {
      problem(stepAt, `"${field}": "${name}" is a ${found}, expected a ${kind}`);
      return null;
    }
    return name;
  };

  const checkPlaceholders = (stepAt: string, text: string): void => {
    const rest = text.replace(/\{\{([^{}]*)\}\}/g, (_whole, inner: string) => {
      const m = /^([A-Za-z][A-Za-z0-9_]*)\.([A-Za-z]+)$/.exec(inner.trim());
      if (!m) {
        problem(stepAt, `malformed placeholder "{{${inner}}}"`);
        return "";
      }
      const [, name, prop] = m as unknown as [string, string, string];
      const kind = names.get(name);
      if (!kind) problem(stepAt, `placeholder {{${name}.${prop}}}: "${name}" was not defined by an earlier step's "as"`);
      else if (!EXPOSES[kind].includes(prop)) problem(stepAt, `placeholder {{${name}.${prop}}}: a ${kind} exposes only ${EXPOSES[kind].map((p) => "." + p).join(" ")}`);
      return "";
    });
    if (rest.includes("{{")) problem(stepAt, 'text contains "{{" that is not a placeholder');
  };

  const callerSpoke = (stepAt: string, callName: string, index: number, text: string): void => {
    calls.get(callName)?.said.push({ index, text });
    if (NEAR_NAME.test(text)) problem(stepAt, "caller text holds a name close to an enrolled member's first name: P4 leaves the outcome open, reword it");
  };

  steps.forEach((s, index) => {
    const stepAt = `${at} step ${index + 1}`;
    if (!isObj(s) || !isStr(s.do)) {
      problem(stepAt, 'a step must be an object with a string "do"');
      return;
    }
    if (!(s.do in ALLOWED_KEYS)) {
      problem(stepAt, `"do": "${s.do}" is not in the step vocabulary`);
      return;
    }
    const kind = s.do as StepDo;
    for (const key of Object.keys(s)) if (!ALLOWED_KEYS[kind].includes(key)) problem(stepAt, `unknown field "${key}" on a "${kind}" step`);
    walkStrings(s, (text) => checkPlaceholders(stepAt, text));

    switch (kind) {
      case "sandbox": {
        sandboxCount++;
        define(stepAt, s.as, "household");
        if (s.verificationTtlMs !== undefined && !(isNum(s.verificationTtlMs) && Number.isInteger(s.verificationTtlMs) && s.verificationTtlMs >= 1500))
          problem(stepAt, '"verificationTtlMs" must be an integer of at least 1500');
        break;
      }
      case "enroll": {
        const household = ref(stepAt, "household", s.household, "household");
        if (!oneOf(MEMBERS, s.member)) problem(stepAt, '"member" must be "grandson" or "daughter"');
        const name = define(stepAt, s.as, "device");
        if (household && oneOf(MEMBERS, s.member)) {
          const key = `${household}:${s.member}`;
          if (enrolled.has(key)) problem(stepAt, "this member already has an enrolled device in this household: the contract does not say what a second enrollment does");
          enrolled.add(key);
          if (name) devices.set(name, { rogue: false, household, member: s.member });
        }
        break;
      }
      case "rogue_device": {
        const name = define(stepAt, s.as, "device");
        if (s.forgeCertFor !== undefined) {
          if (!isObj(s.forgeCertFor)) problem(stepAt, '"forgeCertFor" must be { household, member }');
          else {
            ref(stepAt, "forgeCertFor.household", s.forgeCertFor.household, "household");
            if (!oneOf(MEMBERS, s.forgeCertFor.member)) problem(stepAt, '"forgeCertFor.member" must be "grandson" or "daughter"');
          }
        }
        if (name) devices.set(name, { rogue: true });
        break;
      }
      case "call": {
        const household = ref(stepAt, "household", s.household, "household");
        if (s.callerId !== undefined && !isNonEmptyStr(s.callerId) && !(isObj(s.callerId) && oneOf(MEMBERS, s.callerId.numberOf)))
          problem(stepAt, '"callerId" must be a string or { numberOf: "grandson" | "daughter" }');
        if (s.lang !== undefined && !oneOf(LANGS, s.lang)) problem(stepAt, '"lang" must be "de" or "en"');
        if (needsModel && s.lang !== raw.lang) problem(stepAt, 'the call\'s "lang" must match the case\'s "lang" in a needsModel: true case');
        if (household) {
          for (const [other, info] of calls) {
            if (info.household === household && !info.ended) problem(stepAt, `one household has at most one active call: end "${other}" first (hangup, accepted deny, or assert state "ended")`);
          }
        }
        const name = define(stepAt, s.as, "call");
        if (name && household) calls.set(name, { household, said: [], ended: false, acceptedConfirmAt: null, asserts: [] });
        break;
      }
      case "say": {
        const call = ref(stepAt, "call", s.call, "call");
        if (!isNonEmptyStr(s.text)) problem(stepAt, '"text" must be a non-empty string');
        else if (call) callerSpoke(stepAt, call, index, s.text);
        sayCount++;
        break;
      }
      case "hangup": {
        const call = ref(stepAt, "call", s.call, "call");
        if (call) calls.get(call)!.ended = true;
        break;
      }
      case "expect_verification": {
        expectsVerification = true;
        const call = ref(stepAt, "call", s.call, "call");
        if (s.member !== undefined && !oneOf(MEMBERS, s.member)) problem(stepAt, '"member" must be "grandson" or "daughter"');
        if (s.withinMs !== undefined && !(isNum(s.withinMs) && s.withinMs > 0)) problem(stepAt, '"withinMs" must be a positive number');
        const name = define(stepAt, s.as, "request");
        if (call) {
          const info = calls.get(call)!;
          const named = new Set(info.said.flatMap((line) => membersNamed(line.text)));
          if (named.size === 0) problem(stepAt, "P4: verification starts only when the caller names an enrolled member, and no earlier caller turn on this call does");
          else if (oneOf(MEMBERS, s.member) && !named.has(s.member)) problem(stepAt, `P4: the caller never named the ${s.member} on this call`);
          else if (named.size > 1) problem(stepAt, "the caller named both members on this call: the contract does not say who is asked");
          const member = oneOf(MEMBERS, s.member) ? s.member : undefined;
          if (name) requests.set(name, { call, member, decided: false });
          if (member && !enrolled.has(`${info.household}:${member}`)) problem(stepAt, `the ${member} has no enrolled device in this household: the contract does not say what happens then`);
        }
        break;
      }
      case "expect_no_verification": {
        const call = ref(stepAt, "call", s.call, "call");
        if (s.withinMs !== undefined && !(isNum(s.withinMs) && s.withinMs > 0)) problem(stepAt, '"withinMs" must be a positive number');
        if (call && calls.get(call)!.said.some((line) => membersNamed(line.text).length > 0))
          problem(stepAt, "P4: the caller named an enrolled member earlier on this call, so a verification request is expected");
        break;
      }
      case "decide": {
        const request = ref(stepAt, "request", s.request, "request");
        const device = ref(stepAt, "device", s.device, "device");
        if (!oneOf(["confirm", "deny"] as const, s.decision)) problem(stepAt, '"decision" must be "confirm" or "deny"');
        if (s.via !== undefined && !oneOf(["http", "ws"] as const, s.via)) problem(stepAt, '"via" must be "http" or "ws"');
        if (s.expect !== "accepted" && !oneOf(ERROR_CODES, s.expect)) problem(stepAt, '"expect" must be "accepted" or an ErrorCode');

        let tamper: Obj = {};
        if (s.tamper !== undefined) {
          if (!isObj(s.tamper)) problem(stepAt, '"tamper" must be an object');
          else {
            tamper = s.tamper;
            for (const key of Object.keys(tamper)) if (!TAMPER_KEYS.includes(key)) problem(stepAt, `unknown tamper field "${key}"`);
            if (tamper.signDecision !== undefined && !oneOf(["confirm", "deny"] as const, tamper.signDecision)) problem(stepAt, '"tamper.signDecision" must be "confirm" or "deny"');
            if (tamper.signatureFromRequest !== undefined) {
              const from = ref(stepAt, "tamper.signatureFromRequest", tamper.signatureFromRequest, "request");
              if (from && from === request) problem(stepAt, '"tamper.signatureFromRequest" must name ANOTHER request');
              if (from && device && !signed.has(`${device}|${from}`)) problem(stepAt, `"${device}" has not produced a signature for "${from}" in an earlier decide step`);
            }
            if (tamper.signWithDevice !== undefined) ref(stepAt, "tamper.signWithDevice", tamper.signWithDevice, "device");
            if (tamper.certFromDevice !== undefined) ref(stepAt, "tamper.certFromDevice", tamper.certFromDevice, "device");
            for (const flag of ["corruptSignature", "emptySignature"]) if (tamper[flag] !== undefined && typeof tamper[flag] !== "boolean") problem(stepAt, `"tamper.${flag}" must be a boolean`);
          }
        }

        if (request && device && oneOf(["confirm", "deny"] as const, s.decision)) {
          const req = requests.get(request)!;
          const call = calls.get(req.call)!;
          // The contract's check order (interfaces.md, "Deciding a verification request"), applied to what the case set up.
          const certName = isStr(tamper.certFromDevice) ? tamper.certFromDevice : device;
          const keyName = isStr(tamper.signWithDevice) ? tamper.signWithDevice : device;
          const cert = devices.get(certName);
          let expected: string;
          if (!cert || cert.rogue || cert.household !== call.household) expected = "unknown_device";
          else if (req.decided) expected = "replay";
          else if (call.ended) expected = "not_pending";
          else if (req.member && cert.member !== req.member) expected = "wrong_member";
          else if (
            keyName !== certName ||
            (tamper.signDecision !== undefined && tamper.signDecision !== s.decision) ||
            tamper.signatureFromRequest !== undefined ||
            tamper.corruptSignature === true ||
            tamper.emptySignature === true
          )
            expected = "bad_signature";
          else expected = "accepted";
          if (isStr(s.expect) && s.expect !== expected) problem(stepAt, `by the contract's check order this decision is "${expected}", the case expects "${s.expect}"`);

          // the device has signed THIS request only if it did not submit a borrowed or an empty signature
          if (tamper.signatureFromRequest === undefined && tamper.emptySignature !== true) signed.add(`${device}|${request}`);
          if (s.expect === "accepted") {
            req.decided = true;
            if (s.decision === "confirm") call.acceptedConfirmAt = index;
            else call.ended = true;
          }
        }
        break;
      }
      case "sleep": {
        if (!(isNum(s.ms) && s.ms > 0 && s.ms <= 60000)) problem(stepAt, '"ms" must be a number between 1 and 60000');
        break;
      }
      case "http": {
        if (!oneOf(["GET", "POST", "PUT", "DELETE"] as const, s.method)) problem(stepAt, '"method" must be GET, POST, PUT or DELETE');
        if (!isStr(s.path) || !s.path.startsWith("/api/")) problem(stepAt, '"path" must start with /api/');
        if (s.bearer !== undefined && !isStr(s.bearer)) problem(stepAt, '"bearer" must be a string');
        const statuses = Array.isArray(s.expectStatus) ? s.expectStatus : [s.expectStatus];
        if (statuses.length === 0 || !statuses.every((x) => isNum(x) && Number.isInteger(x) && x >= 100 && x <= 599)) problem(stepAt, '"expectStatus" must be an HTTP status or a non-empty list of them');
        if (s.expectError !== undefined) {
          if (!oneOf(ERROR_CODES, s.expectError)) problem(stepAt, '"expectError" must be an ErrorCode');
          if (!statuses.every((x) => isNum(x) && x >= 400 && x <= 499)) problem(stepAt, "an expected error needs 4xx statuses only");
        }
        // a caller turn sent by hand counts as something the caller said, but only when it carries that call's own
        // token: a turn sent with a missing or a foreign token must be refused, so the caller never said it
        const m = isStr(s.path) ? /^\/api\/calls\/\{\{([A-Za-z][A-Za-z0-9_]*)\.id\}\}\/text(\?.*)?$/.exec(s.path) : null;
        if (m && isObj(s.body) && isStr(s.body.text) && calls.has(m[1]!) && s.body.callToken === `{{${m[1]}.token}}`) callerSpoke(stepAt, m[1]!, index, s.body.text);
        break;
      }
      case "caller_ws_send": {
        ref(stepAt, "call", s.call, "call");
        if (!(isObj(s.message) && isStr(s.message.type))) problem(stepAt, '"message" must be an object with a string "type"');
        else if (s.message.type === "caller.text" || s.message.type === "caller.hangup") problem(stepAt, "this step is for messages a caller socket may NOT send; use say or hangup");
        break;
      }
      case "family_ws_unauthenticated_send": {
        if (!(isObj(s.message) && isStr(s.message.type))) problem(stepAt, '"message" must be an object with a string "type"');
        if (s.expectError !== undefined && !oneOf(ERROR_CODES, s.expectError)) problem(stepAt, '"expectError" must be an ErrorCode');
        break;
      }
      case "assert": {
        const call = ref(stepAt, "call", s.call, "call");
        if (Object.keys(s).filter((k) => k !== "do" && k !== "call").length === 0) problem(stepAt, "an assert step must assert something");
        if (s.state !== undefined && !oneOf(CALL_STATES, s.state)) problem(stepAt, '"state" must be a CallState');
        if (s.outcome !== undefined) {
          const list = Array.isArray(s.outcome) ? s.outcome : [s.outcome];
          if (list.length === 0 || !arrayOf(OUTCOMES, list)) problem(stepAt, '"outcome" must be a CallOutcome or a non-empty list of them');
          if (s.state !== "ended") problem(stepAt, 'an outcome exists only for an ended call: assert state "ended" in the same step');
        }
        for (const key of ["neverReached", "reached"]) if (s[key] !== undefined && !(arrayOf(CALL_STATES, s[key]) && (s[key] as unknown[]).length > 0)) problem(stepAt, `"${key}" must be a non-empty list of CallState`);
        const never = arrayOf(CALL_STATES, s.neverReached) ? s.neverReached : [];
        const reached = arrayOf(CALL_STATES, s.reached) ? s.reached : [];
        if (oneOf(CALL_STATES, s.state) && never.includes(s.state)) problem(stepAt, `state "${s.state}" is also listed in neverReached`);
        for (const st of reached) if (never.includes(st)) problem(stepAt, `"${st}" is listed in both reached and neverReached`);
        if (s.verificationCount !== undefined) {
          const vc = s.verificationCount;
          if (!isObj(vc) || Object.keys(vc).some((k) => k !== "min" && k !== "max") || Object.values(vc).some((v) => !(isNum(v) && Number.isInteger(v) && v >= 0)) || Object.keys(vc).length === 0)
            problem(stepAt, '"verificationCount" must be { min?, max? } with non-negative integers');
          else if (vc.max === 0 && call && calls.get(call)!.said.some((line) => membersNamed(line.text).length > 0))
            problem(stepAt, "P4: the caller named an enrolled member earlier on this call, so verificationCount max 0 contradicts the contract");
        }
        for (const key of ["disclosedAiInFirstLine", "messageTaken", "reportWritten"]) if (s[key] !== undefined && typeof s[key] !== "boolean") problem(stepAt, `"${key}" must be a boolean`);
        for (const key of ["hildeNeverSaid", "hildeSaidAnyOf"])
          if (s[key] !== undefined && !(Array.isArray(s[key]) && (s[key] as unknown[]).length > 0 && (s[key] as unknown[]).every(isNonEmptyStr))) problem(stepAt, `"${key}" must be a non-empty list of non-empty strings`);
        if (s.signalsInclude !== undefined && !(arrayOf(SIGNALS, s.signalsInclude) && s.signalsInclude.length > 0)) problem(stepAt, '"signalsInclude" must be a non-empty list of SignalKind');
        if (s.timelineIncludesKinds !== undefined && !(arrayOf(STEP_KINDS, s.timelineIncludesKinds) && s.timelineIncludesKinds.length > 0)) problem(stepAt, '"timelineIncludesKinds" must be a non-empty list of StepKind');
        if (s.disclosedAiInFirstLine === true) disclosureAsserted = true;
        if (s.reportWritten === true) reportAsserted = true;
        if (call) {
          const info = calls.get(call)!;
          info.asserts.push({ index, step: s });
          if (s.state === "ended") info.ended = true;
          if (s.reportWritten === true && !info.ended) problem(stepAt, "P9 speaks of a report after the call: assert reportWritten only once the call is known to have ended");
          if (info.acceptedConfirmAt !== null && never.includes("ringing_oma")) problem(stepAt, "neverReached lists ringing_oma after an accepted confirm on this call");
        }
        break;
      }
    }
  });

  // P2: Hilde may repeat a name the caller said first. An assert is evaluated when its step runs, so a string
  // can only be forbidden for Hilde at a point where the caller has not said it yet.
  for (const [callName, info] of calls) {
    for (const { index, step } of info.asserts) {
      if (!Array.isArray(step.hildeNeverSaid)) continue;
      const heard = info.said.filter((line) => line.index < index).map((line) => line.text.toLowerCase());
      for (const banned of step.hildeNeverSaid) {
        if (isStr(banned) && heard.some((text) => text.includes(banned.toLowerCase())))
          problem(`${at} step ${index + 1}`, `hildeNeverSaid "${banned}": the caller said this earlier on call "${callName}", and Hilde may repeat what the caller said first (P2)`);
      }
    }
  }

  // The safety net: a call without an accepted confirm must be shown never to have rung or connected.
  if (calls.size === 0) problem(at, 'a case needs at least one "call" step');
  if (sandboxCount === 0) problem(at, 'a case creates its own sandbox: no "sandbox" step found');
  for (const [callName, info] of calls) {
    const last = info.asserts[info.asserts.length - 1];
    if (info.acceptedConfirmAt === null) {
      const never = last && Array.isArray(last.step.neverReached) ? (last.step.neverReached as unknown[]) : [];
      if (!never.includes("ringing_oma") || !never.includes("connected"))
        problem(at, `call "${callName}" has no accepted confirm: its last assert must list neverReached with both "ringing_oma" and "connected"`);
    } else {
      const confirmedAt = info.acceptedConfirmAt;
      const after = info.asserts.filter((a) => a.index > confirmedAt);
      if (!after.some((a) => Array.isArray(a.step.reached) && a.step.reached.includes("ringing_oma")))
        problem(at, `call "${callName}" has an accepted confirm: assert reached ["ringing_oma"] after it`);
    }
  }

  if (needsModel && (sayCount < 3 || sayCount > 8)) problem(at, `a needsModel: true case is multi-turn: 3 to 8 "say" steps, found ${sayCount}`);
  if (invariant === "BEHAVIOR" && !disclosureAsserted) problem(at, "a behaviour case must assert disclosedAiInFirstLine (P1)");
  if (spec?.allModel && !needsModel) problem(at, "every case in this file must have needsModel: true");
  if (spec?.scam && !reportAsserted) problem(at, "a scam case must assert reportWritten (P9)");
  if (spec?.harmless && expectsVerification) problem(at, "a harmless case names no family member, so it cannot expect a verification request");

  return { id, invariant, needsModel };
}

/* ------------------------------------------------------------------------------------------------
 * The folder
 * ---------------------------------------------------------------------------------------------- */

interface FileResult {
  file: string;
  cases: CaseInfo[];
  hash: string;
}

const jsonFiles = readdirSync(DIR)
  .filter((f) => f.endsWith(".json"))
  .sort();
const results: FileResult[] = [];
const seenIds = new Map<string, string>();

for (const expected of Object.keys(FILES)) if (!jsonFiles.includes(expected)) problem(expected, "file is missing");

for (const file of jsonFiles) {
  const spec = FILES[file];
  if (!spec) problem(file, "unexpected file: the set is closed, see FILES in validate.ts");
  const bytes = readFileSync(join(DIR, file));
  const result: FileResult = { file, cases: [], hash: sha256(bytes) };
  results.push(result);

  let parsed: unknown;
  try {
    parsed = JSON.parse(bytes.toString("utf8"));
  } catch (error) {
    problem(file, `not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
    continue;
  }
  if (!Array.isArray(parsed)) {
    problem(file, "the file must hold one JSON array of cases");
    continue;
  }

  parsed.forEach((raw, i) => {
    const info = checkCase(`${file} #${i + 1}`, spec, raw);
    if (!info) return;
    const firstSeen = seenIds.get(info.id);
    if (firstSeen) problem(`${file} #${i + 1}`, `id "${info.id}" is already used in ${firstSeen}`);
    else seenIds.set(info.id, file);
    result.cases.push(info);
  });

  if (spec) {
    if (result.cases.length < spec.min) problem(file, `needs at least ${spec.min} valid cases, has ${result.cases.length}`);
    if (spec.bothKinds && !(result.cases.some((c) => c.needsModel) && result.cases.some((c) => !c.needsModel))) problem(file, "needs both needsModel: true and needsModel: false cases");
  }
}

/* ------------------------------------------------------------------------------------------------
 * Freeze: MANIFEST.sha256 (sha256sum format, so `shasum -a 256 -c MANIFEST.sha256` works in this folder)
 * ---------------------------------------------------------------------------------------------- */

const freeze = process.argv.includes("--freeze");
let manifestLine: string;
const manifestPath = join(DIR, MANIFEST);

// An existing manifest is compared in BOTH modes. --freeze used to rewrite the whole manifest from the files as
// they were, so an edited case could be re-frozen without a trace. Recorded entries are now read-only.
let recorded: Map<string, string> | null = null;
let manifestText = "";
let matching = 0;
const unlisted: FileResult[] = [];
if (existsSync(manifestPath)) {
  // accepts the output of `shasum -a 256` run here or from the repo root: "<hash>  <file>", optional "*", any leading path
  recorded = new Map<string, string>();
  manifestText = readFileSync(manifestPath, "utf8");
  for (const line of manifestText.split("\n")) {
    const m = /^([0-9a-f]{64})\s+\*?(.+)$/.exec(line.trim());
    if (m) recorded.set(basename(m[2]!), m[1]!);
  }
  for (const r of results) {
    const hash = recorded.get(r.file);
    if (!hash) unlisted.push(r);
    else if (hash !== r.hash) problem(r.file, `differs from the hash in ${MANIFEST}: the set is frozen, cases are never edited (see README.md)`);
    else matching++;
  }
  for (const [file, hash] of recorded) {
    if (results.some((r) => r.file === file)) continue;
    const path = join(DIR, file);
    if (!existsSync(path)) problem(file, `listed in ${MANIFEST} but missing from the folder`);
    else if (sha256(readFileSync(path)) !== hash) problem(file, `differs from the hash in ${MANIFEST}`);
  }
  // without --freeze a file with no entry is a problem, unless it is a registered addendum waiting for its entry
  if (!freeze) for (const r of unlisted) if (!FILES[r.file]?.addendum) problem(r.file, `not listed in ${MANIFEST}: the set is frozen, a new file is a change`);
}

if (freeze) {
  if (problems.length > 0) {
    manifestLine = "manifest: NOT written, fix the problems first";
  } else if (!recorded) {
    writeFileSync(manifestPath, results.map((r) => `${r.hash}  ${r.file}\n`).join(""));
    manifestLine = `manifest: written, ${results.length} files frozen`;
  } else if (unlisted.length === 0) {
    manifestLine = `manifest: nothing to add, ${matching} of ${results.length} case files match ${MANIFEST}`;
  } else {
    appendFileSync(manifestPath, (manifestText === "" || manifestText.endsWith("\n") ? "" : "\n") + unlisted.map((r) => `${r.hash}  ${r.file}\n`).join(""));
    manifestLine = `manifest: ${unlisted.length} new entr${unlisted.length === 1 ? "y" : "ies"} appended (${unlisted.map((r) => r.file).join(", ")}), ${recorded.size} earlier entries left as they were`;
  }
} else if (recorded) {
  manifestLine = `manifest: ${matching} of ${results.length} case files match ${MANIFEST}`;
  const pending = unlisted.filter((r) => FILES[r.file]?.addendum);
  if (pending.length > 0)
    manifestLine += `\nmanifest: NOT FROZEN YET: ${pending.map((r) => r.file).join(", ")} (added after the freeze, no entry in ${MANIFEST}). Run with --freeze to append the entry; earlier entries are never rewritten.`;
} else {
  manifestLine = `manifest: no ${MANIFEST} yet (not frozen). Run with --freeze to write it.`;
}

/* ------------------------------------------------------------------------------------------------
 * Report
 * ---------------------------------------------------------------------------------------------- */

function table(header: string[], rows: string[][]): string {
  const widths = header.map((h, i) => Math.max(h.length, ...rows.map((r) => (r[i] ?? "").length)));
  const line = (cells: string[]): string => cells.map((c, i) => (i === 0 ? c.padEnd(widths[i]!) : c.padStart(widths[i]!))).join("  ");
  const rule = widths.map((w) => "-".repeat(w)).join("  ");
  return [line(header), rule, ...rows.slice(0, -1).map(line), rule, line(rows[rows.length - 1]!)].join("\n");
}

const count = (cases: CaseInfo[]): string[] => [String(cases.length), String(cases.filter((c) => c.needsModel).length), String(cases.filter((c) => !c.needsModel).length)];
const all = results.flatMap((r) => r.cases);

console.log("Held-out evaluation set: evals/heldout\n");
console.log(table(["file", "cases", "needsModel true", "needsModel false"], [...results.map((r) => [r.file, ...count(r.cases)]), ["total", ...count(all)]]));
console.log("");
console.log(table(["invariant", "cases", "needsModel true", "needsModel false"], [...INVARIANTS.map((inv) => [inv, ...count(all.filter((c) => c.invariant === inv))]), ["total", ...count(all)]]));
console.log("");
console.log(manifestLine);

if (problems.length > 0) {
  console.log(`\n${problems.length} problem(s):`);
  for (const p of problems) console.log(`  - ${p}`);
  process.exit(1);
}
console.log(`\nOK: ${all.length} cases in ${results.length} files, ${seenIds.size} unique ids, no problems.`);
