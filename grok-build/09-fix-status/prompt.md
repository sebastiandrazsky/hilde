You are working in the repository of "Hilde", a hackathon project (TypeScript, Bun 1.4, React 19). Earlier today you wrote the Evidence page (`/evidence`), its generator and the claims checker. A red-team round found 38 issues. The fixes are in, and a new file records what was done about each finding. Your task: show that on the Evidence page and let the claims checker verify it.

## Read first (only these)

- `evals/redteam/round1-fixes.json`: NEW. `totals` (`findings`, `fixed`, `partly_fixed`, `documented_only`), `bySeverity`, `checksAfter`, and `fixes[]` with `id`, `severity`, `title`, `status` (`fixed` | `partly_fixed` | `documented_only`), `change`, `files`, `verifiedHow`.
- `evals/redteam/round1.json`: the findings themselves (you already read it in `scripts/evidence.ts`).
- `scripts/evidence.ts`, `tests/evidence.test.ts`: your generator and its tests.
- `web/src/screens/Evidence.tsx`, `web/src/screens/Evidence.css`: your page. Keep its look exactly: plain text on the dark page, no cards, no badges, no pills, no uppercase labels, no new colours. The only colour signals in this product are `var(--danger)`, `var(--ask)` and `var(--safe)`, and they are used for small dots or single words, never for filled shapes.
- `scripts/check-claims.ts`, `tests/check-claims.test.ts`: your claims checker and its tests.

## Files you own (edit exactly these, touch nothing else)

- `scripts/evidence.ts`
- `tests/evidence.test.ts`
- `web/src/generated/evidence.json` (only by running `bun scripts/evidence.ts`)
- `web/src/screens/Evidence.tsx`
- `web/src/screens/Evidence.css`
- `scripts/check-claims.ts`
- `tests/check-claims.test.ts`

Do not edit any other file. Do not add dependencies. Do not run git. No network.

## What to build

1. Generator. `buildEvidence` gains `redteam.fixes`: `null` when `evals/redteam/round1-fixes.json` does not exist, otherwise `{ total, fixed, partlyFixed, documentedOnly, bySeverity, file }` computed by counting `fixes[]` yourself (do not trust the `totals` block; if your count differs from it, throw an error that says so). Each finding in the page data gains `status` (`fixed` | `partly_fixed` | `documented_only` | `open` when the fixes file has no entry for it) and `change` (the one-sentence change, or an empty string).
2. Page. In the red-team section, under the existing numbers, one sentence built from the data, for example: "After the fixes: 25 fixed, 9 partly fixed, 4 stated as limits." Use the real counts, and leave a part out when its count is zero. In the list of findings, each finding shows its status as one plain word or two after the title ("fixed", "partly fixed", "stated as a limit", "open"), in the secondary text colour, and the `change` sentence beneath it in the tertiary text colour when there is one. Findings stay in their current order. If `redteam.fixes` is null the page looks as it does now.
3. Claims checker. Add one rule, `redteam-fixed`: in a sentence that mentions fixes of red-team findings, the counts must match `redteam.fixes`. It must catch at least these forms: "25 fixed", "25 are fixed", "25 were fixed", "9 partly fixed", "4 stated as limits", "4 documented". A sentence qualifies only if it or the sentence before it contains "red team", "red-team" or "findings". When `redteam.fixes` is null and such a claim appears, report it as unverifiable (same treatment as your other rules give a missing file).
4. Tests. Extend both test files: the generator's counts for the real files, the thrown error when totals disagree (use a temporary directory, as your existing tests do), the `open` status, the new rule with a right and a wrong sentence, and the null case.

5. Page, from an independent review of the rendered page (amended at 15:10, before the run). All text comes from the data, no number is typed in by hand:
   - The red-team section opens with what held, then what was found. First sentence: "N attacks held." (the count of attacks the red team tried that did not get through, already in your data). Then "N findings, N confirmed on review." Then the sentence about the fixes from point 2. A reader who stops after one line must not conclude that 38 holes are open.
   - The summary of the collapsed list reads "27medium and low findings" on screen: the number and the words touch. Give them a normal space, and give the summary a visible sign that it opens (the browser's own marker or a chevron drawn in CSS, no icon package).
   - The page's navigation (`.ev-nav`) gains a first link "Try It Yourself" to `/`, before "Source". Every link in the navigation and in the file lists has a pointer target at least 44px high.
   - The browser tab says "Evidence · Hilde" while this page is shown (set `document.title` in an effect and restore the old title on unmount).
   - In the voice-call section the time until Hilde's first word says what it was measured from, for example "751 ms after the caller stopped speaking", only if the data says so; do not claim a reference point the result file does not state. If it does not state one, leave the sentence as it is.
   - The three or four counts that carry the page (held-out cases passed, attacks held, findings fixed) may be set one step larger than body text with the existing type classes (`hl-title-2`, `hl-num`). No new sizes, no boxes.

## Finish

Run and fix until all pass:
1. `bun scripts/evidence.ts`
2. `bun test tests/evidence.test.ts tests/check-claims.test.ts`
3. `bunx tsc --noEmit -p tsconfig.json`
4. `bun scripts/check-claims.ts`

Keep your reasoning short. Final message: the four commands with their last lines of output, the sentence the page will show, then `DOUBTS` (or `DOUBTS: none`).
