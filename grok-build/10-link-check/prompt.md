You are working in the repository of "Hilde", a hackathon project (TypeScript, Bun 1.4). Judges open the site and the README from a signed-out browser and follow the links. A reviewer asked that every link be checked before the project is submitted. Your task is the tool that does it.

## Read first (only these)

- `README.md`, `vault/Submission.md`, `vault/Rehearsal.md`: hand-written markdown with links into this repository, anchors in the README and a few external addresses.
- `web/src/lib/links.ts`: the addresses the web pages use (`REPO_URL`, `MINISTRY_SOURCE_URL`, `SOURCES_URL`, `VIDEO_URL`).
- `web/src/generated/evidence.json`: generated. Every property named `file` in it (at any depth) is a path in this repository that the Evidence page links to.
- `scripts/check-claims.ts`: only to see how an existing check script of this project is laid out (pure functions, a small CLI at the end, one line per finding, a summary line, exit code).

## Files you own (create exactly these, touch nothing else)

1. `scripts/check-links.ts`
2. `tests/check-links.test.ts`, run with `bun test tests/check-links.test.ts`

Do not edit any other file. Do not add dependencies. Do not run git.

## `scripts/check-links.ts`

Export pure functions and run a CLI when the file is executed directly.

```ts
export interface Link { file: string; line: number; url: string }
export type Kind = "repo-file" | "readme-anchor" | "external" | "skip";
export interface Checked extends Link { kind: Kind; ok: boolean; detail: string }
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

/** Markdown: `[text](target)` and bare `https://...` addresses. Lines inside fenced code blocks are skipped. */
export function linksInMarkdown(file: string, text: string): Link[];
/** Every string value of a property named "file", at any depth. Line is 0. */
export function filesInJson(file: string, json: unknown): Link[];
/** GitHub's heading anchor: lower case; drop everything that is not a letter, a digit, a space or a hyphen; spaces become hyphens. */
export function slug(heading: string): string;
/** The anchors of all markdown headings (`#` to `######`) outside code fences. */
export function anchorsOf(markdown: string): Set<string>;
/** Decide what a link points at. */
export function classify(link: Link, repoUrl: string): { kind: Kind; path?: string; anchor?: string };
export async function check(links: Link[], deps: Deps): Promise<Checked[]>;
```

Rules for `classify`:

- `mailto:`, `tel:` and an empty target: `skip`.
- A target that starts with `#`: `readme-anchor` when the link is in `README.md`; in any other file it is `skip`.
- `repoUrl` followed by `#name`: `readme-anchor`.
- `repoUrl` followed by `/blob/main/<path>` or `/tree/main/<path>` (an optional `#...` after the path is ignored): `repo-file` with that path.
- `repoUrl` alone (with or without a trailing slash): `external`.
- Any other `http://` or `https://` address: `external`.
- Anything else is a relative path: `repo-file`. It is relative to the folder of the file the link is in (`vault/Submission.md` linking `../README.md` means `README.md`). Strip a `#...` and a `?...` suffix. A link to a folder counts as existing when the folder exists.
- A path inside a markdown link may be wrapped in backticks in the link text; that does not matter, only the target does.

Rules for `check`:

- `repo-file`: ok when `deps.exists(path)`. Detail: the path.
- `readme-anchor`: ok when `deps.readmeAnchors.has(anchor)`. Detail: the anchor.
- `external`: when `deps.offline`, ok is true and detail is `not checked (offline)`. Otherwise call `deps.status(url)` once per distinct address (several links to one address share the result); ok when the status is 200 to 399. Detail: `HTTP <status>` or `unreachable`.
- `skip`: ok, detail `skipped`.

CLI: `bun scripts/check-links.ts [--offline]`

- Checks `README.md`, `vault/Submission.md`, `vault/Rehearsal.md`, the `file` paths of `web/src/generated/evidence.json`, and the constants of `web/src/lib/links.ts` (import them; a constant that is `null` or an empty string is left out).
- `status` uses `fetch` with method GET, `redirect: "follow"`, a timeout of 8 seconds and the header `User-Agent: hilde-link-check`. Any thrown error counts as status 0. At most 4 requests at a time.
- Output: one line per link that is not ok (`MISSING`, `NO ANCHOR`, or `HTTP <status>`/`UNREACHABLE`, then `file:line` and the target), then a summary line `LINKS: <n> checked, <m> wrong, <k> external not checked`. With `--verbose` also one `OK` line per good link.
- Exit code 1 when anything is wrong, else 0.

## Tests

No network and no disk in the tests: build `Deps` by hand. Cover: a markdown link and a bare address on one line; a link inside a code fence (ignored); `slug` for a heading with punctuation and capitals ("Why a caller cannot talk her round" and "Grok Build"); `anchorsOf` ignoring a `#` line inside a code fence; each branch of `classify`, including a relative link from `vault/`; `filesInJson` on a nested object with two `file` properties; `check` with a missing file, a missing anchor, an external address answering 404, one answering 200 that is linked twice (one call to `status`), and offline mode (no call to `status`).

## Finish

Run and fix until these pass:
1. `bun test tests/check-links.test.ts`
2. `bunx tsc --noEmit -p tsconfig.json`
3. `bun scripts/check-links.ts --offline` (it may exit 1: that is a finding about the documents, not a bug in your tool. Do not change the documents. Report what it printed.)

Keep your reasoning short. Final message: the three commands with their last lines of output, the full list of links that were not ok, then `DOUBTS` or `DOUBTS: none`.
