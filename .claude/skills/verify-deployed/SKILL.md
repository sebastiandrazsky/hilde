---
name: verify-deployed
description: Check the deployed Hilde app end to end (pages, API over HTTPS and WSS, the evaluation sets, one full voice call). Use before calling any feature done, before tagging a release, and after every deploy. A pass on localhost does not count.
---

# Verify the deployed app

Run from the repository root. Needs `XAI_API_KEY` in `.env` (only to synthesise the test caller's voice).

```bash
bun scripts/verify-deployed.ts https://<deployed-host>
```

Quick form after a small change (pages, API, developer flows; no model, no voice):

```bash
bun scripts/verify-deployed.ts https://<deployed-host> --quick
```

## What it proves

1. `health`: the server answers and reports the commit it runs. Compare it with `git rev-parse --short HEAD`: if they differ, you are testing an old deploy.
2. `pages`: every route serves the app and every script, style and audio worklet loads.
3. `flows`: the developer cases in `tests/cases` pass against the deployed server (scripted engine).
4. `held-out`: the frozen set in `evals/heldout` runs against the deployed server, with the scripted engine and with the Grok text engine.
5. `voice`: a voice call with a synthetic caller is greeted, understood, checked with the relative's enrolled phone, denied and ended, and the protected person's phone never rings.

## Reading the result

- Exit code 0 and `N/N steps passed`: done. The numbers are in `evals/results/deployed-check.json` and the files it names.
- Any `FAIL`: not done. Read the line, fix the cause, deploy, run again. Never edit a case in `evals/heldout` to get a pass: a wrong case goes into `evals/heldout/ERRATA.md` and is still reported.
- What this cannot check: a real microphone, a real speaker, echo in a loud room, and several physical phones. Those need the manual rehearsal in `vault/Rehearsal.md`.
