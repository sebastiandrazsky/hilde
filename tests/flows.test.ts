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
