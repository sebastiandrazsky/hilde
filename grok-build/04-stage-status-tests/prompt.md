You are working in the repository of "Hilde", a hackathon project (TypeScript, Bun 1.4 for tests). Hilde is an AI that answers unknown calls for an older person and asks the real relative before a call that asks for money can reach her.

Your task: write unit tests for the module that turns a server snapshot into what the stage screen shows.

## Read these three files first, nothing else

- `web/src/screens/stage/status.ts`: the module under test. Pure functions, no browser APIs.
- `shared/protocol.ts`: the types (`StageView`, `CallView`, `VerificationView`, `TimelineStep`).
- `web/src/fixtures/stage.ts`: ready-made snapshots. `buildStageFixtures()` returns one `StageView` per named state: `idle`, `screening_early`, `screening_claim`, `verifying`, `blocked`, `ringing_oma`, `connected`, `no_answer`, `message_taken`, `text_mode_scripted`.

## File you own (create exactly this one, touch nothing else)

- `tests/stage-status.test.ts`, run with `bun test tests/stage-status.test.ts`

Import with relative paths, for example `import { stageStatus } from "../web/src/screens/stage/status";`. Use `import { describe, expect, test } from "bun:test";`. Do not edit any other file. Do not add dependencies. Do not run git.

## What the tests must pin down

1. For every fixture state: `stageStatus(view).cord` (one of `parked`, `loose`, `hold`, `plugged`, `dropped`) and the full `statusSentence(view)` string. Read the expected values from the code, then write them as literal strings in the tests, so a later change to the wording or the mapping fails a test.
2. The security-relevant picture: in `verifying` the cord is `hold` (the caller is not connected to the protected phone); in `blocked` and `no_answer` the cord is `dropped` and the sentence says the phone never rang or that silence is never a yes; only `ringing_oma` and `connected` give `plugged`.
3. `shownCall`: the active call wins over the last call; with neither it returns null.
4. `currentVerification`: build a call with several verifications (use a fixture call and spread it) and check which one is returned, including a `superseded` one followed by a `pending` one.
5. `proofParts` and `proofLine`: with a proof (key fingerprint shortened to 4 characters, bound to the call's short id) and without one.
6. `visibleSteps`: fewer steps than `max`, exactly `max`, more than `max` (the newest stay, `earlier` counts the rest).
7. `signalKinds`: each kind once, in order of first appearance.
8. `splitSentence`: one sentence, two sentences, three sentences, a string without a full stop.
9. `bareUrl` and `shortKey`.

## Rules

- Do not change `status.ts`. If a behaviour looks wrong to you, still write the test for what the code does today and list it at the end of your final message under the heading `DOUBTS`, one line each with the function name and why.
- No snapshot files, no mocks. Plain `expect(...).toBe(...)` / `toEqual(...)`.
- Run the tests. Fix the test file until `bun test tests/stage-status.test.ts` passes. Then stop.
- Keep your reasoning short. Final message: the number of tests, the command you ran with its last line of output, then `DOUBTS` (or `DOUBTS: none`).
