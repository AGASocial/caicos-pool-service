# KAN-159 — Decision log

ADR-style entries. Chronological.

**Status:** Drafted — awaiting Gabriel's approval. Every ADR below is **Proposed** until Gabriel approves `spec.md`.

---

## ADR-001: Use the reserved `/invoices/exceptions` page route

**Status:** Proposed

### Context

KAN-213 (approved 29 Nov 2026) reserves `/invoices/exceptions` (**Excepciones** / **Exceptions**) for KAN-159 under **Facturación al cliente** / **Customer billing**. `/billing` is Cadenza's own SaaS plan and must never be used for customer billing.

### Options

1. Put the page at `/reports/billing-exceptions`.
2. Put the page at the reserved `/invoices/exceptions` route.
3. Embed the exception lists inside `/payroll`.

### Decision

Option 2. The page lives at `/invoices/exceptions` with `PageHeader`, `EntitlementGate resource="report" action="view"`, URL-synced filters, and a default range of previous Monday–Sunday (`America/Chicago`, max 93 days).

### Consequences

- Positive: matches the approved KAN-213 IA; no future URL migration or redirect when KAN-205 ships.
- Negative / follow-ups: needs temporary entry points until KAN-213 + KAN-205 un-hide the **Customer billing** sidebar section (ADR-002).

---

## ADR-002: No new sidebar item; temporary entry points from `/payroll` and `/reports`

**Status:** Proposed

### Context

KAN-213 is not yet built on `develop`, and KAN-205 (customer invoicing) owns un-hiding the **Facturación al cliente** / **Customer billing** sidebar section. Adding a sidebar item now would either invent a leftover menu entry or prematurely expose an empty invoicing section.

### Options

1. Add **Excepciones** to the current sidebar now.
2. Leave `Navigation.tsx` untouched and add contextual links from `/payroll` (Friday workflow) and `/reports` (Performance), forwarding `date_from` and `date_to`.
3. Ship the page with no UI links until KAN-205 lands.

### Decision

Option 2. While KAN-213 + KAN-205 have not made **Facturación al cliente** visible, `Navigation.tsx` is unchanged and temporary links live on `/payroll` and `/reports`. If KAN-213 + KAN-205 have already landed when implementation starts, un-hide the reserved **Excepciones** item and drop the temporary `/payroll` action (keeping `/reports` optional).

### Consequences

- Positive: zero sidebar bloat; natural Friday workflow from `/payroll` and `/reports`.
- Negative / follow-ups: temporary `/payroll` link to remove once KAN-205 un-hides the sidebar section.

---

## ADR-003: Reuse `report.view` entitlement (office-only)

**Status:** Proposed

### Context

`entitlements.ts` grants `report.view` to `owner`, `admin`, and `operations` only. `technician` has `property.view` but must never see prices (KAN-204).

### Options

1. Gate on `property.view`.
2. Reuse `report.view` for both `/invoices/exceptions` and `GET /api/reports/billing-exceptions`.
3. Add a new `invoice.*` entitlement resource now.

### Decision

Option 2. Both page and API require `report.view` (401 unauthenticated, 403 technician, company-scoped).

### Consequences

- Positive: consistent with `/reports` and `/payroll`; no `entitlements.ts` churn before KAN-205.
- Negative / follow-ups: if KAN-205 later introduces granular `invoice.*` permissions, this route can adopt them then.

---

## ADR-004: API at `GET /api/reports/billing-exceptions` (not `/api/invoices/*`)

**Status:** Proposed

### Context

KAN-205 will own the `/api/invoices/*` API prefix for customer invoicing. This ticket is a read-only reporting/audit endpoint gated by `report.view`.

### Options

1. `GET /api/invoices/exceptions`.
2. `GET /api/reports/billing-exceptions?date_from=&date_to=&type=`.

### Decision

Option 2. Returns JSON with counts and lists (all four types or one filtered `type`). No CSV/xlsx download in this ticket.

### Consequences

- Positive: keeps `/api/invoices/*` clean for KAN-205; aligns with `/api/reports/jobs/payroll`.
- Negative / follow-ups: page path (`/invoices/exceptions`) and API path (`/api/reports/billing-exceptions`) use different prefixes, which is minor and intentional.

---

## ADR-005: Serviced without a price uses as-of `customer_price`; extras do not substitute

**Status:** Proposed

### Context

KAN-156 stores `customer_price` and `cadenza_property_price_history`; KAN-158 shipped `resolveRateAsOf` and `businessDayEndUtc`. KAN-157 (job extras) is not merged.

### Options

1. Check current `cadenza_properties.customer_price` only.
2. Resolve `customer_price` as of `job.scheduled_date` via `resolveRateAsOf`; ignore missing KAN-157 extras columns and do not let extras substitute for a missing base `customer_price`.

### Decision

Option 2. Completed, not-deleted jobs in the range where `customer_price` as of `scheduled_date` is `null` appear in `unpriced_service`. `technician_pay` "pay not set" stays on `/payroll`.

### Consequences

- Positive: historically accurate; independent of KAN-157 merge timing.
- Negative / follow-ups: history only exists since KAN-156 shipped (same known limit as KAN-158).

---

## ADR-006: Priced without service is expected-only; skipped/cancelled jobs count

**Status:** Proposed

### Context

Some active properties have a `customer_price` on file (e.g., seasonal or one-off clients) but are not on an active route and have no job scheduled in a given week.

### Options

1. Flag every active priced property with zero completed jobs in the range.
2. Flag only active priced properties that were **expected** in the range (active route stop schedule matching a day in the range, OR any scheduled job in the range) and have zero completed not-deleted jobs.

### Decision

Option 2. Weekly (`day_of_week`) and monthly (`week_ordinal` + `day_of_week`) route stops are evaluated via `cadenza_route_stop_schedules` (`pickSegmentForDate` + `stopMatchesDate`) with fallback to `cadenza_route_stops`. A `skipped` or `cancelled` scheduled job counts as expected and appears in `priced_no_service` if there is no completed job.

### Consequences

- Positive: eliminates weekly noise from unscheduled/seasonal properties while still catching missed, skipped, and cancelled visits.
- Negative / follow-ups: requires reading routes, stops, and schedule segments in addition to jobs.

---

## ADR-007: Inactive client with service checks completed, not-deleted jobs on `is_active = false` properties

**Status:** Proposed

### Context

A technician may complete a job on a property that was recently deactivated (`cadenza_properties.is_active = false`).

### Options

1. Flag any job (including pending/cancelled) on an inactive property.
2. Flag completed, not-deleted jobs in the range whose property has `is_active = false`.

### Decision

Option 2. Focuses the Friday billing audit on actual completed work that may need reactivation or billing review.

### Consequences

- Positive: high signal, directly actionable.
- Negative / follow-ups: relies on current `is_active` state (there is no `is_active` history table).

---

## ADR-008: Week-over-week variance compares equal-length periods with ≥ 1 visit or ≥ $0.01 threshold

**Status:** Proposed

### Context

The office wants to spot unexpected changes in visit counts or effective rates without reviewing every unchanged property.

### Options

1. Percentage threshold (e.g. >10% change).
2. Fixed materiality threshold: completed visit count differs by `>= 1`, OR `customer_price` / `technician_pay` (as of each period end) differs by `>= $0.01` (including set/cleared), across properties with a completed job or priced expected visit in either period.

### Decision

Option 2. Compares `[date_from, date_to]` ($N$ days) against the immediately preceding $N$ days, using integer cents for money comparisons.

### Consequences

- Positive: catches every real price adjustment (even `$0.50` bulk changes from KAN-156) and every missed/extra visit.
- Negative / follow-ups: after a large bulk price update, many properties will appear in `wow_variance` for one week (which is also a useful verification).

---

## ADR-009: Purely computed, read-only; no dismissal, no migration, no export

**Status:** Proposed

### Context

Production and Development share one database. Keeping KAN-159 read-only avoids schema risk and ships faster.

### Options

1. Add a `cadenza_billing_exception_dismissals` table and CSV/xlsx export.
2. Purely computed, read-only, on-screen lists only; no migration.

### Decision

Option 2. Rollback is **N/A — no migration**. Dismissal or export can be a separate follow-up if the office asks for it after using the screen.

### Consequences

- Positive: zero DB risk; fast to build and revert; no KAN-215 confirm flow needed.
- Negative / follow-ups: resolved exceptions disappear only when the underlying property/job data is corrected.
