# KAN-64 — Live technician status board

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-64 |
| **Epic** | [KAN-28](https://agasocial.atlassian.net/browse/KAN-28) |
| **Related** | [KAN-213](https://agasocial.atlassian.net/browse/KAN-213) (navigation IA: the board already lives on **Hoy** / `/dashboard`; approved, not yet built); [KAN-162](https://agasocial.atlassian.net/browse/KAN-162) (swap the Hoy technician map from MapLibre to Mapbox; out of scope here); [KAN-210](https://agasocial.atlassian.net/browse/KAN-210) (route-wide property map; out of scope); [KAN-147](https://agasocial.atlassian.net/browse/KAN-147) (read-only companies can still view the board) |
| **Status** | Built |
| **PR** | Product: [#101](https://github.com/AGASocial/caicos-pool-service/pull/101) → `develop`; release: [#102](https://github.com/AGASocial/caicos-pool-service/pull/102) → `main` |

> Privacy: no customer or staff data in this file. Details in Jira.
>
> This spec uses generic language only ("the office", "the technician", "QA Property A"). Fixtures for a later implementation pass use QA / `qa-billing` tenant names, never real customer or staff data.

Gabriel approved the original idea on 29 Oct 2026 (see Jira). This SDD formalizes that idea under the later product rules (Análisis UX previo, numbered AC, no new menu items, no migration applied from a docs branch) and records **what is already on `develop` / production** versus the remaining gaps. Approving this spec is approval to close those gaps and then mark the ticket Built — not to start from a blank board or to apply the schema again.

## What already exists on `develop`

Most of the Jira scope is already shipped on `develop` (and production, because the shared database migration was applied). There is no `specs/KAN-64-*` folder yet, and Jira is still **To Do**.

| Piece | Today |
|-------|-------|
| **Schema** | Migration `supabase/migrations/20261029200000_live_status_board.sql` adds `en_route` to `cadenza_service_jobs.status`, column `en_route_at`, index `idx_cadenza_service_jobs_status_board`, and publishes `cadenza_service_jobs` and `cadenza_service_reports` on `supabase_realtime`. It is already applied on the shared project `ejhrfnauifgvopshnnuv` (remote version `20261029195128`). There is **no** rollback file under `supabase/migrations/rollback/`. |
| **Technician app** | Job detail shows **Voy en camino / On my way** (`testID="job-on-my-way"`) when the job is `pending`. It writes `status = 'en_route'` and `en_route_at = now()`. **Start service** can still be used without first marking en route. |
| **Admin Hoy** | `LiveStatusBoard` is rendered on `/dashboard` (`DashboardClient`) for office roles only (`owner` / `admin` / `operations`). Technicians never see it. It lists today's jobs (`businessToday()`, America/Chicago), grouped by technician, with route and technician filters, relative times ("2m ago" / "hace 2m"), and live updates via Realtime. |
| **Plan gate** | `GET /api/billing/plan-features` exposes `features.live_status_board`. Default: off for `plan_free`, on for `plan_necessary_month` and `plan_pro_month` (and any other non-free plan). An explicit `live_status_board` flag in the plan's `features` JSON wins. The free-plan card offers **Upgrade now** to `/billing/plans`. |
| **Tests** | Unit tests for label/time helpers in `LiveStatusBoard.test.ts`. Plan-features unit tests. Playwright coverage is embedded in the known-flaky `full-flow` / live-status-board path, not a dedicated spec. |
| **Sibling, not this ticket** | `TechnicianMap` sits above the board on Hoy and uses `cadenza_technician_locations` (separate migration). Swapping MapLibre → Mapbox is [KAN-162](https://agasocial.atlassian.net/browse/KAN-162). |

## Análisis UX previo

### Usuario y momento

The **office** (owner, admin, or operations) opens **Hoy** in the morning and throughout the day to see, without calling, which technicians are on the way, on site, or done with today's visits. This is not for technicians (they already have the job detail actions). It is not a replacement for the jobs list, the open-issues inbox, or the technician GPS map.

### Job story

When I am in the office and technicians are already in the field, I want to see each technician's live job status for today on Hoy, so that I know who is on the way, who is on site, and who has finished, without phoning them.

### Flujo

1. The technician opens a pending job and taps **Voy en camino / On my way** (optional; they may also start service directly).
2. The job becomes `en_route` with `en_route_at` set. The office board updates in place and shows **En camino / On the way** plus a relative time.
3. The technician starts service. The job becomes `in_progress`. The board shows **En sitio / On site**, using the report arrival time for "hace Xm" when it exists.
4. The technician finishes. The job becomes `completed`. The board shows **Completado / Done**, using the report departure time when it exists.
5. The office can filter the list by route or technician. A company on the Free plan sees an upgrade card instead of the list.

### Dónde vive en la navegación

- **No new sidebar item and no new route.** [KAN-213](https://agasocial.atlassian.net/browse/KAN-213) already reserves the board as the first region of **Hoy** (`/dashboard`, existing **Hoy / Today** menu item). This ticket must not add "Tablero" / "Live board" to the sidebar and must not create `/live-status` or similar.
- Technician actions stay on the existing job detail in the technician app. No new technician-app tab.
- The GPS map on Hoy is a sibling component, not a second live-board page, and is out of scope here.

### Wireframe (texto)

Office, Hoy, 1280 px (board only; map and other Hoy cards stay as they are):

```
Hoy / Today
─────────────────────────────────────────────────────────────
Tablero en vivo / Live Status Board          [All routes ▾] [All technicians ▾]
Real-time job status for today

  Technician A                         3 jobs
    QA Property A    100 QA Way        hace 2m   En camino
    QA Property B    200 QA Way        hace 15m  En sitio
    QA Property C    300 QA Way        hace 1h   Completado

  Technician B                         1 job
    QA Property D    400 QA Way                  Pendiente
```

375 px: title and description stack above the two full-width filters (`min-h-11`); technician groups and job rows stack; times and badges stay on the trailing edge; names and addresses truncate, they do not overflow.

Free plan (any width): same title, short upgrade message, primary **Actualizar ahora / Upgrade now** to `/billing/plans`. No job list.

### Estados: vacío / carga / error / prohibido / solo lectura

| State | What the user sees |
|-------|--------------------|
| **Loading (plan check)** | Board card with a centered spinner, no job rows. |
| **Loading (jobs)** | Board chrome and filters visible; centered spinner in the body. |
| **Empty** | "No hay trabajos programados para hoy / No jobs scheduled for today" when today has no jobs, or when filters match none. |
| **Error (jobs or plan check)** | A short in-card error and a **Reintentar / Retry** control. Do not fail open (show the paid board) or fail silently (empty list that looks like no work). |
| **No plan access** | Upgrade card (existing copy, tightened if needed). No job names or addresses. |
| **Forbidden / technician** | The board is not rendered on Hoy at all. |
| **Read-only company** | The board stays visible and live (it is read-only already). Upgrade and billing links follow existing read-only billing rules. |
| **Realtime drop** | Keep the last good list, do not flash empty; the next successful load or event refreshes it. |

### Copy (en / es)

Existing keys, plus the gaps called out in the recommendations:

| Key / string | en | es |
|--------------|----|----|
| `liveStatusBoard` | Live Status Board | Panel de Estado en Vivo |
| `liveStatusBoardDescription` | Real-time job status for today (recommended tighten; today it mentions location) | Estado de los trabajos de hoy en tiempo real |
| `statusOnTheWay` | On the way | En camino |
| `statusOnSite` | On site | En sitio |
| `statusDone` | Done | Completado |
| `statusPending` | Pending | Pendiente |
| `statusSkipped` | Skipped | Omitido |
| `statusCancelled` (new if we surface cancelled) | Cancelled | Cancelado |
| `allRoutes` / `allTechnicians` | All routes / All technicians | Todas las rutas / Todos los técnicos |
| `noJobsForToday` | No jobs scheduled for today | No hay trabajos programados para hoy |
| `timeNow` / `timeMinutesAgo` / `timeHoursAgo` | now / {minutes}m ago / {hours}h ago | ahora / hace {minutes}m / hace {hours}h |
| `upgradeForLiveStatus` | Upgrade to Standard or Pro to access the live status board | Actualiza a Standard o Pro para acceder al panel de estado en vivo |
| `upgradeNow` | Upgrade Now | Actualizar ahora |
| Hardcoded today: `"Unassigned"`, `"job"` / `"jobs"` | Unassigned / 1 job / N jobs | Sin asignar / 1 trabajo / N trabajos |
| New: board load error + retry | Couldn't load today's status. Retry. | No se pudo cargar el estado de hoy. Reintentar. |

Technician app: keep the existing `jobDetail.onMyWay` / `jobDetail.startService` strings.

### ¿Lo puede hacer el agente de operaciones?

Read-only questions about today's board ("who is on the way?") may later be answered by the ops agent from the same company-scoped data. This ticket does not add tools, writes, or emails for the agent.

### Criterios UX

- **AC-UX-1:** The board is only on Hoy (`/dashboard`). There is no new sidebar item and no new route. Asserted in `Navigation.test.tsx` (no `/live-status` or "Tablero" / "Live board" link) and by visual E2E on Hoy.
- **AC-UX-2:** Office users see technician groups, status badges, relative times, and route/technician filters. Technicians never see the board. Free-plan office users see the upgrade card, not the list.
- **AC-UX-3:** Empty, loading, and error states match the table above. Error is visible and retryable. Empty is not used as a stand-in for an error.
- **AC-UX-4:** 1280 px keeps filters on the header row; 375 px stacks them. Controls are at least `min-h-11`. Job rows truncate rather than overflow. Filters have accessible names (`filterByRoute` / `filterByTechnician`).
- **AC-UX-5:** en/es parity for every board string, including job counts and "Unassigned". The board description does not claim to be the GPS map.

## Problem

The office needs a live, at-a-glance view of today's technicians — on the way, on site, or done — without calling them. The original idea is already largely built, but it never received a formal SDD, Jira is still To Do, a few UX and i18n gaps remain, and there is no dedicated, non-flaky E2E for the board.

## Scope

### In scope

- Formalize the existing Hoy board + technician **On my way** action as v1.
- Close the gaps listed under Requirements (error/retry, status-label fallbacks, i18n leftovers, accessible `min-h-11` filters, dedicated tests).
- Document the already-applied migration. Add a rollback SQL *file* in the product pass if still missing; do not apply a new migration and do not run the rollback.
- Keep the plan gate (Free upsell; paid plans included).

### Non-goals

- A new menu item or a standalone live-board page.
- Re-applying or changing the live-status schema, or adding columns, unless a later approved question requires it.
- The Hoy GPS map, Mapbox migration (KAN-162), or the all-properties route map (KAN-210).
- Customer emails, SMS, or push notifications when a technician changes status.
- Changing job workflow beyond the existing On my way / Start service / complete path.
- Building KAN-213's full Hoy layout rewrite (pending/incidents card order). This ticket only guarantees the board stays the live-status region on Hoy.

## Requirements

1. **Placement.** Office-only card on `/dashboard`. No new navigation item and no new route.
2. **Technician action.** From a pending job, the technician can mark **On my way**, which sets `en_route` + `en_route_at`. Starting service without that step remains allowed and must still show **On site**.
3. **Today, company-scoped.** The list is today's jobs in America/Chicago (`businessToday()`), `is_deleted = false`, limited to the caller's company (RLS plus explicit `company_id` wherever a server query is used).
4. **Status display.** En route / on site / done use `en_route_at`, report `arrival_time`, and report `departure_time` for relative times when present. If the status is `en_route`, `in_progress`, or `completed` but the matching timestamp is missing, still show the correct status label (not "Pending") and omit the time.
5. **Grouping and filters.** Group by technician (unassigned is a labeled group). Filter by route and by technician. Relative times use the existing now / Xm / Xh copy.
6. **Live updates.** Subscribe to Realtime on `cadenza_service_jobs` and `cadenza_service_reports` and refresh the affected rows or reload today's list. A dropped subscription must not wipe the last good list.
7. **Plan gate.** Free plan: upgrade card, no job rows. Necessary / Standard / Pro (and any non-free plan unless `features.live_status_board` is explicitly false): full board. A failed plan-features request shows the error/retry state, not a silent grant or a silent hide.
8. **Read-only.** Viewing the board is allowed when the company is read-only. The technician **On my way** / start actions stay blocked by existing job-update rules when they should be.
9. **No customer messages.** This ticket never emails or texts customers or technicians. No new kill-switch env var is required.
10. **No new migration.** Do not add or apply schema changes in this pass. Describe the existing migration in `plan.md`.

## Acceptance criteria

- **AC-1.** A technician can mark a pending job On my way. The job's `status` becomes `en_route` and `en_route_at` is set. The office board for a paid plan shows **On the way** / **En camino** with a relative time once Realtime (or the next load) lands.
- **AC-2.** Starting service without On my way still moves the job to `in_progress` and the board shows **On site** / **En sitio**. Completing the visit shows **Done** / **Completado**.
- **AC-3.** The board lists only the caller's company's jobs for today (America/Chicago). Another company's jobs never appear. Soft-deleted jobs are excluded.
- **AC-4.** Route and technician filters narrow the list. Clearing them restores the full today list. An unassigned job appears under an Unassigned / Sin asignar group.
- **AC-5.** Free-plan office users see the upgrade card and no property names. Paid-plan office users see the list. Technicians do not see the board on Hoy.
- **AC-6.** `en_route` / `in_progress` / `completed` without a timestamp still show the correct status label, not Pending.
- **AC-7.** A failed jobs load or plan-features request shows an error and Retry, not an empty "no jobs" message and not a silently granted board.
- **AC-8.** No new sidebar item or `/live-status` (or similar) route exists. The board remains on `/dashboard`.
- **AC-9.** en/es parity for board strings, including job counts and Unassigned. Description copy does not describe the board as the GPS map.
- **AC-10.** Dedicated Playwright E2E against Development, QA / `qa-billing` only, covers On my way → board badge, filters, free-plan upgrade card (or a mocked plan gate), technician-cannot-see-board, and two-tenant isolation. It does not depend on the flaky `full-flow` live-status path.
- **AC-UX-1…5.** As in Análisis UX previo.

## Data model & API

No new tables or columns. Already on the shared database:

| Object | Role |
|--------|------|
| `cadenza_service_jobs.status` | Includes `en_route` (also `pending`, `in_progress`, `completed`, `skipped`, `cancelled`). |
| `cadenza_service_jobs.en_route_at` | timestamptz, set when the technician marks On my way. |
| `cadenza_service_reports.arrival_time` / `departure_time` | Drive on-site and done relative times. |
| `supabase_realtime` | Already includes `cadenza_service_jobs` and `cadenza_service_reports`. |
| `cadenza_billing_plans.features.live_status_board` | Optional explicit override. |

The board is a client component that reads through the user JWT (`createBrowserClient`) and `GET /api/billing/plan-features`. No new public API is required for v1 gap-fill. If a later change adds a server route, it must use `createAuthenticatedRouteClient()`, office entitlements, explicit `company_id`, and `Cache-Control: no-store`.

## Edge cases

- Technician starts service without On my way: board shows On site, not On the way.
- Job completed with no report departure time: label is Done, time is blank.
- Filters match nothing: empty state, not an error.
- Realtime UPDATE for a job that moved off today: it should disappear on reload; do not leave a stale row after a date change.
- Billing outage during the plan check: error + retry (AC-7), never a leaked paid board on Free.
- Read-only company: board visible; writes stay governed by existing job RLS.
- Known-flaky `full-flow` / live-status-board CI job is not the acceptance test for this ticket.

## Preguntas para Gabriel

> Respondidas el 6 dic 2026: Gabriel aprobó las 9 recomendaciones tal como están escritas.

1. **Keep the board only on Hoy, with no new menu item or page?**
   **Recommendation:** Yes. Matches KAN-213. Do not add Tablero to the sidebar and do not create `/live-status`.
2. **The live-status migration is already applied on the shared database. Leave the schema as is?**
   **Recommendation:** Yes. No new migration. Optionally add a rollback *file* under `supabase/migrations/rollback/` in the product PR for documentation; never run it as part of this ticket.
3. **Is the Hoy GPS map part of this ticket?**
   **Recommendation:** No. It already exists as a sibling on Hoy. MapLibre → Mapbox stays [KAN-162](https://agasocial.atlassian.net/browse/KAN-162). The all-properties route map stays [KAN-210](https://agasocial.atlassian.net/browse/KAN-210). Tighten the board description so it does not claim to be the map.
4. **Plan gate: Free sees an upsell, Necessary / Standard / Pro get the board?**
   **Recommendation:** Keep the current rule (and the explicit `features.live_status_board` override). Unknown non-free plans stay included.
5. **If `GET /api/billing/plan-features` fails, should the board appear anyway (today's fail-open) or show an error?**
   **Recommendation:** Show a retryable error. Do not silently grant access (a Free company could see the list) and do not silently hide it as if there were no jobs.
6. **If a job is `in_progress` or `completed` but the report timestamp is missing, should the badge still say On site / Done?**
   **Recommendation:** Yes. Today's helper falls through to Pending; fix that in the gap pass.
7. **Is remaining work only the gaps, tests, As built, and moving Jira to Done — given v1 already shipped?**
   **Recommendation:** Yes. Do not rebuild the board. After this spec is approved, implement the gap list, add the dedicated E2E, fill As built, and close KAN-64.
8. **Should cancelled jobs on today's list show a Cancelled badge (instead of looking pending)?**
   **Recommendation:** Yes, a quiet outline badge, same as skipped. They stay in the today list so the office can see what will not be visited.
9. **Any customer or technician email/SMS when status changes?**
   **Recommendation:** No in this ticket. [KAN-209](https://agasocial.atlassian.net/browse/KAN-209) covers customer service SMS later and would ship behind a flag that is off by default.

## AC → test traceability

| AC | Tests |
|----|--------|
| AC-1 | Technician job-detail unit/component or existing app test for On my way; `admin-portal/e2e` dedicated live-status spec (QA tenants) |
| AC-2 | Board label tests + E2E start-service without On my way |
| AC-3 | Board query / company isolation E2E (two QA tenants) |
| AC-4 | Component tests for filters and Unassigned group; E2E filter smoke |
| AC-5 | Plan-features unit tests (already present, keep); component test for upgrade card; Navigation or dashboard test that technicians do not render `LiveStatusBoard` |
| AC-6 | Extend `LiveStatusBoard.test.ts` label cases |
| AC-7 | Component test for error + retry; plan-features failure does not set access true |
| AC-8 | `Navigation.test.tsx` (no live-board sidebar route) |
| AC-9 | i18n parity check for board keys, including new count/unassigned/error strings |
| AC-10 | New `admin-portal/e2e/live-status-board.spec.ts` (or equivalent), Development + QA / `qa-billing` only |
| AC-UX-1…5 | Navigation test, 375/1280 E2E screenshots, i18n parity, error/empty/upgrade states |

## As built

- **What shipped:** Gap-fill on the existing Hoy (`/dashboard`) Live Status Board only. A failed `plan-features` request or jobs load now shows an in-card error with a Retry button (no fail-open, no "no jobs" for an error; a failed realtime reload keeps the last good list). Badges follow `job.status` even when `arrival_time`, `departure_time` or `en_route_at` is missing, and cancelled jobs get a quiet Cancelled / Cancelado outline badge. The description is now "Real-time job status for today" / "Estado de los trabajos de hoy en tiempo real". "Unassigned" and the job count are translated (ICU plural, en/es). Both filters are `min-h-11`, full width on mobile, with accessible names, `name` and `autoComplete="off"`. The list has an `aria-live="polite"` region, the pulse icon is `motion-safe`, and times use `tabular-nums`. The plan gate is unchanged. No new menu item or route, no migration, no `supabase/` change, no email or SMS.
- **PR:** Product [#101](https://github.com/AGASocial/caicos-pool-service/pull/101) squash to `develop` (`1de8e3e18b942bb8a847664e1daf8864f01a5430`, 6 Dec 2026, 6:04 PM America/Chicago). Release [#102](https://github.com/AGASocial/caicos-pool-service/pull/102) merge commit to `main` (`1b5528d400b1561ad6d91d7a381a72d38ba1348b`, 6:06 PM America/Chicago).
- **Production:** Vercel `dpl_HechNo1KdSm33fz9ynYDJpkCF4LF` READY, aliased to admin.cadenzaops.com. Inspector: https://vercel.com/agasocial/cadenza.app/HechNo1KdSm33fz9ynYDJpkCF4LF
- **Smoke:** `GET /login` → 307, follow → 200; `GET /api/billing/plans` → 200, 6 plans.
- **E2E:** https://github.com/AGASocial/caicos-pool-service/raw/e2e-media/kan-64-live-status-board.mp4 (e2e-media `489bfc43e2548cce90010b8871fd5b078e5d41da`; 71 s, 1280×800, login not in the recording). Screenshots: `kan-64-live-status-board-1280.png`, `kan-64-live-status-board-375.png` on `e2e-media` and `/workspace/kan-64/`. New `admin-portal/e2e/live-status-board.spec.ts` against Development with `qa-billing` tenants: 8 passed (AC-10).
- **Tests:** lint (0 errors), `tsc --noEmit`, Jest 116 suites / 1029 tests, `npm run build`. New `LiveStatusBoard.component.test.tsx`, extended label unit tests, and a Navigation test asserting no live-board link in any role (AC-8).
- **Notes / deltas from this spec:** Implemented as approved (all 9 recommendations). No rollback file was added for the already-applied `20261029200000` migration (it was optional in ADR-002), so none exists under `supabase/migrations/rollback/`. Filter state stays in component state, not the URL. The shared "Loading..." string was left as is. GitHub Actions did enqueue on #101 and Admin Portal CI, Unit Tests, Lint & Type Check and the Vercel previews passed. The remote `E2E Tests` job failed only on `billing-dunning` and `billing-stripe #5`, which wait for a Stripe webhook that never reaches a preview. Merged with `--admin`, noted on the PR; every `full-flow` live-status test passed in the same run.
