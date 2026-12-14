#!/usr/bin/env bash
# Run a full simulated technician day on the iOS Simulator with Maestro.
# Never echoes passwords or service-role keys.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SIM_DIR="$ROOT/scripts/sim-company"
MAESTRO_DIR="$SIM_DIR/maestro"
ASSETS_DIR="$SIM_DIR/assets"
BUNDLE_ID="social.aga.cadenza"
DEFAULT_ENV="${HOME}/.cadenza-sim/qa-sim.env"
DEFAULT_DEVICE="iPhone 17 Pro Max"

TECH_N=1
DEVICE="$DEFAULT_DEVICE"
APP_PATH=""
OUT_ROOT=""
SKIP_SEED=0
NO_VIDEO=0
ENV_FILE="$DEFAULT_ENV"

usage() {
  cat <<'EOF'
Usage: scripts/sim-company/technician-day.sh [options]

  --tech 1|2          Technician account (default 1)
  --device NAME       Simulator device name (default "iPhone 17 Pro Max")
  --app PATH          Path to social.aga.cadenza .app
  --out-root DIR      Output root (default QA_SIM_OUTPUT_ROOT or ~/cadenza-sim-runs)
  --env-file PATH     Credentials file (default ~/.cadenza-sim/qa-sim.env)
  --skip-seed         Do not run seed --today --reset-today
  --no-video          Skip simctl screen recording (screenshots + JUnit only)
  -h, --help          Show help
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --tech) TECH_N="${2:?}"; shift 2 ;;
    --device) DEVICE="${2:?}"; shift 2 ;;
    --app) APP_PATH="${2:?}"; shift 2 ;;
    --out-root) OUT_ROOT="${2:?}"; shift 2 ;;
    --env-file) ENV_FILE="${2:?}"; shift 2 ;;
    --skip-seed) SKIP_SEED=1; shift ;;
    --no-video) NO_VIDEO=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
done

if [[ "$TECH_N" != "1" && "$TECH_N" != "2" ]]; then
  echo "Error: --tech must be 1 or 2" >&2
  exit 2
fi

# --- Xcode developer dir (prefer full Xcode over CommandLineTools) ---
ensure_xcode() {
  local sel
  sel="$(xcode-select -p 2>/dev/null || true)"
  if [[ -n "${DEVELOPER_DIR:-}" && -d "$DEVELOPER_DIR" ]]; then
    export DEVELOPER_DIR
    return 0
  fi
  if [[ -n "$sel" && "$sel" != *CommandLineTools* && -d "$sel" ]]; then
    export DEVELOPER_DIR="$sel"
    return 0
  fi
  if [[ -d /Volumes/extension/Applications/Xcode.app/Contents/Developer ]]; then
    export DEVELOPER_DIR=/Volumes/extension/Applications/Xcode.app/Contents/Developer
    return 0
  fi
  if [[ -d /Applications/Xcode.app/Contents/Developer ]]; then
    export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
    return 0
  fi
  echo "Error: full Xcode not found (got: ${sel:-none})" >&2
  exit 1
}

ensure_xcode

# Run a command with a hard timeout (macOS has no coreutils timeout by default).
with_timeout() {
  local secs="$1"; shift
  perl -e 'alarm shift; exec @ARGV' "$secs" "$@"
}

# --- Load credentials (never echo file contents) ---
if [[ ! -f "$ENV_FILE" ]]; then
  echo "Error: credentials file missing: $ENV_FILE" >&2
  echo "Run the full seed once first (see scripts/sim-company/README.md)." >&2
  exit 1
fi
# shellcheck disable=SC1090
set -a
source "$ENV_FILE"
set +a

if [[ "$TECH_N" == "1" ]]; then
  TECH_EMAIL="${QA_SIM_TECH1_EMAIL:?QA_SIM_TECH1_EMAIL missing in env file}"
  TECH_PASSWORD="${QA_SIM_TECH1_PASSWORD:?QA_SIM_TECH1_PASSWORD missing in env file}"
else
  TECH_EMAIL="${QA_SIM_TECH2_EMAIL:?QA_SIM_TECH2_EMAIL missing in env file}"
  TECH_PASSWORD="${QA_SIM_TECH2_PASSWORD:?QA_SIM_TECH2_PASSWORD missing in env file}"
fi

APP_PATH="${APP_PATH:-${QA_SIM_APP_PATH:-}}"
OUT_ROOT="${OUT_ROOT:-${QA_SIM_OUTPUT_ROOT:-$HOME/cadenza-sim-runs}}"

if [[ -z "$APP_PATH" ]]; then
  # Common local build products
  for candidate in \
    "$ROOT/technician-app/ios/build/Build/Products/Debug-iphonesimulator/Cadenza.app" \
    "$ROOT/technician-app/ios/build/Build/Products/Release-iphonesimulator/Cadenza.app" \
    "$HOME/Library/Developer/Xcode/DerivedData"/*/Build/Products/Debug-iphonesimulator/Cadenza.app
  do
    if [[ -d "$candidate" ]]; then
      APP_PATH="$candidate"
      break
    fi
  done
fi

if [[ -z "$APP_PATH" || ! -d "$APP_PATH" ]]; then
  echo "Error: .app not found. Pass --app or set QA_SIM_APP_PATH in the env file." >&2
  exit 1
fi

# --- Silently load Supabase service vars from admin-portal/.env.local ---
load_portal_env() {
  local f="${QA_SIM_PORTAL_ENV:-$ROOT/admin-portal/.env.local}"
  if [[ ! -f "$f" ]]; then
    echo "Error: missing $f (needed for SUPABASE_*)." >&2
    exit 1
  fi
  local line key val
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line#"${line%%[![:space:]]*}"}"
    [[ -z "$line" || "$line" == \#* ]] && continue
    key="${line%%=*}"
    val="${line#*=}"
    val="${val%\"}"
    val="${val#\"}"
    val="${val%\'}"
    val="${val#\'}"
    case "$key" in
      SUPABASE_URL|NEXT_PUBLIC_SUPABASE_URL|SUPABASE_SERVICE_ROLE_KEY)
        export "$key=$val"
        ;;
    esac
  done < "$f"
  if [[ -z "${SUPABASE_URL:-${NEXT_PUBLIC_SUPABASE_URL:-}}" || -z "${SUPABASE_SERVICE_ROLE_KEY:-}" ]]; then
    echo "Error: SUPABASE_URL/NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY required in admin-portal/.env.local" >&2
    exit 1
  fi
  export SUPABASE_URL="${SUPABASE_URL:-$NEXT_PUBLIC_SUPABASE_URL}"
}

load_portal_env

# --- Output folder ---
STAMP="$(date +%Y-%m-%d_%H%M%S)"
OUT="$OUT_ROOT/${STAMP}-tech${TECH_N}"
mkdir -p "$OUT/screenshots" "$OUT/maestro-debug"
START_EPOCH="$(date +%s)"

echo "QA Sim technician day"
echo "  tech: $TECH_N"
echo "  device: $DEVICE"
echo "  app: $APP_PATH"
echo "  out: $OUT"
echo "  env-file: $ENV_FILE"

# Ensure test images exist
if ! ls "$ASSETS_DIR"/*.jpg >/dev/null 2>&1; then
  echo "Generating test images…"
  node "$SIM_DIR/generate-assets.mjs"
fi

# --- Seed today's jobs ---
if [[ "$SKIP_SEED" -eq 0 ]]; then
  echo "Seeding --today --reset-today…"
  (
    cd "$ROOT"
    NODE_PATH=./node_modules npx tsx scripts/sim-company/seed.ts --today --reset-today --env-file "$ENV_FILE"
  )
else
  echo "Skipping seed (--skip-seed)"
fi

# --- Boot simulator ---
echo "Booting simulator: $DEVICE"
UDID="$(xcrun simctl list devices available | awk -v name="$DEVICE" '
  $0 ~ name && $0 ~ /\([A-F0-9-]+\)/ {
    if (match($0, /\([A-F0-9-]{36}\)/)) {
      id=substr($0, RSTART+1, RLENGTH-2);
      print id;
      exit
    }
  }')"
if [[ -z "$UDID" ]]; then
  echo "Error: device not found: $DEVICE" >&2
  xcrun simctl list devices available >&2 || true
  exit 1
fi

STATE="$(xcrun simctl list devices | grep "$UDID" | grep -oE '\((Booted|Shutdown|Shutting Down)\)' | tr -d '()' || true)"
if [[ "$STATE" != "Booted" ]]; then
  # Prefer Simulator.app next to the selected DEVELOPER_DIR (Xcode on external volumes).
  SIM_APP="${DEVELOPER_DIR%/Contents/Developer}/Contents/Developer/Applications/Simulator.app"
  if [[ ! -d "$SIM_APP" ]]; then
    SIM_APP="/Applications/Xcode.app/Contents/Developer/Applications/Simulator.app"
  fi
  if [[ -d "$SIM_APP" ]]; then
    open "$SIM_APP" || true
  else
    open -a Simulator 2>/dev/null || true
  fi
  xcrun simctl boot "$UDID" 2>/dev/null || true
  # wait until booted
  for _ in $(seq 1 60); do
    STATE="$(xcrun simctl list devices | grep "$UDID" | grep -oE '\(Booted\)' || true)"
    [[ -n "$STATE" ]] && break
    sleep 1
  done
fi
# "Booted" is reported before SpringBoard/Photos are ready; addmedia can hang until then.
with_timeout 180 xcrun simctl bootstatus "$UDID" -b >/dev/null 2>&1 || true
echo "  udid: $UDID"

# Privacy grants (idempotent)
xcrun simctl privacy "$UDID" grant photos "$BUNDLE_ID" 2>/dev/null || true
xcrun simctl privacy "$UDID" grant camera "$BUNDLE_ID" 2>/dev/null || true
xcrun simctl privacy "$UDID" grant location "$BUNDLE_ID" 2>/dev/null || true
xcrun simctl privacy "$UDID" grant location-always "$BUNDLE_ID" 2>/dev/null || true
xcrun simctl privacy "$UDID" grant microphone "$BUNDLE_ID" 2>/dev/null || true

# Simulated GPS (Providenciales-ish fictional coords for stamp / distance — QA Sim only)
xcrun simctl location "$UDID" set 21.7730,-72.2659 2>/dev/null || true

# Clean install
xcrun simctl uninstall "$UDID" "$BUNDLE_ID" 2>/dev/null || true
xcrun simctl install "$UDID" "$APP_PATH"

# Preload gallery images
for img in "$ASSETS_DIR"/*.jpg; do
  with_timeout 60 xcrun simctl addmedia "$UDID" "$img" || echo "  warning: addmedia timed out for $(basename "$img")"
done

# Optional screen recording (default on; --no-video for screenshot/JUnit-only runs)
RECORDING=""
REC_PID=""
cleanup_recording() {
  if [[ -n "${REC_PID:-}" ]] && kill -0 "$REC_PID" 2>/dev/null; then
    kill -INT "$REC_PID" 2>/dev/null || true
    wait "$REC_PID" 2>/dev/null || true
  fi
}
trap cleanup_recording EXIT

if [[ "$NO_VIDEO" -eq 0 ]]; then
  RECORDING="$OUT/recording.mp4"
  xcrun simctl io "$UDID" recordVideo --codec h264 "$RECORDING" &
  REC_PID=$!
  sleep 1
else
  echo "Skipping video (--no-video)"
fi

# Maestro
MAESTRO_BIN="${MAESTRO_BIN:-}"
if [[ -z "$MAESTRO_BIN" ]]; then
  if command -v maestro >/dev/null 2>&1; then
    MAESTRO_BIN="$(command -v maestro)"
  elif [[ -x "$HOME/.maestro/bin/maestro" ]]; then
    MAESTRO_BIN="$HOME/.maestro/bin/maestro"
  else
    echo "Error: maestro not found. Install: curl -Ls \"https://get.maestro.mobile.dev\" | bash" >&2
    exit 1
  fi
fi

SCREEN_OUT="$OUT/screenshots"
JUNIT_OUT="$OUT/junit.xml"
MAESTRO_STATUS=0
# Maestro copies the .app into the JVM temp dir on clearState; keep that off a full system disk.
MAESTRO_TMP="${QA_SIM_TMPDIR:-$OUT_ROOT/.tmp}"
mkdir -p "$MAESTRO_TMP"
echo "Running Maestro suite…"
set +e
TMPDIR="$MAESTRO_TMP" JAVA_TOOL_OPTIONS="-Djava.io.tmpdir=$MAESTRO_TMP" "$MAESTRO_BIN" test \
  --device "$UDID" \
  --format junit \
  --output "$JUNIT_OUT" \
  --debug-output "$OUT/maestro-debug" \
  --flatten-debug-output \
  --test-output-dir "$SCREEN_OUT" \
  -e "TECH_EMAIL=${TECH_EMAIL}" \
  -e "TECH_PASSWORD=${TECH_PASSWORD}" \
  "$MAESTRO_DIR/suite.yaml"
MAESTRO_STATUS=$?
set -e

cleanup_recording
trap - EXIT

# Maestro debug output can echo typed text; scrub the password from everything we wrote.
if [[ -d "$OUT" ]]; then
  SCRUB_PW="$TECH_PASSWORD" python3 - "$OUT" <<'PY'
import os, sys
pw = os.environ.get('SCRUB_PW', '')
if pw:
    for d, _, files in os.walk(sys.argv[1]):
        for f in files:
            p = os.path.join(d, f)
            if f.endswith(('.mp4', '.png', '.jpg')):
                continue
            try:
                b = open(p, 'rb').read()
            except OSError:
                continue
            if pw.encode() in b:
                open(p, 'wb').write(b.replace(pw.encode(), b'<redacted>'))
PY
fi

END_EPOCH="$(date +%s)"
TOTAL_SEC=$((END_EPOCH - START_EPOCH))

# Collect named takeScreenshot images (flow checkpoints) into screenshots/, plus failure captures.
find "$OUT/maestro-debug" -type f -path '*/takeScreenshot/*.png' -exec cp {} "$SCREEN_OUT/" \; 2>/dev/null || true
if find "$OUT/maestro-debug" -type f -path '*/screenshots/*.png' | grep -q .; then
  mkdir -p "$SCREEN_OUT/failures"
  find "$OUT/maestro-debug" -type f -path '*/screenshots/*.png' -exec cp {} "$SCREEN_OUT/failures/" \; 2>/dev/null || true
fi
rm -rf "$MAESTRO_TMP" 2>/dev/null || true

# Parse junit → summary.md (no secrets)
SCREENSHOT_COUNT=0
if [[ -d "$SCREEN_OUT" ]]; then
  SCREENSHOT_COUNT="$(find "$SCREEN_OUT" -maxdepth 1 -type f \( -name '*.png' -o -name '*.jpg' \) 2>/dev/null | wc -l | tr -d ' ')"
fi

python3 - "$JUNIT_OUT" "$OUT/summary.md" "$TOTAL_SEC" "$SCREENSHOT_COUNT" "$RECORDING" "$MAESTRO_STATUS" "$TECH_N" "$DEVICE" <<'PY'
import sys, xml.etree.ElementTree as ET, os
junit, summary, total_sec, shots, recording, status, tech, device = sys.argv[1:9]
total_sec = int(total_sec); shots = int(shots); status = int(status)
rows = []
tests = failures = errors = skipped = 0
if os.path.isfile(junit):
    try:
        root = ET.parse(junit).getroot()
        suites = root.findall('testsuite') or ([root] if root.tag == 'testsuite' else [])
        for suite in suites:
            tests += int(suite.attrib.get('tests') or 0)
            failures += int(suite.attrib.get('failures') or 0)
            errors += int(suite.attrib.get('errors') or 0)
            skipped += int(suite.attrib.get('skipped') or 0)
            for case in suite.findall('testcase'):
                name = case.attrib.get('name') or case.attrib.get('classname') or 'unknown'
                t = case.attrib.get('time') or '0'
                ok = 'PASS'
                if case.find('failure') is not None: ok = 'FAIL'
                if case.find('error') is not None: ok = 'ERROR'
                if case.find('skipped') is not None: ok = 'SKIP'
                rows.append((ok, name, t))
    except Exception as e:
        rows.append(('ERROR', f'junit parse: {e}', '0'))
else:
    rows.append(('ERROR', 'junit.xml missing', '0'))

lines = [
    '# QA Sim technician day summary',
    '',
    f'- Technician: tech{tech}',
    f'- Device: {device}',
    f'- Total wall time: {total_sec}s',
    f'- Maestro exit: {status}',
    f'- Screenshots: {shots}',
    f'- Recording: `{recording}`',
    f'- JUnit: `{junit}`',
    '',
    '| Result | Case | Duration (s) |',
    '|--------|------|--------------|',
]
for ok, name, t in rows:
    lines.append(f'| {ok} | {name} | {t} |')
lines += ['', f'Tests: {tests}, failures: {failures}, errors: {errors}, skipped: {skipped}', '']
open(summary, 'w').write('\n'.join(lines))
print(f'Wrote {summary}')
PY

# Last-run marker for the App Store submit gate wrapper (no secrets).
MARKER_DIR="${QA_SIM_LAST_RUN_DIR:-$OUT_ROOT}"
mkdir -p "$MARKER_DIR"
MARKER="$MARKER_DIR/last-maestro-run.json"
PASS_FLAG=0
if [[ "$MAESTRO_STATUS" -eq 0 ]]; then PASS_FLAG=1; fi
python3 - "$MARKER" "$OUT" "$JUNIT_OUT" "$PASS_FLAG" "$MAESTRO_STATUS" "$STAMP" <<'PY'
import json, sys, os, time
marker, out, junit, passed, status, stamp = sys.argv[1:7]
payload = {
    "passed": passed == "1",
    "exitStatus": int(status),
    "finishedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    "runDir": out,
    "junit": junit if os.path.isfile(junit) else None,
    "stamp": stamp,
    "suite": "scripts/sim-company/maestro/suite.yaml",
}
with open(marker, "w") as f:
    json.dump(payload, f, indent=2)
    f.write("\n")
print(f"Wrote {marker}")
PY

echo "Done. Summary: $OUT/summary.md"
exit "$MAESTRO_STATUS"
