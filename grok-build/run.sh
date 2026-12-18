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

{
  echo "grok version: $(grok --version 2>&1 | head -1)"
  echo "started: $(date '+%Y-%m-%d %H:%M:%S %Z')"
  echo "usage before: $(grok usage --json 2>/dev/null | tr -d '\n' | head -c 200)"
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
  echo "new or changed files during the run (git status before vs after; other workers were writing to web/src/screens and evals/heldout at the same time, those lines are theirs):"
  git status --porcelain | diff "$LOG.before.txt" - | grep '^>' | sed 's/^> /  /'
} >> "$LOG.meta.txt"
rm -f "$LOG.before.txt"
cat "$LOG.meta.txt"
exit "$ok"
