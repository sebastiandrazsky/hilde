/**
 * Screenshots of every screen in its fixture states, for design review.
 *
 *   bun scripts/shots.ts <outDir> [baseUrl] [--only caller,family] [--dark] [--reduced]
 *
 * Uses the /preview pages (SIMULATED fixture data, no server state) plus the real home page.
 * Writes one PNG per state and one contact sheet per group (sheet-<group>.png).
 * Needs a server that serves the built front end (bun run build && bun server/index.ts).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium, type Browser } from "playwright";

const out = resolve(process.argv[2] ?? "vault/design/shots");
const base = (process.argv[3] && !process.argv[3].startsWith("--") ? process.argv[3] : "http://localhost:3000").replace(/\/$/, "");
const only = (process.argv.find((a) => a.startsWith("--only="))?.slice(7) ?? "").split(",").filter(Boolean);
const dark = process.argv.includes("--dark");
const reduced = process.argv.includes("--reduced");

interface Shot {
  group: string;
  name: string;
  path: string;
  width: number;
  height: number;
  /** wait before the picture, so entry motion has finished */
  settle?: number;
}

const phone = { width: 390, height: 844 };
const shots: Shot[] = [];
const add = (group: string, page: string, states: string[], size: { width: number; height: number }, settle = 900) => {
  for (const s of states) shots.push({ group, name: `${page}-${s}`, path: `/preview/${page}?state=${s}&chrome=0`, ...size, settle });
};

add("home", "home", ["ready", "text_only", "error"], { width: 1440, height: 900 });
add("home-phone", "home", ["ready", "creating"], phone);
// the replay on the home page, held at one picture each: quiet, the claim, asking, cut
for (const [n, frame] of [["claim", 6], ["asking", 8], ["cut", 12]] as const) {
  shots.push({ group: "home", name: `home-replay-${n}`, path: `/preview/home?state=ready&chrome=0&frame=${frame}`, width: 1440, height: 900, settle: 1500 });
  shots.push({ group: "home-phone", name: `home-replay-${n}`, path: `/preview/home?state=ready&chrome=0&frame=${frame}`, ...phone, settle: 1500 });
}
add("caller", "caller", ["idle", "micPrompt", "micDenied", "connecting", "voiceTalking", "voiceOnHold", "voiceRingingThrough", "voiceConnected", "textTalking", "textOnHold", "ended", "error"], phone);
add("family", "family", ["notEnrolled", "readyUnarmed", "ready", "pending", "pendingLastSeconds", "pendingDecidingDeny", "decidedDeny", "decidedConfirm", "decisionTooLate", "offline"], phone);
add("oma", "oma", ["quiet", "quietMessages", "hildeOnCall", "ringing", "inCall", "offline"], phone);
add("stage", "stage", ["idle", "screening_early", "screening_claim", "verifying", "blocked", "ringing_oma", "connected", "no_answer", "message_taken"], { width: 1920, height: 1080 }, 1400);
add("stage-laptop", "stage", ["idle", "verifying", "blocked"], { width: 1280, height: 720 }, 1400);
add("sandbox", "sandbox", ["idle", "screening_claim", "verifying", "blocked"], { width: 1440, height: 900 }, 1200);
add("sandbox-phone", "sandbox", ["idle", "verifying", "blocked"], phone, 1200);
add("owner", "owner", ["login", "login_error", "console", "console_invite"], { width: 1440, height: 900 });
add("owner-phone", "owner", ["login", "console_invite"], phone);
shots.push({ group: "evidence", name: "evidence", path: "/evidence", width: 1440, height: 900, settle: 900 });
shots.push({ group: "evidence", name: "evidence-phone", path: "/evidence", ...phone, settle: 900 });
shots.push({ group: "live", name: "home-live", path: "/", width: 1440, height: 900, settle: 1500 });
shots.push({ group: "live", name: "home-live-phone", path: "/", ...phone, settle: 1500 });

async function sheet(browser: Browser, group: string, files: { name: string; file: string; width: number; height: number }[]) {
  const cell = files[0]!.width > 800 ? 640 : 260;
  const html = `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;padding:16px;background:#6b6b70;font:12px -apple-system,system-ui,sans-serif;color:#fff}
    .g{display:flex;flex-wrap:wrap;gap:14px}
    figure{margin:0;width:${cell}px}
    img{width:${cell}px;display:block;background:#000}
    figcaption{padding:4px 0 0}
  </style><div class="g">${files
    .map((f) => `<figure><img src="file://${f.file}"><figcaption>${f.name}</figcaption></figure>`)
    .join("")}</div>`;
  const tmp = join(out, `.sheet-${group}.html`);
  writeFileSync(tmp, html);
  const page = await browser.newPage({ viewport: { width: cell > 300 ? 1340 : 1400, height: 800 } });
  await page.goto(`file://${tmp}`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(out, `sheet-${group}.png`), fullPage: true });
  await page.close();
}

mkdirSync(out, { recursive: true });
// Playwright's own browser if it is downloaded, else the installed Chrome
const browser = await chromium.launch().catch(() => chromium.launch({ channel: "chrome" }));
const groups = new Map<string, { name: string; file: string; width: number; height: number }[]>();
let failed = 0;
for (const s of shots) {
  if (only.length && !only.includes(s.group)) continue;
  const ctx = await browser.newContext({
    viewport: { width: s.width, height: s.height },
    deviceScaleFactor: s.width > 800 ? 1 : 2,
    colorScheme: dark ? "dark" : "light",
    reducedMotion: reduced ? "reduce" : "no-preference",
  });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    await page.goto(base + s.path, { waitUntil: "networkidle", timeout: 15000 });
    await page.waitForTimeout(s.settle ?? 900);
    const file = join(out, `${s.name}${s.width > 800 ? `-${s.width}` : ""}.png`);
    await page.screenshot({ path: file });
    const list = groups.get(s.group) ?? [];
    list.push({ name: s.name, file, width: s.width, height: s.height });
    groups.set(s.group, list);
    if (errors.length) console.log(`  page error in ${s.name}: ${errors[0]}`);
  } catch (e) {
    failed++;
    console.log(`  FAILED ${s.name}: ${e instanceof Error ? e.message.split("\n")[0] : e}`);
  }
  await ctx.close();
}
for (const [g, files] of groups) await sheet(browser, g, files);
await browser.close();
console.log(`${[...groups.values()].reduce((n, l) => n + l.length, 0)} screenshots in ${out}, ${groups.size} contact sheets, ${failed} failed`);
