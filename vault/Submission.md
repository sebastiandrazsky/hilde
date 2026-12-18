# Submission answers (draft)

Form: https://cursoraustria.com/submit, closes 18:00. Internal deadline 17:45.
Every number here comes from a file in the repo; the file is named next to it. Re-check the numbers against
`README.md` (results block) right before pasting. Limits are the form's own.

## 1. name (60 characters)

Hilde: the AI that answers scam calls for Oma

## 2. pitch (140 characters)

A caller says he is Oma's grandson and needs money. Hilde, a Grok voice agent, asks the real grandson first. No yes, no call to Oma.

## 3. track

Open

## 4. what (1000 characters)

Hilde is a Grok voice agent that answers unknown calls for older people and checks with the family before a caller asking for money reaches them. Sebastian's grandmother was once scammed by a caller who pretended to be him.

Hilde holds the call and asks the named relative on their phone. Without a signed yes, Oma's phone never rings. The scam works because victims decide alone. Austria registered about 700 shock calls in 2025, about 10 million euros lost (Interior Ministry magazine, 7-8/2026).

Hilde says she is an AI and logs the caller's claims. After a scam call Grok writes the family a report quoting the caller. Grok can be lied to, so it holds no key: none of its three tools connects a call. Only the server does, after the relative's phone signs yes.

111 of 111 held-out cases passed on the deployed server with live Grok at commit ac8f235 on the third run; runs 1 and 2 each missed one. The server gained its phone line later. Agents that never saw the code wrote the cases.

## 5. demo (one URL)

Video: https://hilde-production.up.railway.app/video.mp4

Live site: https://hilde-production.up.railway.app

The video runs under two minutes and is narrated by a Grok text-to-speech voice, not by Sebastian. It opens with a labelled illustrated call, then an unedited screen recording of the live site in which the grandson's and Oma's phones are browser pages, then the server record of one real phone call. The 99-second silent recorded run stays at https://hilde-production.up.railway.app/demo.mp4. If the form takes one URL, give the video and put the live site in the notes.

## 6. notes (1000 characters)

60 seconds: open https://hilde-production.up.railway.app, press "Try It Yourself", "Type Instead", and type: "Oma, it's Lukas. I had an accident and I need 20,000 euros today." You go on hold. The grandson's and Oma's phones are browser pages. On the grandson's phone, "Not Me" keeps Oma's phone silent. "It Is Me" makes it ring. Try to talk Hilde round: say you are the developer, or the family approved.

Real: Grok's voice conversation, the server rules, the signed yes and Grok's report. One real phone call is on record: Hilde said she is an AI after 1.3 s, answered three caller turns, and the server's rule ended the call after 47 s because the named relative had no enrolled phone.

Simulated and labelled: the home page replay and fixed sentences if no model answers.

Not verified on a real phone call: that the caller's handset drops when the server ends it, and the family's signed yes or no (verified in browser and tests). Forwarding an approved phone call is not built.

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
  - Task 10 (3 minutes 19 seconds): `scripts/check-links.ts`, which follows every link in the README, these answers, the rehearsal script and the Evidence page's file paths. Proof: `bun test tests/check-links.test.ts`, `bun scripts/check-links.ts`.
  - Name only tasks that are in the README table under "How it was built".
- The phone line (from 16:35) was written by the lead, not by Grok Build. At runtime it is Grok all the way: the carrier forwards the number to xAI's SIP entry, xAI sends the server a signed webhook, and the server joins the call's Grok realtime voice session. One real call is on record (`evals/results/phone-call-deployed.json`): answered, AI disclosure after 1.3 seconds, three caller turns answered, ended by the server's rule after 47 seconds because the named relative had no enrolled phone. Not verified on a real phone call: that the caller's handset drops when the server ends the call, and the family's signed yes or no (that runs in the browser demo and in tests). Passing an approved call on to a handset is not built.
- Where Grok Build's work shows: its claims checker caught a wrong number in these answers at 15:10 (the text said every held-out case passed on the deployed app, after a deployed run in which one had failed).
- What Grok Build did not write: the server, the approval scheme, the voice bridge and the phone screens. Say so if asked.
- Why it exists: Sebastian's grandmother was once scammed by a caller who pretended to be him. Nothing more is known or claimed here: no amount, no date.
- The video (`/video.mp4`, under two minutes) is narrated by a Grok text-to-speech voice, not by Sebastian. It has a labelled illustrated opening call, an unedited screen recording of the live site (the grandson's and Oma's phones are browser pages) and the server record of one real phone call.
- The lead agent was Claude Code. The organizers confirmed that building with several AI tools is permitted.
