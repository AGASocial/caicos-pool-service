# KAN-158 — Decision log

ADR-style entries. Chronological.

**Approved 1 Dec 2026, 1:25 PM CT (America/Chicago),** Gabriel via Cadenza, including all eight recommendations in `spec.md`. Every ADR below is **Accepted**.

---

## ADR-001: New office page at `/payroll`, using the reserved Nómina route

**Status:** Accepted

### Context

KAN-213 (approved 29 Nov 2026) reserves **Nómina** `/payroll` under **Equipo y nómina** / **Team & payroll**, hidden until KAN-158 ships. Today payroll is only a download button on `/reports`, with no preview. The office needs to see which jobs and amounts go into the file, and where money is missing, before they download it.

### Options

1. Keep the single download button on `/reports` and add more query options there.
2. A new page at `/payroll` with filters, a preview, and downloads.
3. A modal or Sheet on `/reports`.

### Decision

Option 2. The page lives at the reserved `/payroll` route, title **Nómina** / **Payroll**, gated by `report.view`. Filters live in the URL so a view can be bookmarked and shared inside the office.

### Consequences

- Positive: room for a real preview (cards, totals, rows) and for filters; matches the approved IA; reports page stays about performance.
- Negative / follow-ups: one more page to test at three widths; it needs an entry point until KAN-213 shows the sidebar item (ADR-010).

---

## ADR-002: Extend the existing payroll API; no parallel `/api/payroll`

**Status:** Accepted

### Context

`GET /api/reports/jobs/payroll` already exists on `develop` with auth, `report.view`, company scoping, a 93-day cap, paging, CSV with BOM, JSON, and tests. KAN-157 also plans to append its columns to this same export.

### Options

1. Add `GET /api/payroll` with the new behavior and leave the old route.
2. Extend the existing route with optional params and a new format.
3. Rewrite the existing route and break the current CSV.

### Decision

Option 2. Add `technician_id`, `route_id`, and `format=xlsx` to the existing route. `date_from`, `date_to`, `locale`, `tz`, `summary`, the caps, and the first five CSV columns keep their meaning. `completed` in the JSON keeps its meaning (the unfiltered stats figure) and a new `rowCount` reports the filtered count. The existing `X-Payroll-*` headers stay.

### Consequences

- Positive: one place for security and tests; existing consumers keep working; KAN-157 and KAN-158 do not diverge.
- Negative / follow-ups: the route grows (filters, history, xlsx), so the pure logic stays in `src/lib/payroll-*.ts` helpers. If KAN-157 and KAN-158 overlap in the same PR window, whichever lands second rebases the payroll tests.

---

## ADR-003: Technician and route filters are optional; default is all technicians

**Status:** Accepted

### Context

The Friday payroll file covers every technician who worked that week. Sometimes the office needs one technician or one route (for example to check or correct a single person's week). The ticket asks for a filter by technician, date range, and optionally route.

### Options

1. Technician required.
2. Technician optional (default all), route optional.
3. Separate "all technicians" and "one technician" endpoints.

### Decision

Option 2. `technician_id` and `route_id` are optional UUIDs that must belong to the caller's company; malformed ids return 400 and unknown or foreign ids return 404 (never another company's data). With a route filter, jobs without a route (typical for ad-hoc jobs) are excluded; without it they are included with an empty Route cell. There is no "ad-hoc only" filter in this ticket.

### Consequences

- Positive: the common case is one click; a single-person file is one dropdown; the URL captures the filter.
- Negative / follow-ups: a user who wants only ad-hoc jobs cannot filter for them yet. The `summary` JSON field is derived from rows when a filter is set because `get_job_report_stats` cannot filter by route.

---

## ADR-004: Money columns, extras contract, and totals

**Status:** Accepted

### Context

The file must show property, customer price, technician pay, and priced extras when they exist. KAN-156 shipped the property rates. KAN-157 is approved but **not merged**: it adds `cadenza_service_jobs.extra_customer_price` and `extra_technician_pay` (`NUMERIC(10,2) NULL`, `>= 0`, office-only) and plans to append them to the existing payroll JSON/CSV, one pair of amounts per job, not a line-item catalog. This ticket must not build or apply KAN-157.

### Options

1. Property rates only; wait for KAN-157 before showing extras at all.
2. Property rates, plus extras read from the job columns when they exist and blank otherwise.
3. Create the extras columns in this ticket.

### Decision

Option 2. CSV / `.xlsx` columns are appended after the existing five: Route, Customer Price, Technician Pay, Extra Customer Price, Extra Technician Pay, Customer Total, Technician Total. `Technician Total = (technician_pay ?? 0) + (extra_technician_pay ?? 0)` and `Customer Total` likewise, in integer cents, with source cells left blank when unset. If a query on the extras columns fails with `42703` (undefined column), the export retries without them, leaves them blank, and adds `warnings: ['extras_unavailable']` (SCHEMA_PENDING-graceful); the whole export never fails because of them. The JSON keeps KAN-157's key names `extra_customer_price` and `extra_technician_pay`; new fields are camelCase like the existing row fields. Spreadsheets carry no raw UUIDs; JSON includes `jobId`, `technicianId`, `propertyId`, and `routeId` for preview links. KAN-157's own append at positions 6–7 is superseded by positions 9–10 here so related money columns sit together.

### Consequences

- Positive: independent of KAN-157's timing; same data contract; no migration.
- Negative / follow-ups: JSON key style is mixed (snake_case extras, camelCase the rest) to avoid rewriting an approved contract; it can be unified in a later cleanup. A job with nothing set exports a total of `0.00`, which can look like "pay is zero"; the preview's **Pay not set** badge and card cover that (open question 7). Whichever of KAN-157 / KAN-158 merges second updates the CSV header test.

---

## ADR-005: Property rates resolved as of the job's `scheduled_date` from price history

**Status:** Accepted

### Context

Property `customer_price` and `technician_pay` change over time (KAN-156 logs every change in `cadenza_property_price_history`). Payroll for a past week must reflect what the property paid *then*, not whatever it pays today. Payroll keys on `scheduled_date`, and the business time zone is `America/Chicago`.

### Options

1. Use the property's current values.
2. Resolve from history as of the job date; fall back to the current value if there is no history.
3. Snapshot rates onto the job (a new column) when it completes.

### Decision

Option 2, with one refinement. For job date D, the cutoff is the start of the next Chicago calendar day. The value is the last history row for that property and field before the cutoff (`new_value`, where `null` means cleared and shows blank); if there is none but later rows exist, it is the earliest later row's `old_value`; if the property has no history for the field, the current column is used. The refinement (step 4) goes beyond "fall back to current if no history": without it, a single price change made after the job would silently reprice the earlier job. No snapshot column, no migration. The read is company-scoped, in chunks, and writes nothing.

### Consequences

- Positive: payroll for a past week stays stable when prices change later; no schema change; auditable through the existing history.
- Negative / follow-ups: history exists only since KAN-156 shipped, so older changes are not reconstructable (old jobs show the earliest recorded value). If the office ever needs an immutable record (for example after payroll is closed), a snapshot on the job would be a separate ticket with a migration and its own approval.

---

## ADR-006: Ship CSV and Excel (`.xlsx`) from the same rows; server-side library

**Status:** Accepted

### Context

The existing CSV (UTF-8 BOM, CRLF) already opens in Excel. Spreadsheets configured with a comma decimal separator can read CSV amounts as text, and a second sheet of per-technician totals is useful for the Friday run. The ticket allows CSV or Excel.

### Options

1. CSV only.
2. CSV (default) plus `.xlsx` with the same columns and a totals sheet.
3. `.xlsx` only.

### Decision

Option 2. `format=csv` stays the default; `format=xlsx` adds a workbook with sheet 1 **Payroll** / **Nómina** (the twelve columns) and sheet 2 **Totals** / **Totales**. Money cells are numeric with a `"$"#,##0.00` format; unset cells are empty. The writer is `exceljs`, used only from the API route on the Node runtime (not in the browser bundle). Gates when adding it: `npm audit --omit=dev` clean for it, function size and a 50 000-row synthetic export within limits; otherwise swap to a smaller maintained writer behind `buildPayrollXlsx`. Text cells are never formula cells and get the same leading-character neutralization as CSV.

### Consequences

- Positive: the office can open either file; true numbers for locales with comma decimals; totals ready for payroll review.
- Negative / follow-ups: one new server dependency to maintain; `.xlsx` generation costs more memory than CSV at 50 000 rows (measured during implementation, and recorded in **As built**).

---

## ADR-007: No database migration in this ticket

**Status:** Accepted

### Context

Everything needed already exists: `cadenza_service_jobs.route_id`, `cadenza_routes`, KAN-156 property rates, and price history. The only data not yet present is KAN-157's extras, which belong to KAN-157. Production and Development share one database.

### Options

1. Add snapshot columns, a payroll table, or an RPC.
2. Read-only: reuse existing tables, tolerate missing extras columns.

### Decision

Option 2. No migration, no new table, no RLS change, no RPC, no flag, no Vercel env var. This ticket never applies or edits KAN-157's migration. Rollback is **N/A — no migration**.

### Consequences

- Positive: nothing to apply to the shared database; trivially reversible; no coordination with prod data.
- Negative / follow-ups: row building happens in the route (reads jobs, then history), not in SQL. If volume ever makes that slow, a read-only SQL function or view could be a later, separately approved change.

---

## ADR-008: Keep `report.view`; no new `payroll` entitlement

**Status:** Accepted

### Context

The payroll API already requires `report.view`, which `owner`, `admin`, and `operations` have and `technician` does not. This matches the approved KAN-213 role table for Nómina.

### Options

1. Add a `payroll` resource to `entitlements.ts`.
2. Keep `report.view` for both the page and the API.

### Decision

Option 2. Both use `report.view`. Nothing in `entitlements.ts` changes.

### Consequences

- Positive: no entitlement migration or role matrix change; technicians stay excluded by the existing gate.
- Negative / follow-ups: if the business later wants "can see reports but not pay", that needs its own resource and approval.

---

## ADR-009: Preview on `/payroll` is read-only, not the KAN-215 preview → confirm → result flow

**Status:** Accepted

### Context

The UX standard requires preview → confirm → result (with undo) for bulk or money-changing writes, modeled on KAN-156 price-bulk and extracted by KAN-215. The payroll page shows a preview of what a file will contain, but writes nothing: no job, price, or payroll record is created, changed, or deleted, and no email is sent.

### Options

1. Wrap the export in the KAN-215 confirm flow.
2. Read-only preview with two download actions, and no confirm step.

### Decision

Option 2. There is nothing to confirm or undo. AC-UX-5 says so explicitly. If a future ticket stores payroll runs or "closes" a pay period, that ticket uses the KAN-215 flow.

### Consequences

- Positive: faster Friday workflow; no dependency on KAN-215.
- Negative / follow-ups: the file reflects server state at download time, so edits between preview and download change the file; **Apply** reloads the preview.

---

## ADR-010: Temporary entry points via `/team` and `/reports` until KAN-213 shows the sidebar item

**Status:** Accepted

### Context

KAN-213 owns the approved IA and reserves **Nómina** `/payroll`, hidden until KAN-158 ships. Its product code is not built (it waits on KAN-212, now shipped, and KAN-214). The current sidebar is the KAN-212 version: section **Equipo y nómina** exists but holds only **Equipo**. Standing rule: no new menu item without justification in the SDD and ADR.

### Options

1. Add **Nómina** to the current sidebar now, inside the existing **Equipo y nómina** section.
2. Add no sidebar item. Add a **Payroll** action on `/team` and make the `/reports` payroll control open `/payroll` with its date range. Deep links work.
3. Hide the page entirely until KAN-213 ships.

### Decision

Option 2 while KAN-213 is not in the tree: this ticket does not touch `Navigation.tsx`. The `/team` action sits next to the existing invite action in `PageHeader`. The Reports control becomes a link (new test id) and no longer downloads directly. If KAN-213 has already shipped when this product PR is written, this ticket un-hides the reserved **Nómina** item and removes the `/team` action (KAN-213: hidden until KAN-158). If this page ships first, KAN-213 un-hides the item later and removes the `/team` action. The Reports shortcut may stay either way. Option 1 is a legitimate alternative (the item is already approved) and is raised to Gabriel as open question 6, but it moves part of KAN-213's chrome earlier.

### Consequences

- Positive: no new menu item and no IA debate; the office finds payroll from the two places they already use.
- Negative / follow-ups: two temporary entry points to remove or revisit when KAN-213 lands; the existing payroll e2e test that clicked the old Reports button is updated.

---

## ADR-011: Include completed jobs with unset pay; completed-only status filter

**Status:** Accepted

### Context

Not every property has a technician pay or extras yet. Dropping those jobs would hide completed work; failing the export would block payroll. Skipped, cancelled, pending, unassigned, and soft-deleted jobs are not payroll work, and the current API already excludes them.

### Options

1. Exclude jobs with unset pay.
2. Include them with blank cells and count them in the preview.
3. Add other statuses (skipped, cancelled) to the file.

### Decision

Options 2 and "completed only". Jobs with unset technician pay, unset extras, or unset customer price are included with blank cells. The preview counts jobs with **technician pay** unset (**Jobs with pay not set**) so gaps are visible. Auditing "serviced without a price" is KAN-159.

### Consequences

- Positive: no completed work is silently dropped; the office can find gaps before paying.
- Negative / follow-ups: a blank pay cell must be handled by hand; the totals show `0.00` for it (see ADR-004).

---

## ADR-012: Default range is the previous Monday–Sunday in `America/Chicago`

**Status:** Accepted

### Context

Payroll is weekly. The business time zone is `America/Chicago` (used by `payroll-export.ts` and `technician-map.ts`). There is no per-company time zone column, and the Monday digest's `America/New_York` is not appropriate here.

### Options

1. Current week to date.
2. Previous full Monday–Sunday in `America/Chicago`.
3. Last 7 days.

### Decision

Option 2 on a first visit without query params, computed by a pure, tested helper. The user can change it and the choice lives in the URL. The rate cutoff and the date column use Chicago calendar days. `tz` only affects how Completed Time is displayed, and the page omits it so files are identical regardless of the viewer's device. This default is an open question for Gabriel (question 4).

### Consequences

- Positive: the default matches a weekly run and is stable and testable.
- Negative / follow-ups: a company whose payroll week differs will change the range each time; a per-company setting would need a column, which this ticket does not add.

---

## ADR-013: Refuse to truncate: 422 above the row cap

**Status:** Accepted

### Context

The current handler pages up to 50 000 rows and stops silently at that number. A payroll file that is cut short without warning is worse than no file.

### Options

1. Keep the silent cap.
2. Return 422 `PAYROLL_TOO_LARGE` when more than 50 000 rows match.
3. Raise the cap.

### Decision

Option 2. The handler reads until a page is short or `MAX_ROWS + 1` rows exist. The 93-day range cap and the 50 000-row cap stay. The page explains how to narrow the filters.

### Consequences

- Positive: payroll data is never silently incomplete.
- Negative / follow-ups: a very large company must split ranges or use the technician or route filters. Behavior change for any existing caller that relied on truncation (none known).
