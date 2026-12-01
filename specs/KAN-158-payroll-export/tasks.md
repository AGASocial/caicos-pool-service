# KAN-158 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-158

> Gabriel approved this spec on 1 Dec 2026, 1:25 PM CT (America/Chicago), all eight recommendations. Product code is on `feat/kan-158-payroll-export`. Still no migration, and KAN-157 is not edited from this ticket.

## Docs (this branch)

- [x] Spec drafted (`spec.md`: existing behavior, Análisis UX previo, AC-1..19, AC-UX-1..5, data model & API, open questions)
- [x] Technical plan (`plan.md`)
- [x] Decision log (`decisions.md`, ADR-001..013, all Accepted)
- [x] Tasks linked to Jira (`tasks.md`)
- [x] Spec approved by Gabriel (1 Dec 2026, 1:25 PM CT; answers to the eight open questions recorded in `spec.md`; ADRs set to Accepted)
- [ ] Add the KAN-158 row to the `specs/README.md` index when the docs PR merges (not done in this draft; the index file is outside this folder)

## Implementation (only after approval)

Preferred order: KAN-157 merged and its migration applied by KAN-157. KAN-158 tolerates missing extras columns, so this is not a hard block.

- [ ] **No migration.** Confirm the product PR adds no file under `supabase/`, no env var, no feature flag. Rollback: N/A — no migration. Never apply or edit KAN-157's migration from this ticket.
- [ ] Pure helpers: `payroll-rates.ts` (as-of rule, Chicago day cutoff), `payroll-dates.ts` (previous Monday–Sunday), extend `payroll-export.ts` (route, ids, rates, extras, totals in cents, new CSV columns, extended summary block)
- [ ] `payroll-xlsx.ts` + add the server-side spreadsheet dependency (audit and size gates in `plan.md`)
- [ ] Extend `GET /api/reports/jobs/payroll`: `technician_id`, `route_id` (400 / 404), `format=xlsx`, history read, graceful extras (`42703` retry, `warnings`), `rowCount`, 422 over the row cap, filename suffixes
- [ ] `/payroll` page: filters in the URL, default range, summary cards, per-technician totals, rows table (cards at 375 px), downloads (CSV, Excel), all states from the UX analysis
- [ ] i18n en/es `payroll_*` keys (reuse `payrollExportCsv`, `dateFrom`, `dateTo`, `applyFilters`, `loading`)
- [ ] Temporary entry points: **Payroll** action on `/team`; `/reports` payroll control links to `/payroll` with the current range. `Navigation.tsx` unchanged unless KAN-213 is already on `develop`, in which case un-hide reserved **Nómina** and drop the `/team` action
- [ ] Use `PageHeader`; use KAN-214 `DataTable` / `EmptyState` / `Skeleton` only if that kit has already merged, otherwise existing table / `LoadingState` / inline empty
- [ ] Unit tests mapped to ACs (see the traceability table in `spec.md`): `payroll-export`, `payroll-rates`, `payroll-dates`, `payroll-xlsx`, route tests, page / `/team` / `/reports` component tests, `Navigation.test.tsx` (no `/payroll` link), i18n parity
- [ ] `web-design-guidelines` and `cadenza-ux` review of the new UI files
- [ ] `npm run lint`, `tsc`, `npm test`, `npm run build` in `admin-portal/` (build gate)
- [ ] E2E `admin-portal/e2e/payroll-export.spec.ts` against Development, QA / qa-billing tenants only, no customer email, no real charges; update the existing payroll e2e in `payroll-photos.spec.ts` for the new Reports entry point; screenshots at 375 and 1280
- [ ] MP4 recorded, pushed to `e2e-media`, and embedded in the **product** PR (not in the docs PR)
- [ ] Product PR to `develop`, then `develop` → `main`; Vercel production READY; smoke `/login` 200, `/api/billing/plans` 200, unauthenticated `GET /api/reports/jobs/payroll` 401
- [ ] As-built section + PR / Jira links updated (include library choice, audit result, 50 000-row measurement, and any deltas such as an `.xlsx` row cap)
- [ ] Status → Built; Jira → Done

## Follow-ups owned by other tickets (not this one)

- KAN-213: if it lands after this page, un-hide **Nómina** `/payroll` in the sidebar under **Equipo y nómina** and remove the temporary `/team` action. If it lands first, this ticket does that un-hide.
- KAN-157: writes and edits the job extra amounts; this ticket only reads them.
- KAN-159: billing-exception audit ("serviced without a price") and its UI.
- KAN-214 / KAN-215: component kit and preview → confirm → result flow; optional for this ticket, never blockers.
- Ops agent (Phase C): a tool that calls the same endpoint, later.
