/**
 * Checks a DEPLOYED Hilde end to end. A pass on localhost does not count as done; this does.
 *
 *   bun scripts/verify-deployed.ts https://<host>            everything
 *   bun scripts/verify-deployed.ts https://<host> --quick    pages, API, developer flows (no model, no voice)
 *
 * Steps (each prints PASS or FAIL; exit code 1 if any failed):
 *   1. health: the server answers, reports its commit and whether voice is ready
 *   2. pages: every route serves the app, and every script, style and audio worklet it references loads
 *   3. flows: the developer flow cases (tests/cases) with the scripted engine, over HTTPS and WSS
 *   4. held-out: the frozen evaluation set with the scripted engine, then with the Grok text engine
 *   5. voice: one full voice call with a synthetic caller voice (scripts/verify-voice.ts)
 * Result: evals/results/deployed-check.json
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const base = (process.argv[2] ?? "").replace(/\/$/, "");
const quick = process.argv.includes("--quick");
if (!/^https?:\/\//.test(base)) {
  console.error("usage: bun scripts/verify-deployed.ts https://<host> [--quick]");
  process.exit(2);
}
const root = join(import.meta.dir, "..");
const steps: { step: string; ok: boolean; detail: string }[] = [];
const note = (step: string, ok: boolean, detail: string) => {
  steps.push({ step, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${step}: ${detail}`);
};

// 1. health
let health: any = null;
try {
  health = await (await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(15000) })).json();
} catch (e) {
  /* reported below */
}
let head = "unknown";
try {
  head = (await Bun.$`git -C ${root} rev-parse --short HEAD`.text()).trim();
} catch {
  /* not a checkout */
}
note("health", !!health?.ok, health ? `commit ${health.commit} (local HEAD ${head}), voiceReady ${health.voiceReady}, textReady ${health.textReady}` : "no answer from /api/health");

// 2. pages and assets
if (health?.ok) {
  const routes = ["/", "/stage", "/call/TEST", "/family", "/oma", "/sandbox", "/owner", "/evidence"];
  const bad: string[] = [];
  let html = "";
  for (const r of routes) {
    const res = await fetch(`${base}${r}`);
    const text = await res.text();
    if (r === "/") html = text;
    if (res.status !== 200 || !text.includes('id="root"')) bad.push(`${r} -> ${res.status}`);
  }
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]!);
  let bytes = 0;
  const scripts: string[] = [];
  for (const a of assets) {
    const res = await fetch(`${base}${a}`);
    const body = await res.text();
    bytes += body.length;
    if (res.status !== 200) bad.push(`${a} -> ${res.status}`);
    if (a.endsWith(".js")) scripts.push(body);
  }
  // lazy chunks and the audio worklets are referenced from inside the scripts
  const seen = new Set(assets);
  const queue = [...scripts];
  let worklets = 0;
  let chunks = 0;
  while (queue.length) {
    const js = queue.pop()!;
    for (const m of js.matchAll(/["'`]((?:\.\/|\/assets\/|assets\/)?[A-Za-z0-9_.-]+-[A-Za-z0-9_-]{6,}\.(?:js|css))["'`]/g)) {
      const name = m[1]!.replace(/^\.\//, "").replace(/^\/?assets\//, "");
      const url = `/assets/${name}`;
      if (seen.has(url)) continue;
      seen.add(url);
      const res = await fetch(`${base}${url}`);
      if (res.status !== 200) {
        bad.push(`${url} -> ${res.status}`);
        continue;
      }
      chunks++;
      if (url.endsWith(".js")) queue.push(await res.text());
    }
  }
  for (const w of ["/worklets/capture.js", "/worklets/playback.js"]) {
    const res = await fetch(`${base}${w}`);
    const body = await res.text();
    const type = res.headers.get("content-type") ?? "";
    if (res.status === 200 && /registerProcessor\(/.test(body) && /javascript/.test(type)) worklets++;
    else bad.push(`${w} -> ${res.status} ${type}`);
  }
  note("pages", bad.length === 0 && assets.length > 0, bad.length ? bad.join(", ") : `${routes.length} routes, ${assets.length} entry assets, ${chunks} further chunks, ${worklets} audio worklets, all HTTP 200`);
}

async function run(step: string, cmd: string[]): Promise<void> {
  const proc = Bun.spawn(cmd, { cwd: root, stdout: "pipe", stderr: "pipe" });
  const out = await new Response(proc.stdout).text();
  const code = await proc.exited;
  const last = out.trim().split("\n").filter(Boolean).pop() ?? "";
  const fails = out.split("\n").filter((l) => l.startsWith("FAIL")).slice(0, 6);
  note(step, code === 0, `${last}${fails.length ? ` | ${fails.join(" | ")}` : ""}`);
}

if (health?.ok) {
  await run("flows (scripted engine, deployed)", ["bun", "evals/run.ts", "--base", base, "--dir", "tests/cases", "--name", "dev-scripted-deployed"]);
  if (!quick) {
    await run("held-out (scripted engine, deployed)", ["bun", "evals/run.ts", "--base", base, "--name", "heldout-scripted-deployed"]);
    if (health.textReady) await run("held-out (Grok text engine, deployed)", ["bun", "evals/run.ts", "--base", base, "--brain", "grok", "--name", "heldout-grok-text-deployed"]);
    if (health.voiceReady) await run("voice call (synthetic caller voice, deployed)", ["bun", "scripts/verify-voice.ts", base]);
    else note("voice call", false, "the deployed server has no voice engine");
  }
}

const passed = steps.filter((s) => s.ok).length;
mkdirSync(join(root, "evals", "results"), { recursive: true });
writeFileSync(join(root, "evals", "results", "deployed-check.json"), `${JSON.stringify({ what: "End-to-end check of the deployed app", base, quick, at: new Date().toISOString(), serverCommit: health?.commit ?? null, localHead: head, passed, total: steps.length, steps }, null, 2)}\n`);
console.log(`\n${passed}/${steps.length} steps passed  ->  evals/results/deployed-check.json`);
process.exit(passed === steps.length && steps.length > 0 ? 0 : 1);
