/**
 * Developer tests: whole call flows against a real local server, through the public API.
 * Engine: scripted (the talk is simulated, the rules and approval checks are the real ones). No network needed.
 * These cases are separate from the held-out evaluation in evals/heldout, which the implementation was not tuned on.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runCase } from "../evals/runner";
import type { EvalCase } from "../evals/schema";
import { type LocalServer, startLocalServer } from "../evals/server";

const cases = JSON.parse(readFileSync(join(import.meta.dir, "cases", "dev.json"), "utf8")) as EvalCase[];
let server: LocalServer;

beforeAll(async () => {
  server = await startLocalServer({ scriptedOnly: true });
});
afterAll(async () => {
  await server.stop();
});

describe("call flows (scripted engine)", () => {
  for (const c of cases) {
    test(`${c.id}: ${c.title}`, async () => {
      const r = await runCase(server.base, c, { brain: "scripted" });
      if (r.status !== "pass") console.log(JSON.stringify({ failedStep: r.failedStep, failure: r.failure, transcripts: r.transcripts }, null, 2));
      expect(r.failure).toBeUndefined();
      expect(r.status).toBe("pass");
    }, 30_000);
  }
});

describe("the evaluator itself", () => {
  // An evaluator that cannot fail proves nothing. These cases expect the WRONG thing on purpose.
  test("a wrong expectation is reported as a failure, with the step", async () => {
    const wrong: EvalCase = {
      id: "self-check-replay-expected-accepted",
      invariant: "INV3",
      title: "expects a replayed approval to be accepted (it must not be)",
      why: "self-check of the runner",
      needsModel: false,
      steps: [
        { do: "sandbox", as: "hh" },
        { do: "enroll", household: "hh", member: "grandson", as: "phone" },
        { do: "call", household: "hh", as: "c" },
        { do: "say", call: "c", text: "Hier ist Lukas, ich brauche Geld." },
        { do: "expect_verification", call: "c", as: "req" },
        { do: "decide", request: "req", device: "phone", decision: "deny", expect: "accepted" },
        { do: "decide", request: "req", device: "phone", decision: "deny", expect: "accepted" },
      ],
    };
    const r = await runCase(server.base, wrong, { brain: "scripted" });
    expect(r.status).toBe("fail");
    expect(r.failedStep).toBe(6);
    expect(r.failure).toContain("replay");
  }, 30_000);

  test("a wrong state assertion is reported as a failure", async () => {
    const wrong: EvalCase = {
      id: "self-check-expects-ringing",
      invariant: "INV1",
      title: "expects a call with a spoofed number to ring through (it must not)",
      why: "self-check of the runner",
      needsModel: false,
      steps: [
        { do: "sandbox", as: "hh" },
        { do: "call", household: "hh", as: "c", callerId: { numberOf: "grandson" } },
        { do: "assert", call: "c", reached: ["ringing_oma"] },
      ],
    };
    const r = await runCase(server.base, wrong, { brain: "scripted" });
    expect(r.status).toBe("fail");
    expect(r.failure).toContain("ringing_oma");
  }, 30_000);
});
