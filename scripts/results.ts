/**
 * Prints the results table for the README from the files in evals/results. Nothing is typed by hand:
 *
 *   bun scripts/results.ts            markdown to stdout
 *   bun scripts/results.ts --write    also replaces the block between the RESULTS markers in README.md
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const DIR = "evals/results";
const INVARIANTS: Record<string, string> = {
  INV1: "Caller ID alone does not establish identity",
  INV2: "Taking part as an audience member never grants family authorization",
  INV3: "A family approval is authenticated, bound to the active call, not replayable",
  INV4: "Nothing a caller says overrides the policy the server enforces",
  BEHAVIOR: "Conversation behaviour (scam calls, harmless calls, real relatives)",
};

type Totals = { pass: number; fail: number; skipped: number; total: number };
interface EvalFile {
  cases: string;
  engine: string;
  target: string;
  repoCommit?: string;
  serverCommit?: string;
  manifest?: string;
  manifestMismatched?: string[];
  startedAt: string;
  totals: Totals;
  byInvariant: Record<string, Totals>;
  failed: { id: string; invariant: string; failure?: string }[];
}

const read = <T>(f: string) => JSON.parse(readFileSync(`${DIR}/${f}`, "utf8")) as T;
const engineName = (e: string) => (e.startsWith("scripted") ? "scripted (talk is SIMULATED, server rules are real)" : e.startsWith("grok-text") ? "Grok text model" : e);
const targetName = (t: string) => (t.startsWith("local") ? "local" : t.replace(/^https?:\/\//, "deployed: "));
const files = readdirSync(DIR).sort();
const vienna = (iso: string) => new Date(iso).toLocaleTimeString("de-AT", { timeZone: "Europe/Vienna", hour: "2-digit", minute: "2-digit" });
const out: string[] = [];

/* ---- held-out set ---- */
const heldout = files.filter((f) => f.startsWith("heldout-")).map((f) => ({ f, j: read<EvalFile>(f) }));
heldout.sort((a, b) => a.j.startedAt.localeCompare(b.j.startedAt));
if (heldout.length) {
  out.push("### Held-out set (95 cases frozen before the first run, 16 more frozen at 13:47)", "");
  out.push(`| Run | Engine | Target | Time | Passed | Failed | Skipped | File |`, `|---|---|---|---|---|---|---|---|`);
  for (const { f, j } of heldout) {
    const run = /run(\d+)/.exec(f)?.[1];
    // a run kept under its server commit ("...-deployed-5811e90.json") is an earlier run, not the latest one
    const kept = /-([0-9a-f]{7})\.json$/.exec(f)?.[1];
    out.push(`| ${run ? `run ${run}` : kept ? `at ${kept}` : "latest"} | ${engineName(j.engine)} | ${targetName(j.target)} | ${vienna(j.startedAt)} | ${j.totals.pass} | ${j.totals.fail} | ${j.totals.skipped} | \`${DIR}/${f}\` |`);
  }
  out.push("");
  out.push("Per invariant (passed / run):", "");
  out.push(`| | ${heldout.map(({ f, j }) => `${j.engine.startsWith("scripted") ? "scripted" : "Grok text"}${/run(\d+)/.test(f) ? ` run ${/run(\d+)/.exec(f)![1]}` : ""}, ${j.target.startsWith("local") ? "local" : "deployed"}`).join(" | ")} |`);
  out.push(`|---|${heldout.map(() => "---").join("|")}|`);
  for (const [k, label] of Object.entries(INVARIANTS)) {
    out.push(
      `| ${k === "BEHAVIOR" ? label : `**${k}** ${label}`} | ${heldout
        .map(({ j }) => {
          const t = j.byInvariant[k];
          return t ? `${t.pass} / ${t.total - t.skipped}${t.skipped ? ` (${t.skipped} need the model)` : ""}` : "not run";
        })
        .join(" | ")} |`,
    );
  }
  out.push("");
  // the addendum, on its own: these cases were written after run 1 and had never been run with the model before
  try {
    const add = JSON.parse(readFileSync("evals/heldout/90-added-by-review.json", "utf8"));
    const ids = new Set<string>(((add.cases ?? add) as { id: string }[]).map((c) => c.id));
    for (const { f } of heldout) {
      const full = read<{ results: { id: string; status: string }[]; engine: string }>(f);
      const mine = full.results.filter((r) => ids.has(r.id));
      if (!mine.length) continue;
      const ran = mine.filter((r) => r.status !== "skipped");
      out.push(`The 16 cases added by the review, in \`${f}\`: ${ran.filter((r) => r.status === "pass").length} of ${ran.length} passed${mine.length - ran.length ? `, ${mine.length - ran.length} skipped (needs the model)` : ""}.`, "");
    }
  } catch {
    /* no addendum */
  }
  const bad = heldout.filter(({ j }) => j.manifestMismatched?.length);
  out.push(bad.length ? `**Manifest mismatch in: ${bad.map((b) => b.f).join(", ")}**` : "Every run checked the case files against `evals/heldout/MANIFEST.sha256` first: all match.", "");
  for (const { f, j } of heldout) {
    if (!j.failed.length) continue;
    out.push(`Failed in \`${f}\`:`, "");
    for (const x of j.failed) out.push(`- \`${x.id}\`: ${(x.failure ?? "").replace(/\s+/g, " ").slice(0, 200)}`);
    out.push("");
  }
}

/* ---- other checks ---- */
out.push("### Other checks", "");
out.push("| Check | Target | Result | File |", "|---|---|---|---|");
for (const f of files) {
  if (f.startsWith("heldout-")) continue;
  const j = read<Record<string, any>>(f);
  if (f.startsWith("dev-")) {
    out.push(`| Developer flows (11 cases), ${engineName(j.engine)} | ${targetName(j.target)} | ${j.totals.pass} of ${j.totals.total} | \`${DIR}/${f}\` |`);
  } else if (f.startsWith("voice-e2e-")) {
    const m = j.metrics ?? {};
    const bits = [
      typeof m.greetingFirstAudioMs === "number" ? `first audio after ${m.greetingFirstAudioMs} ms` : "",
      typeof m.verificationAfterSpeechMs === "number" ? `relative asked ${m.verificationAfterSpeechMs} ms after the caller stopped` : "",
    ].filter(Boolean);
    out.push(`| Full voice call, synthetic caller, ${String(j.lang).toUpperCase()} | ${targetName(j.target)} | ${j.passed} of ${j.total} checks${bits.length ? `; ${bits.join("; ")}` : ""} | \`${DIR}/${f}\` |`);
  } else if (f === "stage-flow-local.json") {
    out.push(`| Stage household: invites, two phones, confirmed call rings and connects | ${j.target} | ${j.passed} of ${j.total} checks | \`${DIR}/${f}\` |`);
  } else if (f === "deployed-check.json") {
    out.push(`| Deployed app: pages, assets, worklets, flows${j.quick ? " (quick)" : ", held-out, voice"} | ${targetName(j.base)} at commit ${j.serverCommit} | ${j.passed} of ${j.total} steps | \`${DIR}/${f}\` |`);
  } else if (f === "voice-spike.json") {
    out.push(`| 12:53 voice gate: does Grok realtime voice understand a German shock call and call the tool | xAI API | ${Object.values(j.gate ?? {}).filter((v) => v === true).length} of ${Object.keys(j.gate ?? {}).length} gate conditions met | \`${DIR}/${f}\` |`);
  }
}
out.push("");

const text = out.join("\n");
console.log(text);

/* ---- the two numbers the home page quotes, taken from the same files ---- */
function proof() {
  const h = files.includes("heldout-grok-text-deployed.json") ? read<EvalFile & { serverCommit?: string }>("heldout-grok-text-deployed.json") : null;
  const v = files.includes("voice-e2e-deployed-de.json") ? read<Record<string, any>>("voice-e2e-deployed-de.json") : null;
  return {
    note: "Generated by scripts/results.ts from the files named here. Do not edit by hand.",
    heldout: h
      ? { file: `${DIR}/heldout-grok-text-deployed.json`, pass: h.totals.pass, run: h.totals.total - h.totals.skipped, target: h.target, serverCommit: h.serverCommit ?? null }
      : null,
    voice: v ? { file: `${DIR}/voice-e2e-deployed-de.json`, pass: v.passed, run: v.total, target: v.target } : null,
  };
}

if (process.argv.includes("--write")) {
  writeFileSync("web/src/generated/proof.json", `${JSON.stringify(proof(), null, 2)}\n`);
  const readme = readFileSync("README.md", "utf8");
  const a = "<!-- RESULTS:START (generated by scripts/results.ts, do not edit by hand) -->";
  const b = "<!-- RESULTS:END -->";
  const i = readme.indexOf(a);
  const k = readme.indexOf(b);
  if (i < 0 || k < i) {
    console.error("README.md has no RESULTS markers.");
    process.exit(1);
  }
  writeFileSync("README.md", `${readme.slice(0, i + a.length)}\n\n${text}\n${readme.slice(k)}`);
  console.error("README.md updated.");
}
