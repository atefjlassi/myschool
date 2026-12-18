#!/usr/bin/env bash
# Full backend check (format, unit + integration tests) with a one-line summary.
# Usage: scripts/verify-backend.sh [extra maven args]
# Log: $VERIFY_LOG_DIR (default: backend/target)/verify-backend.log
set -uo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root/backend"

if [[ -z "${JAVA_HOME:-}" || ! -x "${JAVA_HOME}/bin/java" ]] || ! "${JAVA_HOME}/bin/java" -version 2>&1 | grep -q '"21'; then
  for candidate in "/c/Program Files/Java/jdk-21" "/usr/lib/jvm/java-21-openjdk-amd64"; do
    [[ -x "$candidate/bin/java" ]] && export JAVA_HOME="$candidate" && break
  done
fi

args=(-q -B verify)
# Windows + Testcontainers: the default unix-domain temp dir path is too long.
[[ "$(uname -s)" == MINGW* || "$(uname -s)" == MSYS* ]] && args+=(-DargLine=-Djdk.net.unixdomain.tmpdir=C:/Users/Public)

log_dir="${VERIFY_LOG_DIR:-$root/backend/target}"; mkdir -p "$log_dir"; log="$log_dir/verify-backend.log"
./mvnw "${args[@]}" "$@" >"$log" 2>&1; status=$?

summary=$(cat target/surefire-reports/*.txt target/failsafe-reports/*.txt 2>/dev/null | grep -E "Tests run" |
  awk -F'[:,]' '{r+=$2;f+=$4;e+=$6;s+=$8} END {printf "tests %d, failures %d, errors %d, skipped %d", r,f,e,s}')
if [[ $status -eq 0 ]]; then echo "backend verify: OK ($summary)"; else
  echo "backend verify: FAILED exit $status ($summary) — log: $log"; grep -E "ERROR|FAIL" "$log" | head -20; fi
exit $status
