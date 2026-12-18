#!/usr/bin/env bash
# Secret scan. Run before every push (also installed as .git/hooks/pre-push by scripts/install-hooks.sh).
#
# Two checks, over every tracked file AND every commit reachable from HEAD:
#   1. the literal values in the local .env (so a real key can never ship, whatever its format)
#   2. generic key shapes (xAI, Mazed, GitHub, OpenAI style, private key blocks)
# Values are never printed. Only the file or commit that contains a hit is named.
set -uo pipefail
cd "$(git rev-parse --show-toplevel)"

fail=0
values=()

if [ -f .env ]; then
  while IFS= read -r line; do
    case "$line" in ''|\#*) continue ;; esac
    val="${line#*=}"
    val="${val%\"}"; val="${val#\"}"
    val="${val%\'}"; val="${val#\'}"
    # ignore empty and short values: they would match ordinary words
    if [ "${#val}" -ge 8 ]; then values+=("$val"); fi
  done < .env
fi

patterns=(
  'xai-[A-Za-z0-9]{20,}'
  'mzd_[a-f0-9]{20,}'
  'gh[pousr]_[A-Za-z0-9]{30,}'
  'sk-[A-Za-z0-9_-]{24,}'
  'BEGIN (RSA|EC|OPENSSH|PRIVATE) ?PRIVATE KEY'
  'BEGIN PRIVATE KEY'
)

# 1. working tree: tracked and staged files
for v in "${values[@]:-}"; do
  [ -z "$v" ] && continue
  hits=$(git grep -l -F -e "$v" -- . 2>/dev/null; git grep --cached -l -F -e "$v" -- . 2>/dev/null)
  if [ -n "$hits" ]; then
    echo "SECRET-SCAN FAIL: a value from .env appears in tracked file(s):"
    echo "$hits" | sort -u | sed 's/^/  /'
    fail=1
  fi
done
for p in "${patterns[@]}"; do
  hits=$(git grep -l -E -e "$p" -- . ':!scripts/secret-scan.sh' 2>/dev/null; git grep --cached -l -E -e "$p" -- . ':!scripts/secret-scan.sh' 2>/dev/null)
  if [ -n "$hits" ]; then
    echo "SECRET-SCAN FAIL: key-shaped string ($p) in tracked file(s):"
    echo "$hits" | sort -u | sed 's/^/  /'
    fail=1
  fi
done

# 2. history: every commit reachable from HEAD (a secret removed in a later commit is still public)
if git rev-parse --verify -q HEAD >/dev/null; then
  for v in "${values[@]:-}"; do
    [ -z "$v" ] && continue
    commits=$(git log --all --format=%h -S"$v" 2>/dev/null)
    if [ -n "$commits" ]; then
      echo "SECRET-SCAN FAIL: a value from .env appears in history, commit(s): $(echo $commits)"
      fail=1
    fi
  done
  for p in "${patterns[@]}"; do
    commits=$(git log --all --format=%h -G"$p" -- . ':!scripts/secret-scan.sh' 2>/dev/null)
    if [ -n "$commits" ]; then
      echo "SECRET-SCAN FAIL: key-shaped string ($p) in history, commit(s): $(echo $commits)"
      fail=1
    fi
  done
fi

# 3. .env must be ignored and untracked
if git ls-files --error-unmatch .env >/dev/null 2>&1; then
  echo "SECRET-SCAN FAIL: .env is tracked by git"
  fail=1
fi

if [ "$fail" -eq 0 ]; then
  echo "SECRET-SCAN PASS: ${#values[@]} .env values and ${#patterns[@]} key patterns checked against tracked files and history"
fi
exit "$fail"
