#!/usr/bin/env bash
# Installs the pre-push hook that blocks a push when scripts/secret-scan.sh fails.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
cat > .git/hooks/pre-push <<'HOOK'
#!/usr/bin/env bash
exec "$(git rev-parse --show-toplevel)/scripts/secret-scan.sh"
HOOK
chmod +x .git/hooks/pre-push scripts/secret-scan.sh
echo "pre-push hook installed"
