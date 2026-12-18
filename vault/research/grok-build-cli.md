# Grok Build CLI as a headless coding agent

Researched 18 Dec 2026, 12:39-12:43 CET, on this Mac. All facts are from `grok --help` / `grok help` (v2.0.21), the docs bundled with the CLI in `~/.grok/docs/user-guide/` (cited by slug, e.g. `14-headless-mode`), or from the three smoke runs below. No web docs were fetched. "Observed" = seen in a smoke run. "NOT CONFIRMED" = not documented or not tested.

## 0. Bottom line

- Headless works: 1 call = 26.11 s wall, exit 0, both files written.
- Exit code 0 does NOT mean the task succeeded. Two observed cases: (a) permission refused, exit 0, nothing written; (b) Grok wrote a test that fails against its own code, exit 0, `result/success`.
- Only `--always-approve` let edits through in `grok -p`. `--permission-mode acceptEdits` refused the Write (observed).
- Account is plan `Free`, weekly limit. Three small calls moved `usedPercent` from 15.0 to 21.0. Budget is tight.

## 1. Install / identity

| Item | Value | Source |
| --- | --- | --- |
| Binary | `/Users/sebastiandrazsky/.local/bin/grok` | `which grok` |
| Version | `grok 2.0.21 (87734434fd21, public 1.0.112) [unified]` | `grok --version` |
| Home | `~/.grok` (override `GROK_HOME`) | `14-headless-mode` |
| `timeout` | installed: `/opt/homebrew/bin/timeout` (also `gtimeout`); `/usr/bin/perl` present | `which` |
| `jq`, `node` | present; node `v22.22.0` | observed |

## 2. Headless invocation

Source for this section: `grok --help`, `14-headless-mode`.

| Need | Flag | Notes |
| --- | --- | --- |
| Prompt as argument | `-p, --single [<PROMPT>]` | "Prints the response to stdout and exits" |
| Prompt from stdin | `-p` with no words, or `-p -` | `echo "..." \| grok -p`. Piped stdin is NOT appended to a command-line prompt |
| Prompt from file | `--prompt-file <PATH>` | Triggers headless on its own. Used in all smoke runs |
| Prompt as JSON blocks | `--prompt-json <JSON>` | not tested |
| Send prompt unmodified | `--verbatim` | not tested. Observed without it: the model receives the prompt wrapped as `<timestamp>...</timestamp>\n<user_query>\n...` (seen in the on-disk transcript) |
| Working directory | `--cwd <CWD>` | extra folders: `--add-dir <DIR>` (repeatable) |
| Output format | `--output-format <plain\|json\|streaming-json\|streaming-messages-json\|stream-json>` | default `plain` |
| Model | `-m, --model <MODEL>` | `grok models` lists exactly one: `grok-4.7` (default) |
| Reasoning effort | `--reasoning-effort <EFFORT>` (alias `--effort`) | levels per doc: `none, minimal, low, medium, high, xhigh, max`; which ones grok-4.7 accepts: NOT CONFIRMED |
| Turn limit | `--max-turns <N>` | headless only. Hitting it = no `result` line in `stream-json`; exit code in that case NOT CONFIRMED |
| Wall-clock timeout | none in `grok --help` | use external `timeout` (section 6) |
| Structured answer | `--json-schema <SCHEMA>` | implies `--output-format json`; a non-fitting answer still exits `0` |
| No subagents | `--no-subagents` | recommended: `stream-json` omits subagent output, so subagents leave a hole in the evidence |
| No web | `--disable-web-search` | |
| Extra system rules | `--rules <RULES>` | |
| Debug log | `--debug-file <FILE>`, or `RUST_LOG=debug grok -p ... 2> debug.log` | |

Flags that are in the bundled doc but NOT in `grok --help`: `--yolo`, `--no-auto-update`, `--no-wait-for-background`, `--background-wait-timeout <secs>`, `--trust`, `--show-thinking`. Observed accepted without error in run 3: `--no-auto-update`, `--no-wait-for-background`. The others: NOT CONFIRMED.

Gotcha (`14-headless-mode`): a word right after a flag that names a grok subcommand (e.g. `update`) is read as the command. Put the prompt directly after `-p`, or use `--prompt-file`.

## 3. Output formats

Source: `14-headless-mode`, section "Output Formats".

- `plain`: final text only.
- `json`: one object at the end. Keys include `text`, `stopReason`, `sessionId`, `requestId`, `cwd`, `num_turns`, `usage`, `modelUsage`, `type` (`result`), `subtype` (`success` / `error`), `is_error`, `duration_ms`, `result`, `session_id`, `request_id`. On failure: `{"type":"error","message":"..."}` and non-zero exit.
- `streaming-json`: NDJSON, ACP-native. Types: `text`, `thought`, `tool_call`, `tool_call_update`, `usage`, `plan`, `available_commands`, `end`, `error`. `end` is last; a failed run ends with `error`.
- `streaming-messages-json`: NDJSON in Messages API wire format (`system`/`init`, `assistant`, `user`, `result`).
- `stream-json`: NDJSON events `system`, `user`, `assistant`, `thinking`, `tool_call`, `retry`, `result`. **Best for evidence**, see below.

`stream-json` as observed in run 1 (63 lines):

- Line 1: `{"type":"system","subtype":"init","apiKeySource":"login","cwd":"...","session_id":"...","model":"grok-4.7","permissionMode":"default"}`. `permissionMode` is always `default` (doc and observed with `--always-approve`), so it is not evidence of the mode used.
- Line 2: `{"type":"user","message":{"role":"user","content":[{"type":"text","text":"<the prompt file text>"}]}, ...}` = what it was asked.
- `{"type":"tool_call","subtype":"started"|"completed","call_id":...,"tool_call":{"function":{"name":"write","arguments":"<JSON string with file_path and full content>","result":{"success":{...}}}}}` = what it did. File writes appear under the `function` key with `name` `write`; shell commands under `shellToolCall`; reads under `readToolCall` (doc).
- Last line: `{"type":"result","subtype":"success","duration_ms":22313,"duration_api_ms":22313,"is_error":false,"result":"...","session_id":"...","request_id":"...","usage":{"inputTokens":18994,"outputTokens":1274,"cacheReadTokens":31104,"cacheWriteTokens":0,"reasoningTokens":1015}}`
- Doc rule: "a stream with no `result` line did not finish". Confirmed in runs 2 and 3.
- A refused tool call shows as `"result":{"error":{"rejected":true}}` (observed, run 3).
- Quirk: `call_id` values contain an escaped `\n` inside the string (`"call-...-0\nfc_..._0"`). Valid JSON, `jq` handles it.

## 4. Permissions without a human

Source: `14-headless-mode` ("Always-approve for automation", "Permission Rules"), `22-permissions-and-safety`, `18-sandbox`.

- `grok -p` starts in ask mode. A tool call that needs approval is refused; stderr gets `permission required: <call> was not run, as a headless run cannot ask for approval`; **exit code stays `0`**.
- `--always-approve` (doc aliases: `--yolo`, `--permission-mode bypassPermissions`): runs tool calls without prompts. Deny rules and hooks still apply. Observed working (run 1).
- `--permission-mode <default|acceptEdits|auto|dontAsk|bypassPermissions|plan>`. **Observed: `--permission-mode acceptEdits` did NOT allow a Write in `grok -p`** (run 3). The doc describes `acceptEdits` only for `grok agent stdio` / `acp`.
- `--allow <RULE>` / `--deny <RULE>` (repeatable; deny wins). Syntax `ToolPrefix(glob)`, prefixes `Bash`, `Edit`, `Write`, `Read`, `Grep`, `WebFetch`, `MCPTool`. Examples from the doc: `--allow "Bash(npm*)" --deny "Bash(sudo*)"`, `--allow "Bash"`. Whether `--allow "Edit" --allow "Write"` alone is enough for edits in `-p`: NOT CONFIRMED (not tested).
- `--tools <TOOLS>` / `--disallowed-tools <TOOLS>`: remove tools entirely, e.g. `--disallowed-tools "run_terminal_cmd"` removes shell (doc; not tested).
- `--sandbox <PROFILE>` (env `GROK_SANDBOX`), macOS Seatbelt. Profiles: `off` (default), `workspace` (read everywhere, write CWD + temp dirs + `~/.grok/`), `read-only`, `strict`. Run 1 worked under `--sandbox workspace`. That writes outside CWD are really blocked: NOT CONFIRMED (not tested; note `/tmp` and `/var/tmp` stay writable under every profile, per doc).

## 5. Sessions, resume, logs

Source: `14-headless-mode`, `17-sessions`, plus disk inspection after run 1.

- Each `grok -p` = fresh session. Get the ID from `session_id` (stream-json `init`/`result`) or `sessionId` (`json`).
- Resume: `-r, --resume <SESSION_ID_OR_TITLE>` (headless needs a value; scripts should use IDs), `-c, --continue` (most recent in the cwd), `--resume=-N`. `--fork-session` branches a copy. `-s, --session-id <UUID>` only creates a NEW session with a chosen UUID. Resume itself was not tested.
- List: `grok sessions list [-n N] [--all]` (observed columns `SESSION ID  CREATED  UPDATED  SOURCE  SUMMARY`, source `agent-host`). Search: `grok sessions search`.
- Export: `grok export <SESSION_ID> [OUTPUT]` = Markdown. Observed: it lists tools only as `- Edit: <path>`, with no file content. Weaker evidence than the `stream-json` log.
- Tokens per session: `grok usage <SESSION_ID>` (JSON with `inputTokens`, `outputTokens`, `cachedReadTokens`, `modelCalls`, `turnCount`, `primaryModelId`).
- Trace bundle: `grok trace <SESSION_ID> --local [-o <OUTPUT>]`, default `$GROK_HOME/trace-exports/<session-id>.tar.gz` (not tested).

Where it is on disk. The doc (`17-sessions`) says `~/.grok/sessions/<encoded-cwd>/<session-id>/updates.jsonl` etc. **That is not what this install does.** Observed (runs go through the "daemon route", source `agent-host`):

| Path | Content |
| --- | --- |
| `~/.grok/agent-host/sessions/<session-id>/` | `meta.json`, `usage.json`, `session.sqlite`, `grok-sandbox-profile`, `grok-session-model`, ... |
| `~/.grok/agent-host/projects/<cwd-with-dashes>/agent-transcripts/<session-id>/<session-id>.jsonl` | 3 lines for run 1: user + 2 assistant messages (`{"role","message"}`); no tool calls |
| `~/.grok/sessions/<url-encoded-cwd>/prompt_history.jsonl` | prompt history per cwd |
| `~/.grok/logs/unified.jsonl` | internal log |
| `~/.grok/agent-host/daemon-logs/daemon-<pid>-<hash>.log` | daemon log |
| `~/.grok/sessions/sandbox-events.jsonl` | sandbox event log |

So do not rely on Grok's own files as the transcript. Capture stdout in `stream-json` yourself.

## 6. Timeouts, retries, signals

Source: `14-headless-mode` ("Model Retries", "Workflows and Background Work", "Exit Codes", "Interrupted Headless Runs").

- Exit codes: `0` success, `1` error, `130` SIGINT, `143` SIGTERM.
- Failed model calls are retried up to 15 times in headless (`max_retries` / `GROK_MAX_RETRIES`), waits 2, 4, 8, 16 s then 30 s.
- A model call with no output for 300 s ends the run with exit `1` (`GROK_HEADLESS_RETRY_DEADLINE_SECS`, `0` = off).
- A headless run waits up to 10 minutes for background work it started (`--background-wait-timeout <secs>`; `--no-wait-for-background` exits right after the first turn).
- On SIGTERM: file changes are NOT rolled back; the doc says to wait more than 10 s before SIGKILL. Hence `timeout -k 15`.
- Observed on timeout (run 2): `timeout` returned `124`, grok was gone 0.95 s after the 8 s limit, stdout had only the `system/init` and `user` lines, stderr empty, no file written, no grok process left 2 s later. The cut-off session stays in `grok sessions list` as `(untitled)`.
- If `timeout` were missing: `perl -e 'alarm shift; exec @ARGV' 300 grok ...` exits `142` on expiry (tested with `sleep`, not with grok; it sends SIGALRM, so no graceful shutdown).

Parallel calls: this morning 12 parallel calls hung. Cause NOT CONFIRMED. Facts: the doc says "each headless run starts its own daemon"; `~/.grok/agent-host/` holds shared `data.sqlite`, `models_cache.json.lock`, `session-writers/*.lock`, `session-leases/*.lock`. Not tested again (by instruction). Run strictly serial.

## 7. Smoke test (scratch dir, outside the repo)

`S=/private/tmp/claude-501/s/635861632692/scratchpad`. Work dir `$S/grok-smoke` (new, empty). Prompts and logs in `$S/grok-smoke-io/`. Each run wrapped in zsh `time ( ...; echo "EXIT=$?" )`. One call at a time.

**Run 1, the working configuration**

```sh
/opt/homebrew/bin/timeout -k 15 300 grok --prompt-file "$S/grok-smoke-io/prompt1.txt" --cwd "$S/grok-smoke" --always-approve --sandbox workspace --no-subagents --max-turns 15 --output-format stream-json </dev/null >"$S/grok-smoke-io/run1.stdout.jsonl" 2>"$S/grok-smoke-io/run1.stderr.log"
```

- Prompt: create `src/slugify.ts` (one exported function) and `src/slugify.test.ts` (`node:test`), no shell commands.
- 12:40:13 to 12:40:39. `WALL=26.11s USER=4.40s SYS=1.37s`. `EXIT=0`. stderr empty. `duration_ms` 22313, so about 3.8 s is startup.
- Files really written: `src/slugify.ts` (116 bytes), `src/slugify.test.ts` (353 bytes). 2 `write` tool calls, 2 model calls.
- Session `2cebc047-632b-491d-b132-d5ee6fde4cbe`, model `grok-4.7`. `grok usage`: `inputTokens` 50098 (of which `cachedReadTokens` 31104), `outputTokens` 1274.
- **Independent check `node --test src/slugify.test.ts`: 1 pass, 1 fail, exit 1** (`expected: 'foo-bar'`, `actual: 'foo-bar-'`). Grok reported success on a test that fails against its own implementation.

**Run 2, forced timeout**: same command with `timeout -k 15 8` and `prompt2.txt`. `EXIT=124`, `WALL=8.95s`, 2 stdout lines, 0 `result` lines, no file written.

**Run 3, edits-only mode**: same as run 1 but `--permission-mode acceptEdits` instead of `--always-approve`, plus `--no-auto-update --no-wait-for-background`, `prompt3.txt` (write `src/clamp.ts`, then run `node --version`).

- `EXIT=0`, `WALL=13.39s`, 22 stdout lines, **no `result` line**, one `retry/starting` line.
- stderr: `permission required: Write` + the path of `src/clamp.ts` + `was not run, as a headless run cannot ask for approval`
- Tool result `{"error":{"rejected":true}}`. `src/clamp.ts` was not created. The shell step was never reached.

## 8. Recommended wrapper (single command)

Set `PROMPT_FILE`, `WORK_DIR`, `LOG` (path without extension). Run one at a time.

```sh
/opt/homebrew/bin/timeout -k 15 300 grok --prompt-file "$PROMPT_FILE" --cwd "$WORK_DIR" --always-approve --sandbox workspace --no-subagents --max-turns 30 --output-format stream-json </dev/null >"$LOG.jsonl" 2>"$LOG.stderr" && jq -e -s 'any(.[]; .type=="result" and .subtype=="success" and .is_error==false)' "$LOG.jsonl" >/dev/null
```

- Exit `0` only if grok exited `0` AND the log has a `result`/`success` line. `124` = timeout, `137` = had to be killed after the 15 s grace, `1` = grok error or no success line (covers the "permission refused, exit 0" case).
- Tested parts: the grok half is run 1 (only `--max-turns` and the variable names differ). The `jq` check gives `0` on the run 1 log and `1` on the run 2 and run 3 logs. The full chain as one line was not executed end to end.
- `$LOG.jsonl` is the evidence: line 2 is the prompt as given, `tool_call` lines hold every write with full content, the last line holds `session_id`, `request_id`, `usage`.
- `--always-approve` also allows shell commands. Confinement then rests on `--sandbox workspace` (untested, see section 4) and on `--deny` rules, e.g. add `--deny "Bash(git push*)" --deny "Bash(rm -rf*)"` (syntax from the doc, not tested).
- Still required after every call, because exit `0` proves nothing about correctness: run our own test command and record `git diff --stat` (or a file listing) next to the log.
- No `timeout`? Replace the first three words with `perl -e 'alarm shift; exec @ARGV' 300` (exit `142` on expiry).

## 9. Auth, plan, quota

- Logged in: `grok whoami` prints `Logged in as <email>` (not recorded here). `grok models` prints `You are logged in with cursor.com.` Runs report `"apiKeySource":"login"`. `XAI_API_KEY` is unset in the shell that ran the tests.
- `grok about`: `Subscription Tier   Free`, `Model   Auto`, `Latest   2.0.21 (up to date)`.
- `grok usage --json` before the smoke runs: `{"plan":"Free","period":"weekly","usedPercent":15.0,"resetsAt":"2026-12-25T09:58:08Z","payAsYouGo":{"mode":"unlimited","usedCents":0}}`. After the three runs: `"usedPercent":21.0`.
- So about 6 points for one complete small call, one call killed at 8 s and one single-step call. Rough estimate only: 2 to 3 points per small completed call, i.e. on the order of 25 to 40 small calls until 100. Real tasks in the repo will cost more per call.
- No quota or rate-limit message appeared in the three runs.
- `grok sessions list` printed `warning: couldn't list cloud sessions: session search: Your auth token is invalid or expired. Run` + "`grok login`" + `to re-authenticate.` Local headless runs worked despite it.
- Doc: `XAI_API_KEY` authenticates headless runs when there is no browser login; `apiKeySource` is then `env`.

## 10. Other gotchas

- Every run loads this user's Claude/Cursor setup: `grok inspect` shows `Skills (142)`, `MCP Servers (17)`, `Hooks (7)` (a `Bash|PowerShell` hook from the Claude config), `Plugins (5)`. A two-file task cost 50098 input tokens. Switches exist: `compat.claude.skills`, `compat.claude.mcps`, `compat.claude.hooks`, `compat.claude.rules`, `compat.claude.agents` (env `GROK_CLAUDE_SKILLS_ENABLED`, `GROK_CLAUDE_MCPS_ENABLED`, `GROK_CLAUDE_HOOKS_ENABLED`, ...) and the same under `compat.cursor.*` (source: `26-config-reference`, section `compat`). Effect on time and tokens: NOT CONFIRMED (not tested).
- Project root: grok walks up from `--cwd` to the nearest `.git` (`14-headless-mode`, "Project Root Discovery"). The hilde folder was not a git repo at test time; behaviour with no `.git` above was fine in the scratch dir.
- stdout is clean NDJSON; update notices and permission refusals go to stderr. Keep the two streams in separate files.

## 11. NOT CONFIRMED list

1. Cause of the 12-parallel-call hang, and whether 2 or 3 parallel calls are safe.
2. That `--sandbox workspace` blocks writes outside `--cwd` on this Mac.
3. Whether `--allow "Edit" --allow "Write"` (without `--always-approve`) lets edits through in `grok -p`.
4. Exit code when `--max-turns` is hit.
5. What happens at `usedPercent` 100, and what `payAsYouGo.mode: "unlimited"` with `usedCents: 0` means for billing.
6. Whether setting `XAI_API_KEY` overrides the cached login and moves usage off the Free weekly limit.
7. `--resume`, `--verbatim`, `--json-schema`, `--deny` rules, `grok trace`: documented, not exercised.
8. Whether turning off `compat.*` cuts the 26 s wall time or the roughly 50k input tokens per call.
9. Behaviour inside the real repo (bigger context, real test runs through the shell tool).
