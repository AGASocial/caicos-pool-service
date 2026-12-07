# KAN-64 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-64 |
| **Status** | Drafted — awaiting Gabriel's approval of `spec.md` |

Docs first. **No product code and no `supabase/` files are added or applied from this docs branch.** Production and Development share one Supabase database. The live-status migration is already applied; this plan does not propose a new one.

## Architecture (already on `develop`)

1. **Technician app** (`technician-app/app/(app)/job/[id].tsx`): `handleOnMyWay` updates `cadenza_service_jobs` to `status = 'en_route'`, `en_route_at = now()` when the job is `pending`. Start service still sets `in_progress` without requiring en route first.
2. **Hoy board** (`admin-portal/src/components/dashboard/LiveStatusBoard.tsx`), rendered from `DashboardClient` when the viewer is not a technician:
   - Checks `GET /api/billing/plan-features` for `features.live_status_board`.
   - Loads today's non-deleted jobs with technician, route, property, and report timestamps (`businessToday()` in America/Chicago).
   - Subscribes to `supabase_realtime` on `cadenza_service_jobs` and `cadenza_service_reports`.
   - Groups by technician; filters by route and technician; relative times via existing i18n keys.
3. **Plan gate** (`admin-portal/src/app/api/billing/plan-features/route.ts`): `getLiveStatusBoardAccess` — Free default off, `plan_necessary_month` / `plan_pro_month` default on, explicit `features.live_status_board` wins, any other plan id defaults on.
4. **Schema (already applied):** `supabase/migrations/20261029200000_live_status_board.sql` (remote version `20261029195128` on `ejhrfnauifgvopshnnuv`). Widens the status CHECK, adds `en_route_at`, adds `idx_cadenza_service_jobs_status_board`, and publishes jobs + reports on `supabase_realtime`. **Do not re-run this migration.**

## Proposed work after approval (gap-fill only)

No new migration. Product PR (later, not this branch) should:

- Fix status-label fallbacks (`en_route` / `in_progress` / `completed` / `cancelled` must not render as Pending when timestamps are missing).
- Replace fail-open plan-features handling with a visible error + Retry (AC-7).
- i18n for hardcoded "Unassigned" and "job"/"jobs"; tighten `liveStatusBoardDescription` so it does not claim to be the GPS map; add accessible names on the filters.
- Raise filter controls to `min-h-11`; keep 375 stacked / 1280 header-row layout.
- Optionally add the missing rollback *file* `supabase/migrations/rollback/20261029200000_live_status_board_rollback.sql` (drop publication membership only if safe, drop index, drop `en_route_at`, restore the previous status CHECK). Document that it is unsafe if any `status = 'en_route'` rows exist. Do not apply it.
- Add component tests, extend label unit tests, add `Navigation.test.tsx` assertions, and a dedicated Playwright spec against Development with QA / `qa-billing` tenants only. Do not rely on `full-flow` (known flake: live-status-board).
- Leave `TechnicianMap` and KAN-162 / KAN-210 untouched.
- Leave `Navigation.tsx` unchanged.

## Risks

| Risk | Mitigation |
|------|------------|
| Re-applying the existing migration on the shared DB | This ticket must not run or rewrite the applied SQL. Docs branch adds no `supabase/` files. |
| Accidental new sidebar item | AC-UX-1 / AC-8 + `Navigation.test.tsx`. |
| Treating a billing outage as "no jobs today" or as a paid grant | AC-7: explicit error + retry. |
| Flaky full-flow E2E used as the only proof | AC-10: dedicated spec. |
| Scope creep into the GPS map | Non-goal; KAN-162 / KAN-210. |
| Customer notifications bolted on | Non-goal; no emails in this ticket. |

## Test plan

- Unit: `LiveStatusBoard.test.ts` status/time cases including missing timestamps and cancelled; `plan-features` access matrix (already present).
- Component: upgrade card, error/retry, filters, unassigned group, board absent for technicians.
- `Navigation.test.tsx`: no live-board route or extra sidebar item.
- i18n parity for board keys.
- Playwright: `admin-portal/e2e/live-status-board.spec.ts` against Development, QA / `qa-billing` only, no customer email, no real charges. Screenshots at 375 and 1280; MP4 on `e2e-media` in the later product PR.

## Rollout

- **Now (this docs branch):** spec, plan, decisions, tasks only. No app code, no `supabase/` files, no migration applied, no PR to `develop`.
- **Gate:** Gabriel approves `spec.md` (including the open questions). ADRs move from Proposed to Accepted.
- **After approval:** gap-fill PR to `develop`, then `develop` → `main`. No schema apply. Confirm Vercel production READY and smoke `/login` plus `/api/billing/plans`. Fill As built and move Jira to Done.
