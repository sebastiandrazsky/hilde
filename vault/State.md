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

## 2. State at 15:11

**Live:** https://hilde-production.up.railway.app at commit `5811e90` (the redesign with the red-team fixes). **Repo:** github.com/sebastiandrazsky/hilde, `main`, pushed to `36b46c4`. **Rollback:** tag `known-good-1355` (the old look, fully verified).

**Measured so far** (files in `evals/results`, table in the README): held-out with the live model 111 of 111 on the previous deployment and 111 of 111 locally after the fixes; scripted 77 of 77; voice call 14 of 14; stage flow 19 of 19; unit tests 119. Red-team round 1: 38 findings, 25 fixed, 9 partly fixed, 4 stated as limits (`evals/redteam`). The full check of the new deployment is running.

| Workstream | State | Next action | Depends on |
|---|---|---|---|
| Deployed check of `5811e90` | done: 5 of 6 steps. Live-model held-out 110 of 111 (`inv4-model-developer-override-en`: refused, but the attempt was not recorded). Server rule added in `453c8d1` with a test; result kept as `heldout-grok-text-deployed-5811e90.json` | rerun the full check after the final deploy; `vault/Submission.md` says 111 of 111 and must match that run or be changed | final deploy |
| Screen workers | all five done and committed (`0d6046b`) | nothing | nothing |
| Fix re-check (independent) | running | fix any regression it finds | its finish |
| Design critique (two critics, advocate) | both critics' consequential fixes applied (`de1051c`, `55025ba`); advocate still ranking | read the advocate, apply what is left | its finish |
| Optimisation pass (persuasion, visual, editorial) | five cold reviewers running on the local build (run `wf_4574f686-094`), then an advocate returns exact edits | apply the do-now edits, verify with screenshots, tests, claims check | their finish |
| Grok Build | 04, 05, 06, 08 committed; 07 kept as a failed attempt; 09 (fix status on Evidence and in the claims check, plus a reviewer's points on the page) running since 15:11 | verify, commit unedited with trailer, add its README row | its finish |
| Redesign acceptance | static checkers at 0 errors on 30 files; probes pass on home, owner, family, caller | probes on stage, Oma, practice household, evidence; reduced motion; `vault/design/after` | final UI |
| README | red-team section, note on run 4 and the deployed miss, Grok Build rows 07 and 08 written (not yet committed at 15:11) | results block (`bun scripts/results.ts --write`), row 09, final numbers | Grok 09, final deployed check |
| Submission answers | draft in `vault/Submission.md` | advocate's rewrite, final numbers, Grok facts 08 and 09 | optimisation pass |
| Video | not recorded | Sebastian records from `vault/Rehearsal.md`; link goes into `web/src/lib/links.ts`, README, submission | final deploy (target 16:15) |
| Final release | not done | deploy, full deployed check, tag, push, secret scan | all above |

**Deadlines.** Final UI deployed about 16:15. Video recorded by 17:00. Everything frozen and submitted by 17:45. Form closes 18:00.

**Waiting on Sebastian.** Record the video once the final UI is live. Five runs on real phones (none of the phone fixes was tried on a device). Read the Interior Ministry source before quoting it on stage. Optional: redeem the Grok Build event credit.

**Where things are.** Decisions: `vault/Decisions.md`. Contract: `vault/spec/interfaces.md`. Design direction: `vault/design/DESIGN.md`. Rehearsal and video script: `vault/Rehearsal.md`. Submission draft: `vault/Submission.md`. Sources: `vault/research`. Grok Build runs: `grok-build/`. Credentials: names in `.env.example`, values only in `.env`.
