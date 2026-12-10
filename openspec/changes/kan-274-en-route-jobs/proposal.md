# KAN-274: en_route jobs show as Pending, can't be continued and drop out of overdue

Jira: https://agasocial.atlassian.net/browse/KAN-274 · Epic KAN-28 · Found in the QA Sim Pools run (test tenant only).

## Why

When a technician taps **On My Way**, the job's status becomes `en_route`. The rest of the technician app only knows `pending` and `in_progress`:

- The job card shows **Pending**, and the job can't be opened again to continue (`isJobActionable` is false).
- An `en_route` job from an earlier day disappears from the overdue list (the query filters `pending`, `in_progress`).
- Calendar dots don't count it as open.
- `ServiceJob['status']` in `lib/database.types.ts` leaves out `en_route`, so TypeScript can't catch any of this.

The database (`20261029200000_live_status_board.sql`) and the admin Live Status Board already support `en_route`.

## What changes

- Add `en_route` to the technician app's `ServiceJob['status']` type.
- `en_route` counts as actionable and open. The card shows an **On the way / En camino** badge and offers **Start service**.
- The overdue query includes `en_route`.
- On job detail, **On My Way** stays hidden once the job is `en_route`, and **Start service** stays available (already the case today; covered by a test).
- New en/es copy: `jobs.statusEnRoute`.

## Non-goals

- No change to the admin portal, the database or RLS.
- No "undo On My Way" action.
- KAN-275 (Directions button) and KAN-276 (close the day) are separate changes.

## Capabilities

- `technician-job-status` (new): how the technician app treats each job status in lists, overdue and calendar.

## Impact

- Technician app only: `lib/database.types.ts`, `lib/jobStatusDisplay.ts`, `components/JobCardFooter.tsx`, `app/(app)/(tabs)/index.tsx`, i18n messages, tests.
- No migration. Cost $0. Ships with the next technician app build (EAS / OTA).

## Approval

Waiting for Gabriel's approval before implementation.
