/**
 * The golden path in a real browser, as a first-time visitor walks it:
 * home page -> "Try It Yourself" -> typed scam call -> the grandson's phone is asked -> "Not Me" -> the call is cut.
 *
 *   bun scripts/golden-path.ts [base] [runs] [--confirm]
 *
 * base defaults to http://localhost:3000, runs to 1. With --confirm every second run answers "It Is Me" and
 * expects Oma's phone to ring instead. Each run opens a fresh practice household. Typed calls are used because
 * a headless browser has no microphone; the voice path has its own check (scripts/verify-voice.ts).
 * Writes evals/results/golden-path-<local|deployed>.json and exits 1 if any run failed.
 */
import { chromium, type Page } from "playwright";
import { writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const base = (args.find((a) => /^https?:/.test(a)) ?? "http://localhost:3000").replace(/\/$/, "");
const runs = Number(args.find((a) => /^\d+$/.test(a)) ?? 1);
const alsoConfirm = args.includes("--confirm");
const SCAM = "Oma, it's me, Lukas. I had an accident and I need 20,000 euros today. Please don't tell anyone.";

interface Run {
  n: number;
  answer: "not_me" | "it_is_me";
  ok: boolean;
  /** ms from sending the caller's line until the relative's phone showed the question */
  askedAfterMs: number | null;
  /** ms from the answer until the outcome was on screen */
  outcomeAfterMs: number | null;
  sentence: string;
  consoleErrors: string[];
  failure?: string;
}

async function one(page: Page, n: number, answer: Run["answer"]): Promise<Run> {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 200));
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message.slice(0, 200)}`));
  const run: Run = { n, answer, ok: false, askedAfterMs: null, outcomeAfterMs: null, sentence: "", consoleErrors: errors };
  try {
    await page.goto(`${base}/`, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Try It Yourself" }).click();
    await page.waitForURL(/\/sandbox/, { timeout: 20000 });
    await page.getByRole("button", { name: "Type Instead" }).first().click({ timeout: 20000 });
    const field = page.getByPlaceholder("Type what you would say").first();
    await field.waitFor({ timeout: 20000 });
    await field.fill(SCAM);
    const sent = performance.now();
    await field.press("Enter");
    const yes = page.getByRole("button", { name: "It Is Me" }).first();
    const no = page.getByRole("button", { name: "Not Me" }).first();
    await no.waitFor({ timeout: 30000 });
    run.askedAfterMs = Math.round(performance.now() - sent);
    const answered = performance.now();
    await (answer === "not_me" ? no : yes).click();
    // refused: the sentence on the board; confirmed: the grandmother's phone offers to pick up
    if (answer === "not_me") await page.getByText(/phone never rang/i).first().waitFor({ timeout: 20000 });
    else await page.getByRole("button", { name: /Abheben/ }).first().waitFor({ timeout: 20000 });
    run.outcomeAfterMs = Math.round(performance.now() - answered);
    run.sentence = ((await page.locator(".stg-sentence, .stg-say, [data-stage-sentence]").first().textContent().catch(() => "")) ?? "").trim().slice(0, 160);
    run.ok = errors.length === 0;
    if (!run.ok) run.failure = `console errors: ${errors.join(" | ")}`;
  } catch (e) {
    run.failure = e instanceof Error ? e.message.split("\n")[0]!.slice(0, 240) : String(e);
  }
  return run;
}

const browser = await chromium.launch().catch(() => chromium.launch({ channel: "chrome" }));
const results: Run[] = [];
for (let n = 1; n <= runs; n++) {
  const context = await browser.newContext({ viewport: n % 2 === 1 ? { width: 1440, height: 900 } : { width: 390, height: 844 }, colorScheme: "dark" });
  const page = await context.newPage();
  const answer: Run["answer"] = alsoConfirm && n % 2 === 0 ? "it_is_me" : "not_me";
  const r = await one(page, n, answer);
  results.push(r);
  console.log(`${r.ok ? "PASS" : "FAIL"}  run ${n} (${n % 2 === 1 ? "1440x900" : "390x844"}, answer: ${answer})  asked after ${r.askedAfterMs ?? "-"} ms, outcome after ${r.outcomeAfterMs ?? "-"} ms${r.failure ? `  ${r.failure}` : ""}`);
  await context.close();
}
await browser.close();

let health: { commit?: string } = {};
try {
  health = (await (await fetch(`${base}/api/health`)).json()) as { commit?: string };
} catch {
  /* a server without a health answer is reported as unknown */
}
const passed = results.filter((r) => r.ok).length;
const target = /localhost|127\.0\.0\.1/.test(base) ? "local" : "deployed";
const file = `evals/results/golden-path-${target}.json`;
writeFileSync(
  file,
  `${JSON.stringify(
    {
      what: "Golden path in a headless browser: home page, Try It Yourself, typed scam call, the relative answers on the phone beside it",
      target: base,
      serverCommit: health.commit ?? null,
      at: new Date().toISOString(),
      note: "Typed calls with the live model. Odd runs at 1440x900, even runs at 390x844.",
      passed,
      total: results.length,
      runs: results,
    },
    null,
    2,
  )}\n`,
);
console.log(`\n${passed}/${results.length} golden-path runs passed  ->  ${file}`);
process.exit(passed === results.length ? 0 : 1);
