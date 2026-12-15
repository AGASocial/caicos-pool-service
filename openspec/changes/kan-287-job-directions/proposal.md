# Proposal

Jira: https://agasocial.atlassian.net/browse/KAN-287 · Epic KAN-28 · Related: KAN-68 (bug found in Maestro run)

## Why

The DIRECTIONS control on technician job detail is a non-interactive `View`, so taps never open Maps. Technicians must leave the app and retype the pool address.

## What Changes

- Make DIRECTIONS a `Pressable` that opens platform maps via `Linking` using property `lat`/`lng` when present, else address, with a clear unavailable fallback.
- Add `testID="job-directions"` and en/es error copy; update QA checklist §5.
- **No** migration. Add `LSApplicationQueriesSchemes` only if `canOpenURL` requires it.

### Non-goals

- In-app Mapbox turn-by-turn; geocoding backfill; admin menu; app code on this docs branch.

### Cost / migration

- **Migration:** none. **Monthly cost:** $0.

## Capabilities

### New Capabilities

- `technician-job-directions`: job detail DIRECTIONS opens external maps/navigation for the stop.

### Modified Capabilities

- _(none)_

## Impact

- `technician-app/app/(app)/job/[id].tsx`, optional small helper + unit tests, optional `app.json` plist, `docs/qa/app-tecnico.md`.
- Gabriel approves SDD before implementation.
