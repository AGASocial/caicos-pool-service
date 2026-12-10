# Design: KAN-274 en_route jobs

## Context

`en_route` was added to the database for the Live Status Board (Oct 2026). The technician app writes it in `handleOnMyWay` (`app/(app)/job/[id].tsx`) but every read-side helper still assumes the older five statuses.

## UX analysis

- Who: a technician between stops, often driving and glancing at the phone.
- Today: after On My Way, going back to the list shows **Pending** with no action. Re-opening the job is the only way to continue, and if the day rolls over the job disappears entirely.
- After: the card shows **On the way** (blue badge, the same `onMyWayButton` colour used by the On My Way button) above a **Start service** action. That tells the technician where they left off and what to tap next.
- Copy: en "On the way", es "En camino". These are short enough for the 375 px card.
- Accessibility: the badge text is real text (screen-reader friendly); the action keeps the existing 44 px touch target.

## Decisions

### ADR-001: Treat en_route as actionable, using the Start label
Accepted (pending approval). `en_route` means the technician has not started the service yet, so the next action is **Start service** (not "Continue"). Alternative considered: a "Continue" label. Rejected because nothing has been recorded yet.

### ADR-002: Show the status badge next to the action for en_route
Accepted (pending approval). Today an actionable card shows only the action button. For `en_route` we also show a small "On the way" badge, so the technician can tell it apart from `pending`. Pending and in-progress cards stay as they are.

### ADR-003: One status list for queries
Accepted (pending approval). Export `OPEN_JOB_STATUSES = ['pending', 'en_route', 'in_progress']` from `lib/jobStatusDisplay.ts` and use it in `isJobOpen`, `isJobActionable` and the overdue `.in('status', …)` query, so they can't drift apart again.

## Risks

- Offline queue: if On My Way is queued offline, the local job state is already set to `en_route` by `setJob`; no change.
- Other screens that compare `status === 'pending'` (job detail L1186) keep working; the type change makes any missed comparison a compile error rather than a silent bug.

## Rollback

Revert the commit. No data or schema changes.
