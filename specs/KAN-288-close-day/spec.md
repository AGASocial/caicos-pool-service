# KAN-288 — No close-day action on technician Jobs

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-288 |
| **Epic** | [KAN-28](https://agasocial.atlassian.net/browse/KAN-28) |
| **Related** | [KAN-68](https://agasocial.atlassian.net/browse/KAN-68); narrative in `docs/specs/FEATURE-TECHNICIAN-APP.md` Journey 2 step 16; `docs/business/IMPLEMENTATION-ROADMAP.md` End-of-Day; FINDINGS.md #1 (was tracked as KAN-276) |
| **Status** | Draft — specs only; Gabriel approves before code |
| **PR** | _(none yet — docs branch only)_ |

> Privacy: no customer or staff data. Use QA Sim fixtures only.
> No secrets. This branch adds **no app code, no migrations applied, no DB writes**.

## What exists today (inventory, `origin/develop`)

| Piece | Today | Gap |
|-------|-------|-----|
| **Jobs tab progress** | `technician-app/app/(app)/(tabs)/index.tsx` — card “Daily Progress” / `jobs.jobsCompleted` = `{completed} of {total}` where `completed` counts **only** `status === 'completed'` (~L103–104, ~L308–322) | No button, sheet, or confirm to “close the day” |
| **Closed-for-day helper** | `lib/jobStatusDisplay.ts` `isJobClosedForDay` = `completed \|\| skipped` | Progress UI does **not** use this helper for the numerator |
| **Maestro** | `scripts/sim-company/maestro/04-close-day.yaml` asserts `N of N jobs completed` + no Start Service; comment: no dedicated close-day action | Automation treats progress card as the gate |
| **QA checklist** | `docs/qa/app-tecnico.md` §8: “Close day \| No dedicated button today — progress card is the gate” | Documents the gap |
| **Older narrative** | FEATURE-TECHNICIAN-APP Journey 2 ends “End of day: 22 of 22 completed ✓”; IMPLEMENTATION-ROADMAP lists **End-of-Day Summary** (“Show N of N completed ✓”, ready to sync) | Product story expected a wrap-up moment |
| **Admin visibility** | Live Status Board (`admin-portal` dashboard, KAN-64) shows per-job Done / Skipped / etc.; Jobs + Reports pages list visit outcomes | No separate “tech closed day” event today — and **none required** if we prefer no migration |

### Evidence (KAN-68 run)

- `/Volumes/extension/agent-logs/kan-68.log` — BUG: no end-of-day close action; only Daily Progress N of N; severity minor.
- Screenshot: `/Volumes/extension/cadenza-sim/runs/2026-12-14_171815-tech1/screenshots/04-close-day-summary.png`

## Problem

After finishing the route, technicians only see a progress card. Older specs describe an end-of-day moment (summary / confirmation). There is no explicit close-day action, so techs get no guided wrap-up and QA has to treat “N of N” as a proxy.

## Scope

### In scope

- Close-day flow on the technician **Jobs** tab: summary of today’s visits (completed / skipped / still open), confirm action, success state.
- Clarify what is **recorded** (prefer: nothing new in DB — job statuses already are source of truth) and what the **admin portal** already shows (Live Status Board / Jobs) — **no new admin menu items**.
- Align when the action is enabled (all jobs closed-for-day vs only when all completed).
- EN/ES copy; Maestro + `docs/qa/app-tecnico.md` §8 updates.
- Prefer **no migration**.

### Non-goals

- New admin-portal sidebar / menu item.
- Payroll export changes (KAN-158) or new billing rules.
- Forcing techs to close the day before clock-out at OS level.
- Auto-sync redesign (offline queue stays as today).
- Applying migrations from this docs branch.

## Análisis UX previo

Required before implementation. Gabriel must approve before coding.

### Usuario y momento

- **Who:** Field technician at the end of the scheduled day (or when the route is fully handled).
- **Moment:** Jobs tab (`(tabs)/index.tsx`, `testID="tech-jobs-screen"`) after visits are completed or skipped.
- **Admin:** Owner/ops already watching Live Status Board / Jobs — they do **not** get a new page from this ticket.

### Job story

When I have finished (or skipped) today’s stops, I want a clear close-day summary and confirmation, so I know the route is wrapped and the office can see every visit outcome without me wondering if I “forgot” something.

### Flujo (AC-UX-1)

1. Tech is on Jobs tab. Progress card shows counts.
2. When **every** today’s assigned job is closed-for-day (`completed` or `skipped`), a primary **Close day** / **Cerrar día** action appears (on the progress card or directly under it) — `testID="tech-close-day"`.
3. If any job is still open (`pending` / `en_route` / `in_progress`), Close day is hidden or disabled; helper text explains remaining stops.
4. Tap Close day → summary sheet/modal (`testID="tech-close-day-sheet"`):
   - Completed: N
   - Skipped / can't-service: M
   - Still open: 0 (if enabled correctly)
   - Short list of property labels (customer name or address — from already-loaded job cards; QA Sim data only in tests)
5. Confirm → success state (“Day closed” / “Día cerrado”); sheet dismisses; Jobs tab shows a closed badge/state for today until the calendar day rolls or jobs reload for a new date.
6. Cancel → sheet closes; no state change.
7. Confirm does **not** change job rows again (already completed/skipped). Prefer **no** new server write (ADR-001).

### Dónde vive en la navegación (AC-UX-2)

- Technician app: **Jobs** tab only (existing progress card area).
- Admin portal: **reuse** Dashboard Live Status Board + Jobs/Reports. **No** new `Navigation.tsx` item. **No** new Settings page required for v1.

### Text wireframe (AC-UX-3)

Jobs tab (~375):

```
| Today's schedule                      |
| Daily Progress                        |
| 5 of 5 jobs completed                 |
| [========== 100% ==========]          |
| [ Close day ]                         |
```

Sheet:

```
| Close day?                            |
| Completed: 4                          |
| Skipped: 1                            |
| Open: 0                               |
| • Stop A — Completed                  |
| • Stop B — Skipped                    |
| …                                     |
| [ Cancel ]  [ Confirm close ]         |
```

Admin (existing — no new menu):

```
| Dashboard → Live Status Board         |
| Tech row: all Done / Skipped          |
| Jobs → filter date/tech               |
```

### Empty / loading / error / offline / permission (AC-UX-4, AC-UX-5)

| State | What the user sees |
|-------|--------------------|
| **Empty day (0 jobs)** | Existing `jobs.noJobsToday`; Close day **not** offered (nothing to close) |
| **Partial day** | Close day disabled/hidden; copy: finish or skip remaining visits |
| **Loading jobs** | Existing list spinner/refresh; Close day not tappable until list settled |
| **Confirm success** | Toast/banner or sheet success; Jobs shows closed-for-today indicator |
| **Confirm with race (new open job appeared)** | Re-check on confirm; if open jobs exist, error and dismiss confirm |
| **Offline** | Summary still works from in-memory/cached jobs; success is local UX; admin sees server state when sync already applied per visit |
| **Permission** | N/A (no new device permission) |

### Copy (en / es)

| Key (suggested) | English | Español |
|-----------------|---------|---------|
| `jobs.dailyProgress` (existing) | Daily Progress | Progreso del día |
| `jobs.jobsCompleted` (existing) | {completed} of {total} jobs completed | … |
| `jobs.closeDay` (new) | Close day | Cerrar día |
| `jobs.closeDayTitle` (new) | Close day? | ¿Cerrar el día? |
| `jobs.closeDayConfirm` (new) | Confirm close | Confirmar cierre |
| `jobs.closeDaySuccess` (new) | Day closed. Great work. | Día cerrado. Buen trabajo. |
| `jobs.closeDayBlocked` (new) | Finish or skip remaining visits first. | Termina o omite las visitas pendientes primero. |
| `jobs.closeDayCompleted` (new) | Completed | Completadas |
| `jobs.closeDaySkipped` (new) | Skipped | Omitidas |
| `jobs.closeDayOpen` (new) | Still open | Aún abiertas |

## Requirements

1. Add Close day entry point on Jobs tab when all of today’s jobs satisfy `isJobClosedForDay`.
2. Summary sheet lists counts + per-job closed status from data already loaded for the list.
3. Confirm: **recommended** — local UX acknowledgment only (AsyncStorage / in-memory flag keyed by `technician_id` + local calendar date). **No** new table. Job statuses remain the system of record for the office.
4. Admin visibility: document that office uses Live Status Board + Jobs (existing). No new menu items.
5. Update Maestro `04-close-day.yaml` to tap Close day when present (after N of N), assert sheet + success; keep progress assertion.
6. Update `docs/qa/app-tecnico.md` §8.
7. Prefer aligning progress numerator with closed-for-day (**open question** — see recommendation).

## Acceptance criteria

- [ ] **AC-UX-1:** Flow matches Análisis UX (summary → confirm → success).
- [ ] **AC-UX-2:** Jobs tab only; **no** admin `Navigation.tsx` item.
- [ ] **AC-UX-3:** Wireframe-level Close day control + sheet.
- [ ] **AC-UX-4:** Blocked / empty / race / offline states as table.
- [ ] **AC-UX-5:** en/es keys for new strings.
- [ ] **AC-1:** Close day available only when every today’s job is completed or skipped.
- [ ] **AC-2:** Summary shows completed / skipped / open counts correctly.
- [ ] **AC-3:** Confirm does not require a new DB table (v1); no migration applied.
- [ ] **AC-4:** Admin can still see outcomes via existing Live Status Board / Jobs (documented; no new menu).
- [ ] **AC-5:** Maestro `04-close-day` exercises the new control; checklist §8 updated.
- [ ] **AC-6:** Cancel leaves day unclosed (local flag unset).

## Open questions (each with recommendation)

1. **Persist “day closed” on the server?**  
   **Recommendation:** **No** for v1. Visits already have `completed` / `skipped`. A `cadenza_technician_day_closures` table would need **REQUIERE APROBACIÓN DE GABRIEL (BD compartida)** — only if ops later need an audit timestamp independent of last job update. Prefer local UX flag.

2. **Should Daily Progress count skipped as “done”?**  
   **Recommendation:** **Yes** — use `isJobClosedForDay` for the progress numerator (or show “N of N closed” copy). Today only `completed` counts, so a day of skips never reaches “N of N completed” and would block Close day if we keyed only off that string. Close-day enablement must use closed-for-day regardless; aligning the progress card avoids Maestro/copy confusion.

3. **Allow Close day with open jobs (mark rest skipped)?**  
   **Recommendation:** **No.** Skipping is an explicit can't-service / skip path per job. Close day is confirmation, not bulk skip.

4. **Where does admin “see” close-day?**  
   **Recommendation:** Existing Dashboard Live Status Board + Jobs for the date — all stops Done/Skipped. Do **not** add a menu item. Optional later: ops-agent tool read of open visits (already exists) — out of scope.

## Migration

**None recommended.** Optional deferred SQL in `plan.md` only if Gabriel rejects local-only acknowledgment.
