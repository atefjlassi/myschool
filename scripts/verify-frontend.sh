#!/usr/bin/env bash
# Frontend checks: lint, format, unit tests, build, and stub e2e unless --no-e2e.
# Usage: scripts/verify-frontend.sh [--no-e2e]
set -uo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root/frontend"

# Windows dev box: use the fnm Node 24 install (other installs hang, see README).
if [[ -n "${APPDATA:-}" ]]; then
  fnm_node="$(cygpath -u "$APPDATA")/fnm/node-versions/v24.23.0/installation"
  [[ -x "$fnm_node/node.exe" ]] && export PATH="$fnm_node:$PATH"
fi

log_dir="${VERIFY_LOG_DIR:-$root/frontend/.verify-logs}"; mkdir -p "$log_dir"
failed=0; results=()
run() { local name=$1; shift
  if "$@" >"$log_dir/verify-$name.log" 2>&1; then results+=("$name ok"); else results+=("$name FAILED"); failed=1; fi; }

run lint npm run lint
run format npm run format:check
run test npm test
run build npm run build
rm -f "$log_dir/verify-e2e.log"
if [[ "${1:-}" != "--no-e2e" ]]; then run e2e npx playwright test --reporter=line; fi

tests=$(grep -hE "^\s+Tests\s" "$log_dir/verify-test.log" | tail -1 | sed 's/^ *//')
e2e=$(grep -hE "^\s+[0-9]+ (passed|failed|flaky)" "$log_dir/verify-e2e.log" 2>/dev/null | sed 's/^ *//' | paste -sd, -)
echo "frontend verify: $([[ $failed -eq 0 ]] && echo OK || echo FAILED) — ${results[*]} | vitest: ${tests:-n/a} | e2e: ${e2e:-skipped}"
[[ $failed -ne 0 ]] && echo "logs: $log_dir/verify-*.log"
exit $failed
