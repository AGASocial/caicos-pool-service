# Proposal

Jira: https://agasocial.atlassian.net/browse/KAN-68 · Epic KAN-28 · Related: KAN-65 (web E2E cannot cover camera/GPS)

Approved by Gabriel on 14 Dec 2026 (`specs/KAN-68-maestro-eas-native/`).

## Why

Expo web Playwright cannot validate native camera, photo stamp, or GPS permission behavior. The local sim-company Maestro toolkit already drives a technician day on Simulator, but it is not a documented App Store / TestFlight release gate, and coverage of settings, auth edges, overlay/GPS assertions, and exploratory QA is incomplete.

## What Changes

- Extend `scripts/sim-company/maestro/` into a full technician-app suite (login, forgot password, today’s route, en_route, visit form, gallery photos + overlay meta, chemicals/notes/checklists, day complete, settings, language en/es, logout) with JUnit + screenshots from one command (`npm run qa:ios`).
- Add stable `testID`s in the technician app where selectors are unstable (no product behavior changes except test harness visibility).
- Document a release **checklist** plus a **local wrapper** that blocks `eas submit` if the last Maestro run failed or is missing; a person still submits.
- Add exploratory checklist (`docs/qa/app-tecnico.md`) and exploratory prompt (`docs/qa/exploratory-prompt.md`); update `docs/QA.md`.
- Artifacts stay local (prefer `/Volumes/extension`); **no** paid EAS, **no** EAS Workflow, **no** Maestro in CI.

### Non-goals

- Replacing Playwright web E2E (KAN-65).
- Paid EAS / Maestro cloud / device farm.
- Automatic App Store submit; migrations; admin menu items; customer data.
- Fixing product bugs found by the suite (report only; trivial testIDs OK).

### Cost / migration

- **Migration:** none. **Monthly cost:** $0 (local Simulator + free Maestro CLI).

## Capabilities

### New Capabilities

- `technician-native-qa`: Maestro release-gate suite, submit wrapper, and exploratory QA docs for the technician app on iOS Simulator against the `qa-sim-*` tenant only.

### Modified Capabilities

- _(none)_

## Impact

- `scripts/sim-company/maestro/**`, `scripts/sim-company/technician-day.sh`, new submit-gate wrapper, root `package.json` scripts.
- Minimal `technician-app` `testID` additions (auth, tabs, settings, job photos meta).
- `docs/QA.md`, `docs/qa/*`, `specs/KAN-68-maestro-eas-native/`.
- No admin-portal, Supabase, Vercel, or Stripe changes.
