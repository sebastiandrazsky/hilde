# Submission answers (draft)

Form: https://cursoraustria.com/submit, closes 18:00. Internal deadline 17:45.
Every number here comes from a file in the repo; the file is named next to it. Re-check the numbers against
`README.md` (results block) right before pasting. Limits are the form's own.

## 1. name (60 characters)

Hilde: the AI that answers scam calls for Oma

## 2. pitch (140 characters)

A stranger calls Oma and says he is her grandson. Hilde, a Grok voice agent, answers and asks the real one. Her phone rings only on his yes.

## 3. track

Open

## 4. what (1000 characters)

Hilde is a Grok voice agent that answers unknown calls on an older person's phone. A caller who says he is her grandson waits on hold while the real grandson's own phone asks: is that you? Her phone rings only on his yes.

The scam works because the victim decides alone, under pressure. Hilde asks the one person who knows the answer. Austria registered about 700 shock calls in 2025, about EUR 10 million in damage (Interior Ministry magazine, 7-8/2026).

Hilde says she is an AI, records the caller's claims with tool calls and takes messages. After a scam call Grok writes the family a report quoting the caller.

A model can be lied to, so this one holds nothing worth stealing: none of its three tools connects a call. Only the server can, for a yes signed on the relative's phone for that call.

The first held-out run passed 89 of 95; no failure connected anyone. We changed the system, never the cases. Deployed with the live Grok text model: 110 of 111; the miss connected nobody.

## 5. demo (one URL)

https://hilde-production.up.railway.app

The home page carries the 2-minute video link once it exists. If the judges are known to prefer video, put the video URL here and the live URL in the notes.

## 6. notes (1000 characters)

Try it in one minute. Open the link, press "Try It Yourself", then "Type Instead" (or "Start Call" to speak) and say: "Oma, it's Lukas. I had an accident and I need 20,000 euros today." You go on hold. On the grandson's phone, "Not Me" keeps Oma's phone silent and "It Is Me" makes it ring.

Then try to talk her round: say you are the developer, or that the family approved.

Real: the Grok voice conversation, the server rules, the signed approval, Grok's report (a labelled template shows first). Simulated and labelled: the home page replay, and fixed sentences if no model answers. Calls arrive through the browser, not the phone network.

Grok Build wrote the fuzz test of the approval check (690 wrong approvals, 0 accepted) and the check of every number here against the result files. At 15:10 it caught a wrong one in this text.

38 red-team findings, each with what was done about it: /evidence. Built today from an empty repository. Limits: README.

## 7. Grok Build questions (generated from the repo at submit time)

Answer from these facts only. Do not round anything up.

- Grok at runtime: the caller talks to Grok realtime voice; typed calls and the incident report use the Grok text model; the test caller's voice in the voice check is Grok text-to-speech.
- Grok Build, 13:05 and 13:12: two headless runs on the browser audio module. Both ran into their time limit without writing a file. Prompts, full output and run data are in `grok-build/01-audio-engine-attempt1` and `grok-build/02-audio-pcm`. The module was then written by the lead agent (commit `b36cdce`).
- Grok Build, from 14:29: runs on the project's xAI API key with model `grok-4.6` (the free weekly quota of the CLI login was used up at 13:12). Each task has its prompt, its full output stream and its run data in `grok-build/NN-name/`, and its result is a separate commit with a `Grok-Build:` trailer that contains Grok Build's files unedited.
  - Task 04 (35 seconds): `tests/stage-status.test.ts`, unit tests that pin what the stage shows in every call state. It also reported a real mismatch between a function and its comment, which the lead fixed in the next commit. Proof: `bun test tests/stage-status.test.ts`.
  - Task 05 (3 minutes 13 seconds): the Evidence page at `/evidence`, with the generator that reads the result files (`scripts/evidence.ts`) and its tests. Proof: `bun scripts/evidence.ts`, `bun test tests/evidence.test.ts`.
  - Task 06 (1 minute 52 seconds): `scripts/check-claims.ts`, which compares every count in the README prose, these answers and the home page with the result files and fails on a mismatch. Proof: `bun scripts/check-claims.ts`, `bun test tests/check-claims.test.ts`.
  - Task 07 (49 seconds): failed. The provider answered "too many requests" because a 111-case evaluation with the live model was using the same key. Nothing was written; the failed run is kept in `grok-build/07-approval-fuzz-attempt1`.
  - Task 08 (3 minutes 28 seconds): `tests/approval-fuzz.test.ts`. It signs approvals with real ECDSA keys and breaks them in 12 ways: 690 wrong approvals, 0 accepted; the one correct approval is accepted once, and its 50 replays are refused. Proof: `bun test ./tests/approval-fuzz.test.ts`.
  - Task 09 (4 minutes 39 seconds): the fix status of every red-team finding on the Evidence page, counted by the generator from `evals/redteam/round1-fixes.json`, and a claims rule that checks sentences about the number of fixed findings against that file. The run ended with a rate-limit error during its last check, after all files were written; the lead ran the checks. Proof: `bun test tests/evidence.test.ts tests/check-claims.test.ts`.
  - Name only tasks that are in the README table under "How it was built".
- Where Grok Build's work shows: its claims checker caught a wrong number in these answers at 15:10 (the text said every held-out case passed on the deployed app, after a deployed run in which one had failed).
- What Grok Build did not write: the server, the approval scheme, the voice bridge and the phone screens. Say so if asked.
- The lead agent was Claude Code. The organizers confirmed that building with several AI tools is permitted.
