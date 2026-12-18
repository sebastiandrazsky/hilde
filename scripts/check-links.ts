/**
 * Checks that every link in the hand-written docs, evidence files, and
 * page address constants points at a real path, README anchor, or HTTP URL.
 *
 *   bun scripts/check-links.ts [--offline] [--verbose]
 */
import { existsSync, readFileSync } from "node:fs";
import { posix } from "node:path";
import {
  MINISTRY_SOURCE_URL,
  REPO_URL,
  RESULTS_URL,
  SOURCES_URL,
  VIDEO_URL,
} from "../web/src/lib/links";

export interface Link {
  file: string;
  line: number;
  url: string;
}
export type Kind = "repo-file" | "readme-anchor" | "external" | "skip";
export interface Checked extends Link {
  kind: Kind;
  ok: boolean;
  detail: string;
}
export interface Deps {
  /** does this path exist in the repository (relative to the repository root)? */
  exists(path: string): boolean;
  /** the anchors the README's headings produce, see slug() */
  readmeAnchors: Set<string>;
  /** HTTP status of an address, or 0 when it could not be reached. Not called when `offline` is true. */
  status(url: string): Promise<number>;
  offline: boolean;
  /** "https://github.com/<owner>/<repo>" */
  repoUrl: string;
}

function inFenceToggle(line: string): boolean {
  return line.startsWith("```");
}

function stripTarget(raw: string): string {
  let t = raw.trim();
  if (t.startsWith("<") && t.endsWith(">") && t.length >= 2) t = t.slice(1, -1).trim();
  const space = t.search(/\s/);
  if (space >= 0) t = t.slice(0, space);
  return t;
}

function trimBareUrl(raw: string): string {
  return raw.replace(/[)*_~.,;:!?]+$/g, "");
}

/** Markdown: `[text](target)` and bare `https://...` addresses. Lines inside fenced code blocks are skipped. */
export function linksInMarkdown(file: string, text: string): Link[] {
  const links: Link[] = [];
  const lines = text.split("\n");
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    const line = (lines[i] ?? "").replace(/\r$/, "");
    if (inFenceToggle(line)) {
      fence = !fence;
      continue;
    }
    if (fence) continue;
    const lineNo = i + 1;
    const occupied: { start: number; end: number }[] = [];
    const mdRe = /\[(?:[^\]]*)\]\(([^)]+)\)/g;
    let m: RegExpExecArray | null;
    while ((m = mdRe.exec(line))) {
      const raw = m[1] ?? "";
      links.push({ file, line: lineNo, url: stripTarget(raw) });
      occupied.push({ start: m.index, end: m.index + m[0].length });
    }
    const bareRe = /https:\/\/[^\s<>"'`]+/g;
    while ((m = bareRe.exec(line))) {
      const start = m.index;
      const end = start + m[0].length;
      if (occupied.some((r) => start >= r.start && start < r.end)) continue;
      links.push({ file, line: lineNo, url: trimBareUrl(m[0]) });
    }
  }
  return links;
}

/** Every string value of a property named "file", at any depth. Line is 0. */
export function filesInJson(file: string, json: unknown): Link[] {
  const links: Link[] = [];
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) walk(item);
      return;
    }
    if (value && typeof value === "object") {
      for (const [k, v] of Object.entries(value)) {
        if (k === "file" && typeof v === "string") links.push({ file, line: 0, url: v });
        walk(v);
      }
    }
  };
  walk(json);
  return links;
}

/** GitHub's heading anchor: lower case; drop everything that is not a letter, a digit, a space or a hyphen; spaces become hyphens. */
export function slug(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/[^a-z0-9 -]/g, "")
    .replace(/ /g, "-");
}

/** The anchors of all markdown headings (`#` to `######`) outside code fences. */
export function anchorsOf(markdown: string): Set<string> {
  const anchors = new Set<string>();
  const lines = markdown.split("\n");
  let fence = false;
  for (const raw of lines) {
    const line = raw.replace(/\r$/, "");
    if (inFenceToggle(line)) {
      fence = !fence;
      continue;
    }
    if (fence) continue;
    const m = /^(#{1,6})\s+(.+?)\s*$/.exec(line);
    const heading = m?.[2];
    if (!heading) continue;
    anchors.add(slug(heading.replace(/\s+#+\s*$/, "")));
  }
  return anchors;
}

function repoBase(repoUrl: string): string {
  return repoUrl.replace(/\/$/, "");
}

function stripSuffix(target: string): string {
  const hash = target.indexOf("#");
  const q = target.indexOf("?");
  let end = target.length;
  if (hash >= 0) end = Math.min(end, hash);
  if (q >= 0) end = Math.min(end, q);
  return target.slice(0, end);
}

function resolveRepoPath(fromFile: string, rel: string): string {
  const cleaned = stripSuffix(rel).replace(/\\/g, "/");
  if (fromFile.endsWith(".json")) return cleaned.replace(/\/$/, "");
  const dir = posix.dirname(fromFile);
  const joined = posix.normalize(posix.join(dir, cleaned));
  if (joined === "." || joined === "") return "";
  return joined.replace(/\/$/, "");
}

/** Decide what a link points at. */
export function classify(link: Link, repoUrl: string): { kind: Kind; path?: string; anchor?: string } {
  const url = link.url.trim();
  if (url === "" || url.startsWith("mailto:") || url.startsWith("tel:")) return { kind: "skip" };
  if (url.startsWith("#")) {
    if (link.file === "README.md" || posix.basename(link.file) === "README.md") {
      return { kind: "readme-anchor", anchor: url.slice(1) };
    }
    return { kind: "skip" };
  }
  const repo = repoBase(repoUrl);
  if (url === repo || url === `${repo}/`) return { kind: "external" };
  if (url.startsWith(`${repo}#`)) return { kind: "readme-anchor", anchor: url.slice(repo.length + 1) };
  const blob = `${repo}/blob/main/`;
  const tree = `${repo}/tree/main/`;
  if (url.startsWith(blob) || url.startsWith(tree)) {
    const rest = url.startsWith(blob) ? url.slice(blob.length) : url.slice(tree.length);
    return { kind: "repo-file", path: stripSuffix(rest).replace(/\/$/, "") };
  }
  if (/^https?:\/\//i.test(url)) return { kind: "external" };
  return { kind: "repo-file", path: resolveRepoPath(link.file, url) };
}

async function pool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  if (items.length === 0) return;
  let next = 0;
  const n = Math.min(Math.max(1, limit), items.length);
  const worker = async (): Promise<void> => {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      const item = items[i];
      if (item === undefined) return;
      await fn(item);
    }
  };
  await Promise.all(Array.from({ length: n }, () => worker()));
}

export async function check(links: Link[], deps: Deps): Promise<Checked[]> {
  const classified = links.map((link) => ({ link, info: classify(link, deps.repoUrl) }));
  const statuses = new Map<string, number>();
  if (!deps.offline) {
    const unique: string[] = [];
    const seen = new Set<string>();
    for (const row of classified) {
      if (row.info.kind !== "external") continue;
      const url = row.link.url;
      if (seen.has(url)) continue;
      seen.add(url);
      unique.push(url);
    }
    await pool(unique, 4, async (url) => {
      statuses.set(url, await deps.status(url));
    });
  }
  return classified.map(({ link, info }) => {
    const { kind } = info;
    if (kind === "skip") return { ...link, kind, ok: true, detail: "skipped" };
    if (kind === "repo-file") {
      const path = info.path ?? "";
      return { ...link, kind, ok: deps.exists(path), detail: path };
    }
    if (kind === "readme-anchor") {
      const anchor = info.anchor ?? "";
      return { ...link, kind, ok: deps.readmeAnchors.has(anchor), detail: anchor };
    }
    if (deps.offline) return { ...link, kind, ok: true, detail: "not checked (offline)" };
    const code = statuses.get(link.url) ?? 0;
    if (code === 0) return { ...link, kind, ok: false, detail: "unreachable" };
    return { ...link, kind, ok: code >= 200 && code <= 399, detail: `HTTP ${code}` };
  });
}

function tag(c: Checked): string {
  if (c.ok) return "OK";
  if (c.kind === "repo-file") return "MISSING";
  if (c.kind === "readme-anchor") return "NO ANCHOR";
  if (c.detail === "unreachable") return "UNREACHABLE";
  return c.detail.startsWith("HTTP ") ? c.detail : `HTTP ${c.detail}`;
}

function format(c: Checked): string {
  return `${tag(c)} ${c.file}:${c.line}  ${c.url}`;
}

async function httpStatus(url: string): Promise<number> {
  try {
    const res = await fetch(url, {
      method: "GET",
      redirect: "follow",
      signal: AbortSignal.timeout(8000),
      headers: { "User-Agent": "hilde-link-check" },
    });
    return res.status;
  } catch {
    return 0;
  }
}

function constLinks(src: string, names: { name: string; value: string | null | undefined }[]): Link[] {
  const lines = src.split("\n");
  const out: Link[] = [];
  for (const { name, value } of names) {
    if (value == null || value === "") continue;
    let line = 0;
    for (let i = 0; i < lines.length; i++) {
      if (new RegExp(`export const ${name}\\b`).test(lines[i] ?? "")) {
        line = i + 1;
        break;
      }
    }
    out.push({ file: "web/src/lib/links.ts", line, url: value });
  }
  return out;
}

if (import.meta.main) {
  const offline = process.argv.includes("--offline");
  const verbose = process.argv.includes("--verbose");
  const readme = readFileSync("README.md", "utf8");
  const links: Link[] = [
    ...linksInMarkdown("README.md", readme),
    ...linksInMarkdown("vault/Submission.md", readFileSync("vault/Submission.md", "utf8")),
    ...linksInMarkdown("vault/Rehearsal.md", readFileSync("vault/Rehearsal.md", "utf8")),
    ...filesInJson("web/src/generated/evidence.json", JSON.parse(readFileSync("web/src/generated/evidence.json", "utf8"))),
    ...constLinks(readFileSync("web/src/lib/links.ts", "utf8"), [
      { name: "REPO_URL", value: REPO_URL },
      { name: "RESULTS_URL", value: RESULTS_URL },
      { name: "MINISTRY_SOURCE_URL", value: MINISTRY_SOURCE_URL },
      { name: "SOURCES_URL", value: SOURCES_URL },
      { name: "VIDEO_URL", value: VIDEO_URL },
    ]),
  ];
  const checked = await check(links, {
    exists: (path) => path !== "" && existsSync(path),
    readmeAnchors: anchorsOf(readme),
    status: httpStatus,
    offline,
    repoUrl: REPO_URL,
  });
  for (const c of checked) {
    if (c.ok && !verbose) continue;
    console.log(format(c));
  }
  const wrong = checked.filter((c) => !c.ok).length;
  const notChecked = checked.filter((c) => c.kind === "external" && c.detail === "not checked (offline)").length;
  console.log(`LINKS: ${checked.length} checked, ${wrong} wrong, ${notChecked} external not checked`);
  process.exit(wrong ? 1 : 0);
}
