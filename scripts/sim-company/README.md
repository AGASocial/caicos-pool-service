# QA Sim company toolkit

Local-only toolkit that seeds a fixed fictional tenant (**QA Sim Pools**) and drives a full technician day on the iOS Simulator with Maestro (login → today's route → complete every visit with photos/notes → day summary).

Gabriel approved this worktree toolkit. It does **not** change app code, migrations, Supabase settings, Vercel, Stripe config, or CI.

## Safety rules

- Hardcoded company id `5a700000-a700-4000-8000-0000000000a1` — every DB write is scoped to it.
- Refuses `CI`, the shared QA company, and Demo Caicos.
- Only touches auth users whose profile is absent or already on the sim company.
- Soft-delete tables are never hard-deleted.
- Emails are `qa-sim-*@cadenzaops.com` (not `qa-billing-*`, not `qa-tech2/3`) so CI cleanups will not delete them. Company name is `QA Sim Pools` (not `QA Billing *`).
- Passwords live only in `~/.cadenza-sim/qa-sim.env` (dir `700`, file `600`). Scripts never print them.
- All names / addresses / phones / emails in the seed are invented. No Caicos / customer data.

## One-time setup

1. **Maestro**

   ```bash
   curl -Ls "https://get.maestro.mobile.dev" | bash
   export PATH="$PATH:$HOME/.maestro/bin"
   ```

2. **Simulator build** of the technician app (bundle id `social.aga.cadenza`). The app has no `expo-dev-client`, so build a
   **Release** simulator `.app` (JS bundled, no Metro needed):

   ```bash
   cd technician-app
   npm ci --ignore-scripts
   npx expo prebuild --platform ios --no-install   # ios/ is gitignored (CNG)
   (cd ios && pod install)
   echo "export NODE_BINARY=$(command -v node)" > ios/.xcode.env.local
   cd ios && xcodebuild -workspace Cadenza.xcworkspace -scheme Cadenza -configuration Release \
     -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
     -derivedDataPath /path/with/space/DerivedData IPHONEOS_DEPLOYMENT_TARGET=15.1 build
   ```

   - `IPHONEOS_DEPLOYMENT_TARGET=15.1` is needed with Xcode 27 (RNCAsyncStorage resources target says 13.4).
   - Do **not** pass `CODE_SIGNING_ALLOWED=NO`: the default local signing adds simulated entitlements; without them
     expo-secure-store fails (keychain -34018) and login never leaves the login screen.
   - If `xcode-select` points at CommandLineTools, prefix with `DEVELOPER_DIR=/path/to/Xcode.app/Contents/Developer`.
   - `technician-app/.env.local` must have `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY` at build time.

   Put the resulting `.../Release-iphonesimulator/Cadenza.app` path in `QA_SIM_APP_PATH` inside the env file, or pass `--app`.

3. **Full seed once** (creates users, company, plan, clients, routes; writes credentials):

   ```bash
   # From repo root — sources service role from admin-portal/.env.local yourself, or let technician-day.sh do it
   set -a && source admin-portal/.env.local && set +a
   export SUPABASE_URL="${SUPABASE_URL:-$NEXT_PUBLIC_SUPABASE_URL}"
   npm run sim:seed
   ```

   Credentials path printed only (default `~/.cadenza-sim/qa-sim.env`). Override with `--env-file`.

4. **Test images** (optional; runner generates if missing):

   ```bash
   node scripts/sim-company/generate-assets.mjs
   ```

5. Timezone: the app's "today" is the device-local date and the Simulator follows the Mac. The seed uses the Mac's
   local timezone (override with `QA_SIM_TZ`), so both agree by default.

## Commands

```bash
# Plan only
npm run sim:seed -- --dry-run

# Full idempotent seed
npm run sim:seed

# Replay today (pending jobs for both techs) + soft-clear prior reports/photos/voice notes
npm run sim:seed -- --today --reset-today

# Add 14 weekdays of COMPLETED jobs (payroll / reports demo data, never today)
npm run sim:seed -- --history

# Clean marketing screenshots (iOS: route, checklist, stamped photo) with a 9:41 status bar
bash scripts/sim-company/marketing-shots.sh --out ~/cadenza-sim-marketing-shots
# Web payroll screenshot as the QA owner (needs a local admin-portal on :3100)
PORTAL_URL=http://localhost:3100 node scripts/sim-company/marketing-shots-web.cjs payroll.png

# Put the owner back on Free (cancels ONLY the fake seeded sub) before a real Stripe TEST-mode Checkout
npm run sim:seed -- --billing-free

# Full simulator day (KAN-68 gate): seed + install + Maestro + JUnit + screenshots (no video)
npm run qa:ios
# equivalent:
bash scripts/sim-company/technician-day.sh --tech 1 --device "iPhone 17 Pro Max" --no-video

# With video recording
bash scripts/sim-company/technician-day.sh --tech 1 --device "iPhone 17 Pro Max"
bash scripts/sim-company/technician-day.sh --tech 2 --skip-seed

# Before App Store submit (blocks if last Maestro failed/missing)
npm run qa:ios:gate
```

`technician-day.sh` options: `--tech 1|2`, `--device`, `--app`, `--out-root`, `--env-file`, `--skip-seed`, `--no-video`.

Exploratory checklist: [`docs/qa/app-tecnico.md`](../../docs/qa/app-tecnico.md). Exploratory prompt: [`docs/qa/exploratory-prompt.md`](../../docs/qa/exploratory-prompt.md).

## Where things live

| What | Where |
|------|--------|
| Credentials | `~/.cadenza-sim/qa-sim.env` (outside repo) |
| Run outputs | `$QA_SIM_OUTPUT_ROOT` (default `~/cadenza-sim-runs`)`/<YYYY-MM-DD_HHMMSS>-techN/` (or `QA_SIM_OUTPUT_ROOT`) — `recording.mp4`, `junit.xml`, `screenshots/`, `summary.md`, `maestro-debug/` |
| Maestro flows | `scripts/sim-company/maestro/` |
| Billing test map | [`BILLING.md`](./BILLING.md) |
| Findings | [`FINDINGS.md`](./FINDINGS.md) |

Office login for billing: **QA Sim Owner** (`QA_SIM_OWNER_EMAIL` in the env file) against the portal URL in `QA_SIM_PORTAL_URL`.

A full tech-1 day (5 visits) took 12 min 10 s end to end on the Mac mini (tech 1, 5 visits, PASS).
Maestro's temp copy of the `.app` goes to `<out-root>/.tmp` (override `QA_SIM_TMPDIR`) so a full system disk does not break `clearState`.

## Marketing screenshots

Only QA Sim Pools data (invented names, invented streets, `*.sim@example.com`). The Simulator has no camera, so the
"photo stamped with GPS address and time" shot loads `assets/stamped-pool.jpg` (a generated sample image carrying the
app's overlay format: orange timestamp + address) through the gallery picker and opens it full-screen. Real camera photos
get that stamp from `technician-app/lib/photoOverlay.ts`; gallery photos do not.

## Known limitations

- No dedicated “close the day” action in the technician app — `04-close-day` asserts **5 of 5 jobs completed**.
- Visit checklist / extras have few `testID`s; flows tap English visible text (visit extras switches have no testID, so the flow taps `rightOf: "Filter serviced"`).
- Gallery photos are **not** GPS/time stamped by the app — only camera photos get the overlay, and the Simulator has no camera.
- Voice notes on Simulator are best-effort (mic may be unavailable); flow continues after a short attempt.
- iOS photo picker UI varies by OS version; gallery images are preloaded with `simctl addmedia`.
- Seeded subscription uses a fake `sub_qa_sim_…` id for plan gating — real Stripe Checkout/portal tests need Stripe test keys (see `BILLING.md`).
- Do not commit or push credentials, recordings, or this toolkit’s secrets.
