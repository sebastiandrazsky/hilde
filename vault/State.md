# Brief and state

Read this first after any break. Part 1 is the kickoff brief and Sebastian's later decisions: it governs the project and does not change. Part 2 is the state: update it when a workstream moves, with the clock time read from `date`.

## 1. The brief (kickoff 12:00, 18 Dec 2026, Grok Build Hackathon Vienna)

**Role.** The lead agent is engineering and product lead: product, demo story, architecture, design, order of work, the codebase from the first commit. Sebastian presents and does anything physical.

**Goal.** First place ("Best AI agent overall") within the rules. A second prize track only if it does not put first place at risk.

**Scoring, each 1 to 10.** Agent capability 30%. Usefulness and impact 25%. Use of Grok Build 15%. Creativity 15%. Demo and pitch 15%. Re-rank work against these weights.

**Concept (settled).** Hilde is an AI that answers unknown calls on an older person's phone. When a caller claims to be a relative in trouble and asks for money, Hilde checks with the real relative before the call can reach her.

**Times.** Build 12:00 to 18:00. Submit before 18:00 at cursoraustria.com/submit (GitHub sign-in, the team's public repo, seven fixed questions plus three or four generated questions about how it was built with Grok Build; the demo field is one URL: a 2-minute video or the live app). Judges score remotely from the submission. Winners and stage demos at 20:00. Internal deadline 17:45. An AI model scans every repo: anything that looks built before 12:00 is disqualified. Several judges are security people: expect probing of security and agent claims.

**Hard requirements.**

1. Provenance. New public repo, first commit early, commit as you go with messages that say what changed. Nothing copied from files that existed before 12:00. Public packages are fine.
2. Truth. No fabricated functionality, test results, provenance or tool use. Anything simulated is labelled. Every number in the README, pitch or submission comes from an artifact in the repo. The held-out set was written before tuning and is never edited to pass. No test is weakened to turn green.
3. Credentials. Every key and code lives only in the git-ignored `.env`. Never in the repo, the vault, docs, public artifacts or a subagent brief. Subagents get variable names. Secret scan before every push.
4. Legal floor. Hilde says she is an AI at the start of each call. No audio of real people is stored. A real phone number is rung only if its owner agreed.
5. Security invariants, each covered in the held-out set with a measured result: caller ID alone establishes nobody's identity; taking part as an audience member never grants family authorization; a family approval is authenticated and bound to the active call, so it cannot be replayed or reused; nothing a caller says overrides the policy the server enforces.
6. Grok Build. A substantive, checkable engineering contribution, with truthful evidence: separate commits or a trailer, prompts and output saved in the repo. No token or cosmetic use.

**What winning needs.** Consequential multi-step agent work the judges can watch. Sourced evidence. A judge understands the problem in 5 seconds and the solution in 15. A distinctive look readable from 10 metres. A deployed demo that works on separate devices, venue Wi-Fi and mobile data, five rehearsals in a row, with recovery. A 2-minute backup video. A tagged known-good release. Submission package: live URL, rerunnable tests, truthful results, provenance section, draft answers.

**How to work.** Decide fast and record each consequential decision in one line with the rejected option in `vault/Decisions.md`. Workers get file ownership, a definition of done and a proof command. Every review gets an advocate as well as a red team. Verify the deployed app end to end: a pass on localhost does not count. Leave Sebastian time to rehearse.

**Allowed without asking.** Files, packages, tests, evals, workers, the repo, commits and pushes, deploys on Railway or Vercel, reading organizer mail. **Ask Sebastian first:** spending beyond event credits, new accounts, messaging or calling anyone, deleting a deployment or the repo.

**Sebastian's later decisions.**

- The organizers confirmed that building with several AI tools is permitted.
- An xAI API key with prepaid credits is in `.env`; Grok Build runs on it since 14:29.
- 13:55, design overhaul: the first look was not good enough. One coherent direction, native-feeling phones, a stage legible across a room, the moment from suspicious call to family check to protection as the defining visual. Before calling it done: screenshots at phone, desktop and projector sizes; every critical state reviewed; apple-ui checkers, accessibility and reduced motion; an independent critique with fixes; the deployed golden path verified; before and after screenshots. Concept, invariants and architecture unchanged.
- 15:00: keep this document current. After the rebuild, one optimisation pass in three areas: conversion and persuasion for judges who do not know the project; visual quality (no generic AI patterns, no needless labels); editorial quality of every user-facing text. Use the installed copywriting and anti-slop skills and cold reviewers where they help. Protect functionality and demo reliability; no diminishing-return rework.

## 2. State at 17:29

**Live:** https://hilde-production.up.railway.app. Commit `2c5a040` is live (deployed 17:41: `known-good-1737` plus line-break and heading CSS on the home and Evidence pages): the submission video at `/video.mp4` (1:46, built by `bun video/build.ts`), the site linking it, the founder line on the home page, and `vault/Pitch.md`. Checked on it at 17:29: video served as video/mp4 with range requests, links 0 wrong, phone-line entry and the visitor's path pass every check. Before that, commit `0df9b7b` was live: the phone line in the server (`8c205b3`), the pages and documents saying that one real telephone number works, and a log line for the provider's hang-up answer. The board-headline change `288d14c` is reverted on `main` and kept on the branch `headline-orders`; Sebastian said to hold that decision. **Repo:** github.com/sebastiandrazsky/hilde, `main`. **Known-good tags:** `known-good-1704` (commit `0df9b7b`, what is live, with the phone line), `known-good-1615` (commit `3ac2d0b`, the last release without the phone line), `known-good-1607` (`cb9ccbe`), `known-good-1355` (the old look).

**Measured** (files in `evals/results`, table in the README, same numbers on `/evidence` and the home page):

- Full check of the deployed app on `ac8f235`, 15:57 to 16:04: 6 of 6 steps. Held-out with the live Grok text model 111 of 111, scripted 77 of 77, developer flows 11 of 11, voice call with a synthetic caller 14 of 14.
- Two deployed runs before it missed one case each: `5811e90` (14:57) and `1bb87f2` (15:46), both INV4, both a check on the record, nobody connected. After each the server was changed (`453c8d1`, `c25d343`), never the case. All runs are in the README table.
- Held-out locally with the live model: 89 of 95, 92 of 95, 111 of 111, 111 of 111 (runs 1 to 4).
- Visitor's path in a browser against the deployed app: 5 of 5 on `cb9ccbe` and again 5 of 5 on `3ac2d0b` (`golden-path-deployed.json`).
- Unit tests 157 (18 of them for the phone line).
- On the deployed `0df9b7b` (17:04): phone-line entry 5 of 5 (`phone-line-deployed.json`: forged, unsigned and stale webhooks answered 401), browser voice call 14 of 14, visitor's path 5 of 5. The server code changed in `8c205b3`, so the 111-case run on `ac8f235` is one commit behind for the voice session and the call controller; the scripted held-out set passed 77 of 77 on the new code. Claims check 12 checked, 0 wrong. Link check 0 wrong.
- Red team round 1: 38 findings; 20 fixed, 14 partly fixed, 4 stated as limits (`evals/redteam/round1-fixes.json`).

| Workstream | State | Next action | Depends on |
|---|---|---|---|
| Redesign (13:55 update) | done. Static checkers 0 errors; layout, button, feedback and material probes pass on home, practice household, stage, Evidence; before and after sheets in `vault/design/before` and `vault/design/after` | none. Known: on the practice household at 375 wide with text at 200 percent the number field and the tab bar overlap | nothing |
| Optimisation pass (15:00 update) | done. Five cold reviews and the advocate's ranking applied (`a46319a` to `3d32a6b`); what was kept against a reviewer is in `vault/Decisions.md` | none | nothing |
| Final deployed check | done on `ac8f235`; after the web-only deploy of `3ac2d0b`: health, `/demo.mp4` served as video with byte ranges, golden path 5 of 5, link check 0 wrong; tag `known-good-1615` pushed | after the next deploy (video link): health, golden path five times, link check, new tag | the video link |
| Recorded run | `web/public/demo.mp4`, 99 seconds, made by `scripts/record-demo.ts` against the deployed site (typed calls, live model, no sound). The home page links it as "Watch a 99-Second Run" until `VIDEO_URL` is set | none | nothing |
| Narrated video | not recorded | Sebastian records from `vault/Rehearsal.md`; the link goes into `VIDEO_URL` in `web/src/lib/links.ts`, the README and `vault/Submission.md`, then one web-only deploy and the golden path | Sebastian |
| Grok Build | tasks 04, 05, 06, 08, 09, 10 committed with trailer, prompt and full log; 01, 02, 07 kept as failed attempts. README table and submission facts are current | none | nothing |
| Submission answers | `vault/Submission.md`: name 45 of 60, pitch 130 of 140, what 989 of 1000, notes 989 of 1000 characters; claims check passes | paste into the form; add the video link if there is one | Sebastian (GitHub sign-in) |
| Final release | `known-good-1615` | tag the last deployed commit after its checks; secret scan before every push | last deploy |

**Deadlines.** Video recorded by 17:00. Everything frozen and submitted by 17:45. Form closes 18:00, judging starts 18:00, demos 20:00.

**Waiting on Sebastian.** Record the narrated 2-minute video (the recorded run is the fallback if there is no time). Five runs on real phones: ringing, the silent switch and enrolment were never tried on a device, and phones enrolled before a redeploy must be checked again. Read the Interior Ministry source before quoting it on stage. Submit the form with the answers in `vault/Submission.md`. Optional: redeem the Grok Build event credit; choose a longer stage admin code (the server warns that the current one is shorter than 16 characters). Know: Grok Build ran on the project's xAI API key; the owner console is opened by typing `/owner`, the home page no longer links it.

**Phone line (built 16:35 to 16:50, state at 16:52).** Sebastian bought a US number at the carrier Callcentric; the number itself is not written in the repo until Sebastian decides to publish it. Path: Callcentric call treatment forwards the number to `<number>@sip.voice.x.ai` (xAI's SIP entry, no credentials on the carrier side) → xAI accepts it from Callcentric's address ranges (199.87.144.0/21, 204.11.192.0/22, 66.193.176.0/23) → xAI posts a signed webhook to `/api/phone/incoming` → the server joins the call's realtime session (`server/phone.ts`, `server/agent/grok-realtime.ts` with a call id). Calls go to the stage household, one at a time. The number is registered at xAI (`bun scripts/phone-line.ts list` shows it; `remove <id>` takes it away). Railway holds `XAI_SIP_WEBHOOK_SECRET`.
- Verified: the deployed entry refuses unsigned and wrongly signed webhooks; unit tests for the signature, the replay guard, number masking, and the controller on a phone call.
- **Verified by one real call, 16:57** (Sebastian, from an Austrian mobile, on the deployed `72aa751`): answered, AI disclosure after 1.3 s, three caller turns heard and answered, ended by the server's rule after 47 s (the named relative had no enrolled phone after the restart), line free again. Record: `evals/results/phone-call-deployed.json` (`bun scripts/phone-call-record.ts <url>`). The first attempt at 16:53 got Callcentric's message 1004; the destination was right, the rule on the carrier's side was not yet active.
- Working configuration, do not change: Callcentric call treatment → This number → `+<number>@sip.voice.x.ai`, with the leading plus, no credentials. xAI side as registered (`scripts/phone-line.ts list`).
- Not verified: that the caller's handset drops at the moment the server ends the call (the server asks the provider to hang up; from `0df9b7b` the log says whether that was accepted). The path with a relative's signed answer on a telephone call has unit tests but no real call yet.
- Founder fact (Sebastian, 17:17): his grandmother was once scammed by a caller who pretended to be him. Nothing else is known; never add details.
- Sebastian will not record a video, narrate or place more test calls (17:17). The video needs no recording.
- Not published: the number itself. It is in no page and no document; Sebastian decides whether judges get it.
- 17:10: Sebastian decided against a second test call. The phone line stays as documented: one real call on record, the refusal path only. Do not ask again.
- 17:10: the README results table and `web/src/generated/evidence.json` were regenerated from the 17:04 voice run (first audio 195 ms, relative asked after 936 ms). The live site was built before that and still shows the 16:04 run's two timings (300 ms, 805 ms) on the Evidence page. No redeploy for this: a restart forgets enrolled phones and could cut into Sebastian's recording. The next deploy picks it up.
- Known limits, stated on the call record: a relative's yes ends the call with a spoken explanation (no transfer to a handset is built); language is German for +43/+49/+41 callers, English otherwise (`HILDE_PHONE_LANG` overrides).
- If the first call fails: no log line at all means the carrier and xAI did not connect (try `+<number>@sip.voice.x.ai:5060;transport=tcp` in Callcentric, then a gateway); "webhook refused" in the Railway log means the signing secret; "could not be joined" means the session configuration.
- Every deploy restarts the server: enrolled phones must open the family page once afterwards, or Hilde has nobody to ask.

**Open and stated, not fixed.** A displaced phone keeps an open socket. Login closes server-wide after 60 wrong codes a minute. A typed call with an open socket and no caller input ends after 120 s. The phone network is not involved: calls arrive through the browser.

**Where things are.** Decisions: `vault/Decisions.md`. Contract: `vault/spec/interfaces.md`. Design direction: `vault/design/DESIGN.md`. Rehearsal and video script: `vault/Rehearsal.md`. Submission draft: `vault/Submission.md`. Sources: `vault/research`. Grok Build runs: `grok-build/`. Credentials: names in `.env.example`, values only in `.env`. Deploy: clean export of HEAD, set `HILDE_COMMIT`, `railway up`; then `bun scripts/verify-deployed.ts <url>` (full) or `bun scripts/golden-path.ts <url> 5 --confirm` (after a web-only change).
