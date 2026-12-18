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

## 2. State at 15:56

**Live:** https://hilde-production.up.railway.app. Commit `ac8f235` is being deployed and checked (started 15:56); before it, `1bb87f2` was live and checked. **Repo:** github.com/sebastiandrazsky/hilde, `main`, pushed to `ac8f235`. **Rollback:** tag `known-good-1355` (the old look, fully verified). A new known-good tag follows the final check.

**Measured** (files in `evals/results`, table in the README, same numbers on `/evidence` and the home page):

- Held-out, live Grok text model, deployed: 110 of 111 on `5811e90` (14:57) and 110 of 111 on `1bb87f2` (15:46). A different case missed each time, both INV4, both a check on the record: nobody was connected, no relative was asked. After each miss the server was changed (`453c8d1`, `c25d343`), never the case.
- Held-out locally with the live model: 89 of 95, 92 of 95, 111 of 111, 111 of 111 (runs 1 to 4).
- Scripted engine (talk simulated, rules real): 77 of 77 locally and deployed. Developer flows 11 of 11. Voice call with a synthetic caller 14 of 14. Unit tests 130.
- Visitor's path in a browser against the deployed app: `golden-path-deployed.json`, 2 of 2 on `ab69aaf`. Five in a row is owed on the final commit.
- Red team round 1: 38 findings; 20 fixed, 14 partly fixed, 4 stated as limits (`evals/redteam/round1-fixes.json`).

| Workstream | State | Next action | Depends on |
|---|---|---|---|
| Redesign (13:55 update) | done on every screen. Static checkers 0 errors; layout probe passes on home, practice household (idle, asking, blocked at 768 and wider) and Evidence; practice household fits 1280x720 to 1920x1080 with nothing cut. Before and after sheets in `vault/design/before` and `vault/design/after` (light, dark, reduced motion) | nothing consequential. Known: on the practice household at 375 wide with text at 200 percent the number field and the tab bar overlap | nothing |
| Optimisation pass (15:00 update) | five cold reviewers' findings applied in commits `a46319a` to `70f3c8a`: editorial, security judge, remote judge, visual. The advocate that ranks what is left is still running (`wf_4574f686-094`) | read it when it lands, apply only edits that are still true and cheap | its finish, at the latest 16:30 |
| Final deployed check | running on `ac8f235` since 15:56 (6 steps, 111 held-out cases with the live model) | regenerate numbers (`bun scripts/results.ts --write`, `bun scripts/evidence.ts`), make `vault/Submission.md` section 4 match, `bun scripts/check-claims.ts` at 0 wrong | its finish, about 16:08 |
| Golden path, five in a row | script exists (`scripts/golden-path.ts`) | `bun scripts/golden-path.ts https://hilde-production.up.railway.app 5 --confirm` on the final commit | final deploy |
| Grok Build | tasks 04, 05, 06, 08, 09 committed with trailer and logs; 01, 02, 07 kept as failed attempts. Prompt for 10 (a link check over README, submission, rehearsal, Evidence paths) is written in `grok-build/10-link-check/prompt.md` | run it only when no live-model check is using the key; verify; commit unedited with trailer; README row | deployed check finished |
| Submission answers | `vault/Submission.md`: pitch (140 characters), "what" (990), notes (959) rewritten from the cold copy review | held-out sentence in section 4 to the final run; video link | final check, video |
| Rehearsal script | `vault/Rehearsal.md` current for the new labels; owner console opened by address | numbers in row 1:38 to the final run | final check |
| Video | not recorded | Sebastian records from `vault/Rehearsal.md`; link goes into `VIDEO_URL` in `web/src/lib/links.ts`, README and submission, then one web-only redeploy | final UI live |
| Final release | not done | tag the checked commit, push the tag, secret scan | all above |

**Deadlines.** Video recorded by 17:00. Everything frozen and submitted by 17:45. Form closes 18:00, judging starts 18:00, demos 20:00.

**Waiting on Sebastian.** Record the 2-minute video once told the final UI is live. Five runs on real phones (ringing, the silent switch and enrolment were never tried on a device; phones enrolled before a redeploy must be checked again). Read the Interior Ministry source before quoting it on stage. Submit the form with the answers in `vault/Submission.md` (GitHub sign-in is theirs). Optional: redeem the Grok Build event credit. Know: Grok Build ran on the project's xAI API key; the owner console is opened by typing `/owner`, the home page no longer links it.

**Open and stated, not fixed.** A displaced phone keeps an open socket. Login closes server-wide after 60 wrong codes a minute. A typed call with an open socket and no caller input ends after 120 s. The phone network is not involved: calls arrive through the browser.

**Where things are.** Decisions: `vault/Decisions.md`. Contract: `vault/spec/interfaces.md`. Design direction: `vault/design/DESIGN.md`. Rehearsal and video script: `vault/Rehearsal.md`. Submission draft: `vault/Submission.md`. Sources: `vault/research`. Grok Build runs: `grok-build/`. Credentials: names in `.env.example`, values only in `.env`. Deploy: clean export of HEAD, set `HILDE_COMMIT`, `railway up`; then `bun scripts/verify-deployed.ts <url>`.
