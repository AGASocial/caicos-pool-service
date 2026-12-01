# KAN-158 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-158 |
| **Status** | Approved — 1 Dec 2026, 1:25 PM CT. Product code in progress. |

## Approach

Docs first. Product code starts only after Gabriel approves `spec.md`, and preferably after KAN-157's migration exists on the shared database (see Rollout). This ticket **extends** the payroll export that already exists on `develop`; it does not add a parallel API.

Layers touched: API route, pure helpers, one new admin page plus two small link changes, i18n, tests. **No database, no mobile, no email, no cron.**

Sequence for the product PR:

1. **Pure helpers first (unit-testable, no I/O).**
   - `src/lib/payroll-rates.ts`: `businessDayEndUtc(date)` (start of the next Chicago day as a UTC instant, DST-safe via `Intl`) and `resolveRateAsOf(historyRows, currentValue, cutoff)` implementing the five-step rule in the spec.
   - `src/lib/payroll-dates.ts`: `previousWeekRange(todayYmd)` (previous Monday–Sunday) and `chicagoToday()`, reusing `BUSINESS_TIME_ZONE` from `technician-map.ts` instead of redefining the zone.
   - `src/lib/payroll-export.ts`: extend `PayrollRow`, `mapPayrollRows` (route, ids, rates, extras, totals in integer cents using `toCents` / `fromCents` / `normalizeStored` from `property-pricing.ts`), `buildPayrollCsv` (new columns appended; extended summary block), and add `buildTechnicianTotals(rows)` and `buildPayrollTotals(rows)`.
   - `src/lib/payroll-xlsx.ts`: `buildPayrollXlsx(rows, totals, opts)` returning a `Buffer` (two sheets). Imported only by the route, never by client code.
2. **Route** `src/app/api/reports/jobs/payroll/route.ts`:
   - Parse and validate `technician_id` / `route_id` (UUID shape → 400). Verify each exists in the caller's company (one small select each with `.eq('company_id', companyId)`); otherwise 404.
   - Extend `PAYROLL_SELECT` with `route_id`, `property_id`, the route join, and the property rate columns; add `.eq('technician_id', …)` / `.eq('route_id', …)` when present.
   - Extras: select `extra_customer_price, extra_technician_pay` in a first attempt. On Postgres `42703` (undefined column) for those columns, retry the same query without them, set `warnings: ['extras_unavailable']`, and continue. Any other error stays a 500.
   - History: after the job pages are read, collect distinct `property_id`s, then read `cadenza_property_price_history` (`company_id` filter, `field in ('customer_price','technician_pay')`, `property_id` in chunks of ~200, 1000-row pages, ordered by `created_at`, `id`). If the table is missing, continue with current values and add `rates_current_only`.
   - Row cap: read until a page is short or `MAX_ROWS + 1` rows are collected; more than `MAX_ROWS` → 422 `PAYROLL_TOO_LARGE`.
   - Output: `format=json` (new fields), `csv` (default), `xlsx` (new). Filename suffixes `_technician` / `_route` when filters are set. Keep `Cache-Control: no-store` and the `X-Payroll-Rows` / `X-Payroll-Completed` headers. `completed` stays the unfiltered stats figure; `rowCount` is new.
   - Keep the reconciliation `console.warn` only when no filter is set (a filtered count is expected to differ).
3. **Admin UI.**
   - `src/lib/payroll.ts`: TanStack Query hook (`usePayrollPreview(filters)`) and a `downloadPayroll(filters, format)` helper that fetches, reads the filename from `Content-Disposition`, and saves the blob; errors become toasts.
   - `src/app/[locale]/(dashboard)/payroll/page.tsx` wrapped in `EntitlementGate resource="report" action="view"`, plus small components under `src/components/payroll/` (filters, summary cards, totals table, rows table with a stacked-card variant below 768 px, pager). URL state read with `useSearchParams` and written on **Apply**.
   - Technician options from the existing team data hook and route options from the existing routes list. No new endpoint.
   - `/team`: add the **Payroll** action to the existing `PageHeader` `actions`.
   - `/reports`: replace the direct-download anchor with a `Link` to `/payroll?date_from=&date_to=` using the current Reports date fields, with a new test id (`reports-payroll-link`). Update the existing e2e that clicked `payroll-export-csv` to exercise the download from `/payroll` instead.
   - `Navigation.tsx` is **not** touched.
4. **i18n** keys in `messages/en.json` and `messages/es.json` (`payroll_*`), reusing `payrollExportCsv`, `dateFrom`, `dateTo`, `applyFilters`, `loading`.
5. **Tests** (see Test plan), then lint, `tsc`, `npm run build` (admin-portal build gate), Jest, then Playwright.

If KAN-214 has merged when the product branch is cut, swap the table, empty state, and loading state for `DataTable`, `EmptyState`, and `Skeleton`. If not, use the existing table markup, `LoadingState`, and an inline empty block. This ticket does not wait for KAN-214 or KAN-215, and `PageHeader` (KAN-212) is already on `develop`.

## Components

| Area | Change |
|------|--------|
| DB / migrations | **None.** No migration, no new table or column, no RLS change, no RPC. No SQL in this plan is applied or proposed. KAN-157's migration (`extra_*` columns on `cadenza_service_jobs`) is owned by KAN-157 and is never applied or rewritten here. |
| API / cron | Extend `GET /api/reports/jobs/payroll`: `technician_id`, `route_id`, `format=xlsx`, money / route columns, `rowCount`, `warnings`, 422 on over-cap, graceful extras. No new route, no cron. Entitlement stays `report.view`. |
| Helpers | `payroll-export.ts` extended; new `payroll-rates.ts`, `payroll-dates.ts`, `payroll-xlsx.ts`; `payroll.ts` client hook. |
| Admin UI | New `/payroll` page (preview + two downloads). Temporary entry points: **Payroll** action on `/team` and a link on `/reports`. `Navigation.tsx`, `LayoutWrapper`, and `Navbar` unchanged. en/es keys. |
| Mobile | None. No amounts in the technician app. |
| Email / external | None. No email, no push, no real charges, no new env var, no new feature flag. |
| New dependency | One server-side spreadsheet writer (see below), added to `admin-portal/package.json` only. |

### Spreadsheet library

Recommended: **`exceljs`** — widely used, writes `.xlsx` in Node from a `Workbook` with typed cells, number formats, frozen header rows, and multiple sheets, with no native binaries. It is imported only from the API route (Node runtime), so it is not in any client bundle.

Acceptance gate when adding it (recorded in the PR and in **As built**):

- `npm audit --omit=dev` shows no new high/critical advisory attributable to it.
- The deployed function size and a 50 000-row synthetic export stay within Vercel limits (measured locally with a synthetic QA fixture, not real data).
- If either gate fails, fall back to a smaller maintained writer (for example `write-excel-file`) behind the same `buildPayrollXlsx` signature. Avoid unmaintained `xlsx` (SheetJS CE) builds from npm.

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| **KAN-157 is not merged**, so `extra_*` columns may not exist. | Extras are optional by design: `42703` retry, `warnings: ['extras_unavailable']`, blank cells, totals from base amounts only (AC-7). The product PR is sequenced after KAN-157's migration exists, but nothing breaks if it is not. This ticket never applies or edits KAN-157's migration. |
| **KAN-157 and KAN-158 both edit `payroll-export.ts` and the route**; merge conflicts or a duplicated column set. | Implement KAN-158 on top of KAN-157 once it merges (preferred). If KAN-158 lands first, the row type already carries `extra_customer_price` / `extra_technician_pay` with KAN-157's names, and KAN-157's PR reduces to writing the job columns and UI, then rebasing its payroll test header. KAN-157's CSV append at columns 6–7 is superseded by 9–10 here; the header test is updated by whichever PR lands second. |
| **Price-as-of history edge cases** (only one change after the job, a cleared price, change on the job's own date, DST days, history only since KAN-156). | Explicit five-step rule in the spec; dedicated unit tests for each case including a spring-forward and a fall-back day; the preview is a read-only check; `ratesFrom` in JSON aids debugging. Documented limit for pre-KAN-156 changes. |
| **History read cost** for many properties. | One company-scoped query per ~200 property ids, only for properties present in the result, using the existing `(company_id, property_id, created_at DESC)` index. Bounded by the 93-day / 50 000-row caps. |
| **Large exports** (50 000 rows, `.xlsx` memory). | Existing caps stay. Over-cap returns 422 instead of truncating. `.xlsx` is built from already-mapped rows. Measure a 50 000-row synthetic export during implementation; if it is too slow or large, cap `.xlsx` lower and say so in the 422 message (decision recorded in **As built**). |
| **Formula injection** in route, customer, or technician names. | Already handled by `csvEscape`; the route name column is added to the same path, and `.xlsx` text cells use the same neutralization and are never formula cells. Tests include a route name starting with `=`. |
| **Silent truncation of money data**. | 422 `PAYROLL_TOO_LARGE`; never a partial file (AC-12). |
| **Float drift in money sums.** | All sums in integer cents, converted once for display (AC-5). |
| **Cross-company leakage** through `technician_id`, `route_id`, or history reads. | User JWT only (no service role); RLS plus explicit `company_id` filters on every query; 404 for foreign ids; two-tenant E2E (AC-18). |
| **Unset pay reads as zero in the total.** | Source cells stay blank; the preview badges **Pay not set** and counts them; flagged as an open question for Gabriel. KAN-159 audits "serviced without a price" later. |
| **A bad Reports control change breaks the existing e2e.** | The old test id `payroll-export-csv` is retired deliberately; the existing payroll e2e is updated in the same PR to download from `/payroll`. The API's default CSV behavior stays backward compatible (first five columns unchanged). |
| **Spreadsheet in a comma-decimal locale reads CSV amounts as text.** | `.xlsx` has real numbers; help text on the page. CSV format is not changed. |
| **Adding a menu item by accident.** | AC-UX-1 plus a `Navigation.test.tsx` assertion that no `/payroll` link is rendered until KAN-213. |

## Test plan

- **Unit (Jest, `admin-portal`):**
  - `src/lib/__tests__/payroll-export.test.ts` (extend): new header en/es and order, first five columns unchanged, no UUIDs in CSV, money formatting, totals in cents, blank source cells, `summary=1` block, injection cases (customer, technician, route), BOM and CRLF.
  - `src/lib/__tests__/payroll-rates.test.ts` (new): as-of resolution cases, DST cutoff helper.
  - `src/lib/__tests__/payroll-dates.test.ts` (new): previous Monday–Sunday for each weekday, including Sunday and Monday, and month/year boundaries.
  - `src/lib/__tests__/payroll-xlsx.test.ts` (new): build, read the buffer back, assert two sheets, numeric money cells, empty unset cells, es headers.
  - `src/app/api/reports/jobs/payroll/__tests__/route.test.ts` (extend; the mock chain gains the history table and `in`/`is` methods): filters, 400 / 404 / 401 / 403, extras `42703` retry, history paging, JSON shape, xlsx headers, 422 cap, no write calls on the client, `completed` vs `rowCount`.
  - Component tests for the page (URL round-trip, cards equal `totals`, states), the `/team` action, the `/reports` link, and `Navigation.test.tsx` (no `/payroll` item).
  - i18n parity check for the new `payroll_*` keys.
- **E2E (Playwright, new `admin-portal/e2e/payroll-export.spec.ts`):** local run against Development with QA / qa-billing tenants only, system Chrome, no customer email, no real charges. Seed QA jobs, property rates (with a price change inside the range), and, if the columns exist, extras. Cover: `/payroll` default range, filters and URL round-trip, preview numbers, pay-not-set count, CSV and Excel downloads matching the preview row count, entry points from `/team` and `/reports`, technician access gate, two-tenant isolation with forged ids, es locale, keyboard path. Screenshots at **375** and **1280**. The existing `payroll-photos.spec.ts` payroll test is updated to the new entry point. Record an MP4, push to `e2e-media`, and embed it in the **product** PR (not in this docs PR). Login is trimmed from the public video.
- **Manual / ops (after deploy):** open `/payroll` as a QA office user; download both files and open them in a spreadsheet; confirm `/login` and `/api/billing/plans` return 200; confirm unauthenticated `GET /api/reports/jobs/payroll` returns 401.
- **Quality gates:** `npm run lint`, `tsc`, `npm test`, and `npm run build` in `admin-portal/` before any commit (build gate rule). Run `web-design-guidelines` and `.cursor/skills/cadenza-ux` on the new UI files.

## Rollout

- **Now (this docs branch):** spec, plan, decisions, tasks only. No product code, no migration, no flags.
- **Gate:** Gabriel approved `spec.md` on 1 Dec 2026, 1:25 PM CT (all eight recommendations). ADRs are Accepted. Product code may start.
- **Preferred order:** KAN-157 merges and its migration is applied by KAN-157 on the shared database → KAN-158 product PR to `develop`. The export tolerates missing extras, so KAN-158 is not hard-blocked by KAN-157.
- **Database:** none. There are no feature flags, no Vercel environment variables, and no cron changes for this ticket. Rollback: N/A — no migration. (The product PR itself is reverted like any code change if needed.)
- **Release:** product PR to `develop` after CI and local E2E, then `develop` → `main`. Confirm the Vercel production deployment is READY, then smoke `/login` (200) and `/api/billing/plans` (200), and unauthenticated `GET /api/reports/jobs/payroll` (401).
- **Sidebar:** if KAN-213 is not yet on `develop`, this product PR leaves `Navigation.tsx` unchanged. If KAN-213 is already on `develop`, this PR un-hides the reserved **Nómina** item and removes the temporary `/team` action. If this page ships first, KAN-213 un-hides the item when it lands.
- **Not done by this ticket:** applying or editing KAN-157's migration, touching production environment variables, sending email.
