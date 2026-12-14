#!/usr/bin/env bash
# KAN-68: block App Store submit unless the last local Maestro suite passed.
# Never prints secrets. Never calls `eas submit` itself.
#
# Usage:
#   scripts/sim-company/check-maestro-gate.sh
#   scripts/sim-company/check-maestro-gate.sh --marker /path/to/last-maestro-run.json
#
# Exit 0  → last Maestro run passed (person may submit)
# Exit 1  → missing marker or last run failed (do not submit)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DEFAULT_ENV="${HOME}/.cadenza-sim/qa-sim.env"
MARKER=""

usage() {
  cat <<'EOF'
Usage: scripts/sim-company/check-maestro-gate.sh [--marker PATH]

  Reads last-maestro-run.json (from technician-day.sh / npm run qa:ios).
  Exits non-zero if missing or passed=false. Does not submit anything.
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --marker) MARKER="${2:?}"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
done

# Resolve marker path without echoing credential file contents
if [[ -z "$MARKER" ]]; then
  OUT_ROOT=""
  if [[ -f "$DEFAULT_ENV" ]]; then
    # shellcheck disable=SC1090
    set -a
    # Only pull the output root key if present
    OUT_ROOT="$(grep -E '^QA_SIM_OUTPUT_ROOT=' "$DEFAULT_ENV" 2>/dev/null | head -1 | cut -d= -f2- | tr -d '"' | tr -d "'")"
    set +a
  fi
  OUT_ROOT="${QA_SIM_OUTPUT_ROOT:-${OUT_ROOT:-$HOME/cadenza-sim-runs}}"
  MARKER="${QA_SIM_LAST_RUN_DIR:-$OUT_ROOT}/last-maestro-run.json"
fi

if [[ ! -f "$MARKER" ]]; then
  echo "Maestro gate BLOCKED: last-run marker missing: $MARKER" >&2
  echo "Run: npm run qa:ios   (or scripts/sim-company/technician-day.sh --no-video)" >&2
  exit 1
fi

python3 - "$MARKER" <<'PY'
import json, sys
path = sys.argv[1]
try:
    data = json.load(open(path))
except Exception as e:
    print(f"Maestro gate BLOCKED: cannot read marker: {e}", file=sys.stderr)
    sys.exit(1)
passed = bool(data.get("passed"))
status = data.get("exitStatus")
finished = data.get("finishedAt")
run_dir = data.get("runDir")
print(f"Maestro last run: passed={passed} exitStatus={status} finishedAt={finished}")
print(f"  runDir: {run_dir}")
print(f"  marker: {path}")
if not passed:
    print("Maestro gate BLOCKED: last suite did not pass. Do not submit to App Store / TestFlight.", file=sys.stderr)
    sys.exit(1)
print("Maestro gate OK: last suite passed. A person may run eas submit.")
sys.exit(0)
PY
