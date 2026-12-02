# KAN-159 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-159 |
| **Status** | Drafted — awaiting Gabriel's approval |

## Approach

Docs first. Product code starts only after Gabriel approves `spec.md` and its open questions.

This ticket is **read-only** and introduces **no database migration**. It reuses the rate-as-of and date-range helpers shipped in KAN-158 (`payroll-rates.ts`, `payroll-dates.ts`) and the route-stop schedule helpers already on `develop` (`route-stop-schedule.ts`, `schedule.ts`).

### Implementation order (after approval)

1. **Pure exception engine (`admin-portal/src/lib/billing-exceptions.ts`) — no I/O.**
   - Types for inputs (properties, jobs, routes, route stops, schedule segments, price history) and outputs (`BillingExceptionsResponse`, `UnpricedServiceRow`, `PricedNoServiceRow`, `InactiveServicedRow`, `WowVarianceRow`, `BillingExceptionType`).
   - `previousPeriodRange(dateFrom, dateTo)`: computes inclusive length $N$ and returns `{ from: addCalendarDays(dateFrom, -N), to: addCalendarDays(dateFrom, -1) }`.
   - `isPropertyExpectedInRange(propertyId, dateFrom, dateTo, activeStopsByProperty, segmentsByStop, jobsInRange)`:
     - Checks if any non-deleted job for `propertyId` exists in `[dateFrom, dateTo]` (`pending`, `in_progress`, `skipped`, `cancelled`, `completed`).
     - Checks if any active, non-deleted route stop for `propertyId` matches at least one calendar day in `[dateFrom, dateTo]` using `pickSegmentForDate` + `stopMatchesDate` (falling back to the stop's own `day_of_week`, `service_frequency`, `week_ordinal` if no segment exists).
   - `computeBillingExceptions(input)`:
     - Reuses `resolveRateAsOf` and `businessDayEndUtc` from `src/lib/payroll-rates.ts` and `toCents` from `src/lib/property-pricing.ts`.
     - Computes all four lists deterministically (sorted by date / customer name / id) and `counts`.
2. **API route (`admin-portal/src/app/api/reports/billing-exceptions/route.ts`).**
   - `GET` only. `createAuthenticatedRouteClient()` → 401 if no user → read `cadenza_profiles` for `company_id` and `role` → 404 if no company → `hasEntitlement(role, 'report', 'view')` → 403 if false.
   - Validate `date_from`, `date_to` (`isValidDate`, `from <= to`, span ≤ 93 days via `payroll-export.ts` / `payroll-rates.ts`) and optional `type` → 400 on invalid input.
   - Compute `[prev_from, prev_to]` via `previousPeriodRange`.
   - Read company-scoped data (all queries explicitly `.eq('company_id', companyId)` in addition to RLS):
     - `cadenza_properties` (`id`, `customer_name`, `address`, `city`, `state`, `zip`, `is_active`, `customer_price`, `technician_pay`).
     - `cadenza_service_jobs` (`id`, `property_id`, `route_id`, `status`, `scheduled_date`, `job_source`) with `is_deleted = false` and `scheduled_date` in `[prev_from, date_to]` (paged in 1000-row chunks).
     - `cadenza_routes` (`id`, `name`, `is_active`) with `is_deleted = false`.
     - `cadenza_route_stops` (`id`, `route_id`, `property_id`, `day_of_week`, `service_frequency`, `week_ordinal`) with `is_deleted = false` for those routes, and `cadenza_route_stop_schedules` (`route_stop_id`, `effective_from`, `effective_until`, `day_of_week`, `service_frequency`, `week_ordinal`) with `is_deleted = false`.
     - `cadenza_property_price_history` (`id`, `property_id`, `field`, `old_value`, `new_value`, `created_at`) for the relevant `property_id`s in chunks of ~200 (1000-row pages), ordered by `created_at`, `id` — same pattern as KAN-158.
   - Run `computeBillingExceptions`, filter lists if `type` is set (keeping `counts` populated), return JSON with `Cache-Control: no-store`.
3. **Client hook (`admin-portal/src/lib/billing-exceptions-client.ts`).**
   - TanStack Query hook `useBillingExceptions(filters)` calling `GET /api/reports/billing-exceptions`.
4. **Admin page (`admin-portal/src/app/[locale]/(dashboard)/invoices/exceptions/page.tsx`).**
   - Wrapped in `EntitlementGate resource="report" action="view"`.
   - `PageHeader` with title **Excepciones** / **Exceptions**.
   - URL-synced filters (`date_from`, `date_to`, `type`), defaulting to `previousWeekRange(chicagoToday())` from `payroll-dates.ts`.
   - Four summary cards + four sections (desktop table at ≥768/1280 px, stacked cards at 375 px), deep links to `/properties/[id]` and `/jobs/[id]`, all controls `min-h-11`.
   - If KAN-214 has already merged when implementation starts, use `DataTable`, `EmptyState`, `Skeleton`, and optionally `Tabs`; otherwise use existing table markup, `LoadingState`, and inline empty states.
5. **Temporary entry points.**
   - `/payroll` (`src/app/[locale]/(dashboard)/payroll/page.tsx`): add a secondary link/button to `/invoices/exceptions?date_from=...&date_to=...`.
   - `/reports` (`src/app/[locale]/(dashboard)/reports/page.tsx`): add a link to `/invoices/exceptions?date_from=...&date_to=...`.
   - `Navigation.tsx`: **not** modified unless KAN-213 + KAN-205 have already un-hidden the **Customer billing** section on `develop`, in which case un-hide **Excepciones** and drop the temporary `/payroll` action.
6. **i18n** — add `billingExceptions_*` keys to `admin-portal/messages/en.json` and `admin-portal/messages/es.json`.
7. **Tests & quality gates** — Jest unit/route/component tests, i18n parity, `npm run lint`, `tsc`, `npm test`, `npm run build` in `admin-portal/`, `web-design-guidelines` + `cadenza-ux`, then Playwright E2E against Development.

## Files to add / touch (after approval)

| Action | File | Purpose |
|--------|------|---------|
| Add | `admin-portal/src/lib/billing-exceptions.ts` | Pure exception rules, previous-period helper, expected-visit helper |
| Add | `admin-portal/src/lib/billing-exceptions-client.ts` | TanStack Query hook for `/api/reports/billing-exceptions` |
| Add | `admin-portal/src/app/api/reports/billing-exceptions/route.ts` | Read-only `GET` API route (`report.view`, company-scoped) |
| Add | `admin-portal/src/app/[locale]/(dashboard)/invoices/exceptions/page.tsx` | On-screen exceptions audit page |
| Touch | `admin-portal/src/app/[locale]/(dashboard)/payroll/page.tsx` | Temporary link to `/invoices/exceptions` with current date range |
| Touch | `admin-portal/src/app/[locale]/(dashboard)/reports/page.tsx` | Link to `/invoices/exceptions` with current date range |
| Touch | `admin-portal/messages/en.json`, `admin-portal/messages/es.json` | `billingExceptions_*` copy |
| Add | `admin-portal/src/lib/__tests__/billing-exceptions.test.ts` | Unit tests for all 4 rules + edge cases |
| Add | `admin-portal/src/app/api/reports/billing-exceptions/__tests__/route.test.ts` | API route tests (auth, entitlement, validation, isolation, read-only) |
| Add | `admin-portal/src/app/[locale]/(dashboard)/invoices/exceptions/__tests__/page.test.tsx` | Page component tests |
| Touch | `admin-portal/src/components/__tests__/Navigation.test.tsx` | Assert no `/invoices/exceptions` sidebar link while 213+205 unshipped |
| Add | `admin-portal/e2e/billing-exceptions.spec.ts` | Playwright E2E with known-bad QA fixtures, 375 & 1280 screenshots |

## Reusing `payroll-rates.ts` and `payroll-dates.ts`

- **Default range:** `previousWeekRange(chicagoToday())` from `src/lib/payroll-dates.ts` (exact same previous Mon–Sun `America/Chicago` default as `/payroll`).
- **Previous period for WoW:** `addCalendarDays` from `src/lib/payroll-rates.ts` computes `[prev_from, prev_to]` with zero timezone drift.
- **Rate as of date:** `resolveRateAsOf(historyRows, currentValue, businessDayEndUtc(dateYmd))` from `src/lib/payroll-rates.ts` resolves:
  - `customer_price` as of `job.scheduled_date` for `unpriced_service`,
  - `customer_price` as of `date_to` for `priced_no_service`,
  - `customer_price` and `technician_pay` as of `prev_to` and `date_to` for `wow_variance`.
- **Money comparison:** `toCents` from `src/lib/property-pricing.ts` avoids float drift when checking `>= $0.01`.

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| False positives in `priced_no_service` for one-off or seasonal priced properties | Restrict to properties expected in the range via an active route stop schedule or a scheduled job. |
| Route stop schedule mismatch (monthly `week_ordinal` or effective-dated segment change) | Reuse `pickSegmentForDate` + `stopMatchesDate` and cover monthly + mid-range segment changes in unit tests. |
| Cross-company data leakage | User JWT only (no `supabaseAdmin`), RLS plus explicit `.eq('company_id', companyId)` on every table, two-tenant E2E. |
| Technicians viewing prices | Gate both page and API with `report.view` (office-only), never `property.view`. |
| KAN-157 extras columns missing on DB | Do not depend on extras columns; if ever read later, use the same `42703`-tolerant pattern as KAN-158. |
| Accidentally exposing Customer billing nav before KAN-205 | Do not touch `Navigation.tsx`; assert absence in `Navigation.test.tsx`. |

## Test plan

- **Unit (Jest):** `billing-exceptions.test.ts` covering all 4 rules (as-of rates, cleared-in-history, `$0.00` vs `null`, weekly & monthly route stops, effective-dated segments, skipped/cancelled jobs, inactive properties, WoW visit & money thresholds, company isolation).
- **Route (Jest):** `route.test.ts` covering 401, 403 technician, 404 no company, 400 invalid/reversed/>93d dates and invalid `type`, 200 all-types & single-type payloads, `company_id` filtering, and zero write calls.
- **Component (Jest):** page tests (default range, URL sync, clean state, partial empty, error retry, deep links), `/payroll` & `/reports` links, `Navigation.test.tsx`, i18n parity.
- **E2E (Playwright, `admin-portal/e2e/billing-exceptions.spec.ts`):** run locally against Development using QA / `qa-billing` tenants only (no customer email, no real charges). Seed known-bad fixtures so all four lists are non-empty (an unpriced completed job, a priced property with a skipped job or active route stop and no completed job, an inactive property with a completed job, and a property with a WoW price/visit change). Verify counts, deep links, technician 403/gate, two-tenant isolation, es locale. Capture screenshots at **375** and **1280**; record MP4 to `e2e-media` in the later **product** PR (not this docs branch).
- **Build gate:** `npm run lint`, `tsc`, `npm test`, `npm run build` in `admin-portal/`.

## Rollback

**N/A — no migration.** No database schema, RLS policy, env var, or feature flag is added. If needed, the later product PR can be reverted like any standard code change.
