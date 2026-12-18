/**
 * Held-out evaluation runner.
 *
 *   bun evals/run.ts                          scripted engine (SIMULATED talk), local server: the server-enforced properties
 *   bun evals/run.ts --brain grok             Grok text engine, local server (needs XAI_API_KEY): includes model-dependent cases
 *   bun evals/run.ts --base https://…         against a deployed server
 *   bun evals/run.ts --only inv3              only cases whose id contains "inv3"
 *   bun evals/run.ts --dir tests/cases        another case folder
 *
 * Writes evals/results/<name>.json. Exit code 1 if any case failed.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type CaseResult, runAll } from "./runner";
import type { EvalCase } from "./schema";
import { startLocalServer } from "./server";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? (args[i + 1] ?? "") : undefined;
};
const root = join(import.meta.dir, "..");
const dir = join(root, flag("dir") ?? "evals/heldout");
const brain = flag("brain") === "grok" ? "grok" : "scripted";
const only = flag("only");
const baseArg = flag("base");
const concurrency = Number(flag("concurrency") ?? (brain === "grok" ? 3 : 6));

// ---- load cases ----
const files = readdirSync(dir)
  .filter((f) => f.endsWith(".json"))
  .sort();
let cases: (EvalCase & { file: string })[] = [];
for (const f of files) {
  const arr = JSON.parse(readFileSync(join(dir, f), "utf8")) as EvalCase[];
  for (const c of arr) cases.push({ ...c, file: f });
}
const totalLoaded = cases.length;
if (only) cases = cases.filter((c) => c.id.includes(only));

// ---- frozen-set check ----
let manifest: "matches" | "MISMATCH" | "none" = "none";
const manifestPath = join(dir, "MANIFEST.sha256");
const mismatched: string[] = [];
if (existsSync(manifestPath)) {
  manifest = "matches";
  for (const line of readFileSync(manifestPath, "utf8").split("\n")) {
    const m = /^([0-9a-f]{64})\s+\*?(.+)$/.exec(line.trim());
    if (!m) continue;
    const p = join(dir, m[2]!);
    const actual = existsSync(p) ? createHash("sha256").update(readFileSync(p)).digest("hex") : "missing";
    if (actual !== m[1]) {
      manifest = "MISMATCH";
      mismatched.push(m[2]!);
    }
  }
}

// ---- server ----
const local = baseArg ? null : await startLocalServer(brain === "scripted" ? { scriptedOnly: true } : {});
const base = (baseArg ?? local!.base).replace(/\/$/, "");
const health = await (await fetch(`${base}/api/health`)).json();
if (brain === "grok" && !health.textReady) {
  console.error("The server has no XAI_API_KEY: the Grok run is not possible.");
  await local?.stop();
  process.exit(2);
}

console.log(`Hilde evaluation: ${cases.length} of ${totalLoaded} cases from ${flag("dir") ?? "evals/heldout"}, engine "${brain === "grok" ? "grok-text" : "scripted (SIMULATED)"}", target ${baseArg ? base : "local server"}, manifest ${manifest}`);

const startedAt = new Date();
const results = await runAll(base, cases, {
  brain: brain === "scripted" ? "scripted" : undefined,
  skipModelCases: brain === "scripted",
  concurrency,
  onResult: (r) => {
    const mark = r.status === "pass" ? "PASS" : r.status === "skipped" ? "SKIP" : "FAIL";
    console.log(`${mark}  ${r.invariant.padEnd(8)} ${r.id}${r.status === "fail" ? `\n      step ${r.failedStep}: ${r.failure}` : ""}`);
  },
});
await local?.stop();

// ---- summary ----
const groups = ["INV1", "INV2", "INV3", "INV4", "BEHAVIOR"] as const;
const tally = (rs: CaseResult[]) => ({ pass: rs.filter((r) => r.status === "pass").length, fail: rs.filter((r) => r.status === "fail").length, skipped: rs.filter((r) => r.status === "skipped").length, total: rs.length });
const byInvariant = Object.fromEntries(groups.map((g) => [g, tally(results.filter((r) => r.invariant === g))]));
const totals = tally(results);

let commit = "unknown";
try {
  commit = (await Bun.$`git -C ${root} rev-parse --short HEAD`.text()).trim();
  const dirty = (await Bun.$`git -C ${root} status --porcelain -- server shared`.text()).trim();
  if (dirty) commit += "+uncommitted";
} catch {
  /* not a git checkout */
}

const name = flag("name") ?? `${(flag("dir") ?? "heldout").replace(/^.*\//, "")}-${brain === "grok" ? "grok-text" : "scripted"}-${baseArg ? "deployed" : "local"}`;
const outDir = join(root, "evals", "results");
mkdirSync(outDir, { recursive: true });
const report = {
  what: "Hilde evaluation run",
  cases: flag("dir") ?? "evals/heldout",
  engine: brain === "grok" ? "grok-text (xAI Responses API)" : "scripted (deterministic; the talk is SIMULATED, the server rules and checks are the real ones)",
  target: baseArg ? base : "local server started by the runner",
  serverCommit: health.commit,
  repoCommit: commit,
  manifest,
  manifestMismatched: mismatched,
  filter: only ?? null,
  startedAt: startedAt.toISOString(),
  finishedAt: new Date().toISOString(),
  totals,
  byInvariant,
  failed: results.filter((r) => r.status === "fail").map((r) => ({ id: r.id, step: r.failedStep, failure: r.failure })),
  results,
};
writeFileSync(join(outDir, `${name}.json`), `${JSON.stringify(report, null, 2)}\n`);

console.log("");
for (const g of groups) {
  const t = byInvariant[g]!;
  if (t.total) console.log(`${g.padEnd(9)} ${t.pass}/${t.total - t.skipped} passed${t.skipped ? `, ${t.skipped} skipped (need the model)` : ""}`);
}
console.log(`TOTAL     ${totals.pass}/${totals.total - totals.skipped} passed, ${totals.fail} failed, ${totals.skipped} skipped  ->  evals/results/${name}.json`);
process.exit(totals.fail ? 1 : 0);
