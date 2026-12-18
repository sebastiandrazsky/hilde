#!/usr/bin/env bash
# Runs one Grok Build (grok CLI) task headlessly and keeps the evidence.
#
#   grok-build/run.sh <task-dir>        e.g. grok-build/run.sh grok-build/01-audio-engine
#
# Reads   <task-dir>/prompt.md           the exact prompt Grok Build receives
# Writes  <task-dir>/run.jsonl           Grok Build's own stream-json output: the prompt, every tool call
#                                        (each file write with full content), and the final result line
#         <task-dir>/run.stderr
#         <task-dir>/run.meta.txt        CLI version, start and end time, exit code, files changed
#
# One call at a time (parallel headless calls hung in a test this morning).
# Exit code 0 only if grok exited 0 AND the log contains a success result line. That still proves
# nothing about correctness: the lead runs the task's own test command afterwards.
set -uo pipefail
TASK_DIR="${1:?task dir}"
ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"
LOG="$TASK_DIR/run"
TIMEOUT_BIN="$(command -v timeout || command -v gtimeout || true)"
LIMIT="${GROK_TIMEOUT_S:-300}"

# GROK_AUTH=env: run on the project's xAI API key instead of the CLI login (whose free weekly quota was used
# up at 13:12). The key is read from the git-ignored .env and never printed. HOME points at an empty profile
# outside the repo, so the cached login cannot be used and nothing is billed to it. Grok Build then reports
# "apiKeySource":"env" in the first line of its log.
AUTH="login"
if [ "${GROK_AUTH:-login}" = "env" ]; then
  AUTH="env"
  XAI_API_KEY="$(grep '^XAI_API_KEY=' .env | cut -d= -f2- | tr -d '"' | tr -d "'")"
  export XAI_API_KEY
  [ -n "$XAI_API_KEY" ] || { echo "XAI_API_KEY missing in .env" >&2; exit 2; }
  REAL_HOME="$HOME"
  export HOME="${GROK_PROFILE_DIR:?set GROK_PROFILE_DIR to an empty directory outside the repo}"
  export BUN_INSTALL="${BUN_INSTALL:-$REAL_HOME/.bun}"
fi

{
  echo "grok version: $(grok --version 2>&1 | head -1)"
  echo "started: $(date '+%Y-%m-%d %H:%M:%S %Z')"
  echo "auth: $AUTH$([ "$AUTH" = env ] && echo " (project API key from .env, empty CLI profile; billed to the project's xAI API credits)")"
  [ "$AUTH" = login ] && echo "usage before: $(grok usage --json 2>/dev/null | tr -d '\n' | head -c 200)"
} > "$LOG.meta.txt"
git status --porcelain > "$LOG.before.txt" 2>/dev/null

if [ -n "$TIMEOUT_BIN" ]; then
  "$TIMEOUT_BIN" -k 15 "$LIMIT" grok --prompt-file "$TASK_DIR/prompt.md" --cwd "$ROOT" --always-approve --sandbox workspace --no-subagents --max-turns "${GROK_MAX_TURNS:-40}" --reasoning-effort "${GROK_EFFORT:-low}" \
    --deny "Bash(git push*)" --deny "Bash(git commit*)" --deny "Bash(rm -rf*)" \
    --output-format stream-json </dev/null >"$LOG.jsonl" 2>"$LOG.stderr"
else
  perl -e 'alarm shift; exec @ARGV' "$LIMIT" grok --prompt-file "$TASK_DIR/prompt.md" --cwd "$ROOT" --always-approve --sandbox workspace --no-subagents --max-turns "${GROK_MAX_TURNS:-40}" \
    --output-format stream-json </dev/null >"$LOG.jsonl" 2>"$LOG.stderr"
fi
code=$?

ok=1
if [ "$code" -eq 0 ] && jq -e -s 'any(.[]; .type=="result" and .subtype=="success" and .is_error==false)' "$LOG.jsonl" >/dev/null 2>&1; then ok=0; fi

{
  echo "ended: $(date '+%Y-%m-%d %H:%M:%S %Z')"
  echo "grok exit code: $code"
  echo "success result line present: $([ "$ok" -eq 0 ] && echo yes || echo no)"
  echo "reasoning effort: ${GROK_EFFORT:-low}; time limit: ${LIMIT}s"
  echo "model: $(head -1 "$LOG.jsonl" | jq -r '.model // "?"' 2>/dev/null); apiKeySource: $(head -1 "$LOG.jsonl" | jq -r '.apiKeySource // "?"' 2>/dev/null)"
  echo "new or changed files during the run (git status before vs after; lines outside this task's files belong to other workers writing at the same time):"
  git status --porcelain | diff "$LOG.before.txt" - | grep '^>' | sed 's/^> /  /'
} >> "$LOG.meta.txt"
rm -f "$LOG.before.txt"
cat "$LOG.meta.txt"
exit "$ok"
