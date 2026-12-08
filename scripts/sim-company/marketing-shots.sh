#!/usr/bin/env bash
# Capture clean marketing screenshots of the technician app (QA Sim Pools data only).
# Usage: scripts/sim-company/marketing-shots.sh [--out DIR]
# Needs: Simulator booted with the app installed and logged in as a QA tech (run technician-day.sh once),
#        ~/.cadenza-sim/qa-sim.env. Overrides the Simulator status bar (9:41, full battery) and restores it after.
# Note: the Simulator has no camera, so the "stamped photo" is a sample image with the app's overlay format
#       (timestamp + address, orange) pre-rendered by scripts/sim-company/assets/make-stamped-photo.py-style tooling
#       and loaded through the gallery picker.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ENV_FILE="${QA_SIM_ENV_FILE:-$HOME/.cadenza-sim/qa-sim.env}"
OUT="${1:-}"; [[ "$OUT" == "--out" ]] && OUT="${2:?}"
OUT="${OUT:-$HOME/cadenza-sim-marketing-shots}"
STAMPED="${QA_SIM_STAMPED_PHOTO:-$ROOT/scripts/sim-company/assets/stamped-pool.jpg}"
set -a; . "$ENV_FILE"; set +a
UDID="${QA_SIM_UDID:-booted}"
export PATH="$HOME/.maestro/bin:$PATH" MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true
mkdir -p "$OUT"
( cd "$ROOT" && unset CI && npm run -s sim:seed -- --today --reset-today >/dev/null )
xcrun simctl status_bar "$UDID" override --time "9:41" --batteryState charged --batteryLevel 100 --cellularMode active --cellularBars 4 --wifiBars 3 --operatorName ""
trap 'xcrun simctl status_bar "$UDID" clear' EXIT
[[ -f "$STAMPED" ]] && xcrun simctl addmedia "$UDID" "$STAMPED"
TMP="$(mktemp -d)"
maestro test --device "$UDID" --debug-output "$TMP/d" --flatten-debug-output --test-output-dir "$TMP/s" \
  "$ROOT/scripts/sim-company/maestro/marketing-shots.yaml"
cp "$TMP"/d/*/takeScreenshot/ios-*.png "$OUT"/ 2>/dev/null || cp "$TMP"/s/ios-*.png "$OUT"/
echo "Screenshots in $OUT"
