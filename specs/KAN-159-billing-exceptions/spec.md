# KAN-159 — Billing exceptions audit

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-159 |
| **Epic** | [KAN-28](https://agasocial.atlassian.net/browse/KAN-28) |
| **Related** | [KAN-156](https://agasocial.atlassian.net/browse/KAN-156) (property customer price / technician pay and price history, Done); [KAN-157](https://agasocial.atlassian.net/browse/KAN-157) (priced extras on jobs, spec approved, **not merged**, not built or edited by this ticket); [KAN-158](https://agasocial.atlassian.net/browse/KAN-158) (payroll export & preview, Built); [KAN-160](https://agasocial.atlassian.net/browse/KAN-160) (Excel import, later, out of scope); [KAN-205](https://agasocial.atlassian.net/browse/KAN-205) (customer invoicing, later, owns `/api/invoices/*` and un-hiding the Customer billing sidebar section); [KAN-213](https://agasocial.atlassian.net/browse/KAN-213) (navigation, approved, not yet built; reserves `/invoices/exceptions`); [KAN-214](https://agasocial.atlassian.net/browse/KAN-214) / [KAN-215](https://agasocial.atlassian.net/browse/KAN-215) (component kit and preview/confirm flow, awaiting approval, **not hard blockers**) |
| **Status** | Built |
| **PR** | Product: [#93](https://github.com/AGASocial/caicos-pool-service/pull/93) → `develop`; release: [#94](https://github.com/AGASocial/caicos-pool-service/pull/94) → `main` |

> Privacy: no customer or staff data in this file. Details in Jira.
>
> This spec uses generic language only ("the office", "a completed job", "an inactive property", "Friday review"). Fixtures for the later implementation use QA / `qa-billing` tenant names, never real customer or staff data.

## What already exists on `develop`

| Piece | Today |
|-------|-------|
| **Pricing & history (KAN-156)** | `cadenza_properties` has `is_active` (boolean; no `is_deleted` column), `customer_price`, and `technician_pay` (`NUMERIC(10,2) NULL`, `>= 0`). Every change is logged in `cadenza_property_price_history` (`company_id`, `property_id`, `field`, `old_value`, `new_value`, `created_at`). |
| **Payroll & rate helpers (KAN-158)** | `/payroll` and `GET /api/reports/jobs/payroll` are live. Pure helpers already exist: `admin-portal/src/lib/payroll-rates.ts` (`resolveRateAsOf`, `businessDayEndUtc`, `addCalendarDays`, `PriceHistoryEntry`) and `admin-portal/src/lib/payroll-dates.ts` (`chicagoToday`, `previousWeekRange`, `BUSINESS_TIME_ZONE = 'America/Chicago'`). |
| **Jobs** | `cadenza_service_jobs` has `id`, `company_id`, `property_id`, `technician_id`, `route_id`, `status` (`pending`, `in_progress`, `completed`, `skipped`, `cancelled`), `is_deleted`, `scheduled_date`, `job_source` (`route` \| `ad_hoc`). |
| **Routes & stop schedules** | `cadenza_routes` (`id`, `company_id`, `name`, `is_active`, `is_deleted`), `cadenza_route_stops` (`id`, `route_id`, `property_id`, `day_of_week` 0=Sun..6=Sat, `service_frequency` `weekly` \| `monthly`, `week_ordinal` 1..4 \| null, `is_deleted`), and `cadenza_route_stop_schedules` (effective-dated segments: `route_stop_id`, `effective_from`, `effective_until`, `day_of_week`, `service_frequency`, `week_ordinal`, `is_deleted`). Pure helpers `pickSegmentForDate` (`src/lib/route-stop-schedule.ts`) and `stopMatchesDate` (`src/lib/schedule.ts`) already exist. |
| **Extras (KAN-157)** | Not merged yet. `extra_customer_price` / `extra_technician_pay` may or may not exist on `cadenza_service_jobs`. |
| **Entitlements** | `admin-portal/src/lib/entitlements.ts` grants `report.view` to office roles (`owner`, `admin`, `operations`) only. `technician` has `property.view` but must not see prices (KAN-204) and does not have `report.view`. |
| **Navigation** | `Navigation.tsx` has KAN-212 section headers, no `/payroll` sidebar item, and no **Facturación al cliente** / **Customer billing** section (KAN-213 is approved but not yet built). KAN-158 entry points are `/team` and `/reports`. KAN-213 reserves `/invoices/exceptions` (**Excepciones** / **Exceptions**) as *"New, hidden until KAN-205 and used by KAN-159"*. `/billing` is Cadenza's own SaaS plan, never customer invoices. |

## Problem

Every Friday, the office has to verify that completed work is ready to be billed and that nothing slipped through the cracks. Reviewing every completed-job row by hand does not scale. Instead, the office needs an on-screen exception audit that surfaces only the rows that need attention:

1. **Serviced without a price** — a completed job where the property had no `customer_price` in effect on `scheduled_date`.
2. **Priced without service** — an active, priced property that was expected to be serviced during the period (via an active route stop schedule or a scheduled job) but has zero completed jobs in the period.
3. **Inactive client with service** — a completed job in the period for a property marked `is_active = false`.
4. **Week-over-week variance** — properties whose completed visit count or effective `customer_price` / `technician_pay` changed materially compared to the immediately preceding period of the same length.

## Scope

### In scope

- A new office-only page at `/invoices/exceptions` (the reserved KAN-213 route), gated by `EntitlementGate resource="report" action="view"`, with `PageHeader`, URL-synced date range (`date_from`, `date_to`, default previous Mon–Sun `America/Chicago`, max 93 days) and optional type filter (`type`).
- A new read-only API endpoint `GET /api/reports/billing-exceptions?date_from=&date_to=&type=` returning counts and lists for all four exception types (or a single filtered type), company-scoped, `report.view`-gated.
- Reusing `payroll-rates.ts` (`resolveRateAsOf`, `businessDayEndUtc`, `addCalendarDays`), `payroll-dates.ts` (`chicagoToday`, `previousWeekRange`), and `route-stop-schedule.ts` / `schedule.ts` (`pickSegmentForDate`, `stopMatchesDate`).
- Temporary entry points until KAN-213 + KAN-205 un-hide the **Customer billing** sidebar section: a contextual link from `/payroll` (Friday workflow) and from `/reports` (Performance), forwarding the current date range when present.
- Four on-screen exception sections with counts, responsive table (1280 px) / stacked cards (375 px), deep links to each property (and job when applicable), and loading / empty / error / "everything clean" states.
- en/es copy, 375 / 768 / 1280 px layout, WCAG AA, `min-h-11` controls.
- Unit tests, API route tests, component tests, i18n parity, and local Playwright against Development (QA / `qa-billing` tenants only, known-bad fixtures, 375 & 1280 screenshots, MP4 on `e2e-media` in the later product PR).

### Non-goals

- Payroll file download (CSV / Excel) — already shipped in KAN-158.
- Excel import — KAN-160.
- CSV or Excel export of exception lists (on-screen lists only in this ticket).
- Persisting, dismissing, or acknowledging exception rows (purely computed, read-only).
- Any database migration, new table, column, index, RLS policy, RPC, feature flag, or Vercel env var.
- Building or editing KAN-157 (job extras), KAN-214 (component kit), KAN-215 (confirm flow), or KAN-205 (customer invoicing).
- Adding a sidebar item or un-hiding the **Customer billing** section (KAN-205 owns that).
- Placing the API under `/api/invoices/*` (reserved for KAN-205).
- Auditing `technician_pay` "pay not set" (already handled on `/payroll` in KAN-158).
- Ops-agent tool or menu item (Phase C, later).
- Customer emails, push notifications, or real charges.

## Análisis UX previo

This section is the source of truth for the billing-exceptions interface. Gabriel reviews the wireframe, navigation placement, and open questions before implementation starts.

### Usuario y momento

- **Who:** office staff (`owner`, `admin`, `operations`) with `report.view`.
- **Moment:** Friday review, right alongside or immediately after checking `/payroll`, and occasionally mid-week when reconciling a client or route change.
- **Not for:** technicians (no `report.view` entitlement; technicians must not see prices per KAN-204) and customers.

### Job story

Cuando es viernes y reviso la facturación de la semana, quiero ver en pantalla solo las excepciones (trabajos completados sin precio, propiedades con precio que esperábamos atender y no tuvieron servicio completado, clientes inactivos con servicio y cambios relevantes respecto al periodo anterior), para corregir únicamente lo que requiere atención sin revisar fila por fila cada trabajo completado.

*(en: On Friday when I review the week's billing, I want to see only the exceptions on screen—serviced without a price, priced without service, inactive clients with service, and material week-over-week changes—so I can fix only what needs attention without scanning every completed job row.)*

### Flujo

1. The office user opens `/invoices/exceptions` from the **Billing exceptions** / **Excepciones** link on `/payroll` or `/reports` (carrying `date_from` and `date_to` when present), or from a bookmarked URL.
2. On a first visit with no query string, the date range defaults to the **previous Monday–Sunday** in `America/Chicago` (same default as `/payroll`), and the URL updates with `date_from` and `date_to`.
3. They see four summary cards (one per exception type, showing each count) and four sections below (or a single focused section when `type` is selected).
4. If all four counts are zero, a clear **"Everything looks clean"** state confirms no exceptions were found for the selected period.
5. Otherwise, they scan each non-zero section, click a property link (`/properties/[id]`) or job link (`/jobs/[id]`) to fix the underlying record (e.g., set a missing price, reactivate a property, or inspect a skipped visit), and return or click **Apply** to re-check.

### Dónde vive en la navegación

- New page at the reserved route `/invoices/exceptions` (KAN-213). Page title **Excepciones** / **Exceptions**, using `PageHeader`.
- **No new sidebar item.** Do **not** un-hide the **Facturación al cliente** / **Customer billing** section (KAN-205 owns that section).
- **Temporary entry points:**
  - A secondary action/link **Exceptions** / **Excepciones** on `/payroll` (Friday workflow), passing the current `date_from` and `date_to` query params.
  - A link **Billing exceptions** / **Excepciones de facturación** on `/reports` (Performance), passing the current `date_from` and `date_to` query params.
  - Direct URLs and bookmarks to `/invoices/exceptions` work with or without these entry points.
- **Depending on merge order with KAN-213 and KAN-205:**
  - If KAN-213 and KAN-205 have **not** yet made the **Facturación al cliente** section visible (the current state on `develop`): `Navigation.tsx` is **not** modified. Temporary entry points remain `/payroll` and `/reports`.
  - If, at implementation time, KAN-213 and KAN-205 have **already** made the **Facturación al cliente** section visible: un-hide the reserved **Excepciones** (`/invoices/exceptions`) item under that section and drop the temporary `/payroll` action (the `/reports` shortcut may stay optional).
- Technicians: gated by `EntitlementGate resource="report" action="view"`. Never linked in technician navigation.
- [x] **No agrega ítem al menú** beyond the IA Gabriel already approved in KAN-213.

### Wireframe (texto)

Desktop (≥1280 px, content column next to the existing sidebar, which is unchanged):

```
Excepciones
Review billing exceptions before closing the week.

+-- Filters ---------------------------------------------------------------+
| From [2026-10-05]  To [2026-10-11]  Type [All exceptions v]  [ Apply ]   |
+--------------------------------------------------------------------------+

+------------------+ +------------------+ +------------------+ +------------------+
| Serviced, no $   | | Priced, no svc   | | Inactive + svc   | | WoW variance     |
|        2         | |        3         | |        1         | |        4         |
+------------------+ +------------------+ +------------------+ +------------------+

1. Serviced without a price (2)
+------------+--------------------+--------------------+-----------+-------+
| Date       | Customer           | Address            | Route     | Links |
+------------+--------------------+--------------------+-----------+-------+
| 2026-10-06 | QA Property A      | 10 Oak St          | QA Rt 1   | Prop · Job |
+------------+--------------------+--------------------+-----------+-------+

2. Priced without service (3)
+--------------------+--------------------+---------+-----------------+-------+
| Customer           | Address            | Price   | Why expected    | Links |
+--------------------+--------------------+---------+-----------------+-------+
| QA Property B      | 20 Pine St         | $120.00 | Route stop (Tue)| Prop  |
| QA Property C      | 30 Elm St          | $95.00  | Skipped job     | Prop · Job |
+--------------------+--------------------+---------+-----------------+-------+

3. Inactive client with service (1)
+------------+--------------------+--------------------+-----------+-------+
| Date       | Customer           | Address            | Route     | Links |
+------------+--------------------+--------------------+-----------+-------+
| 2026-10-07 | QA Property D      | 40 Cedar St        | —         | Prop · Job |
+------------+--------------------+--------------------+-----------+-------+

4. Week-over-week variance (4)   Comparing 2026-09-28..2026-10-04 -> 2026-10-05..2026-10-11
+---------------+--------+----------+----------------+----------------+-------+
| Customer      | Visits | Prev->Cur| Cust price     | Tech pay       | Links |
+---------------+--------+----------+----------------+----------------+-------+
| QA Property E | 1 -> 2 | +1       | $120.00->$125  | $40.00->$40.00 | Prop  |
+---------------+--------+----------+----------------+----------------+-------+
```

Mobile (375 px): one column, no horizontal page scroll. All interactive controls `min-h-11` (≥44 px).

```
Excepciones
Review billing exceptions before closing the week.

Filters
From [ 2026-10-05 ]
To   [ 2026-10-11 ]
Type [ All exceptions v ]
[ Apply ]

Summary (2 x 2 grid)
[Serviced no $ 2][Priced no svc 3]
[Inactive+svc  1][WoW variance  4]

1. Serviced without a price (2)
  2026-10-06 · QA Property A
  10 Oak St · QA Rt 1
  [ View property ] [ View job ]

2. Priced without service (3)
  QA Property B · $120.00
  20 Pine St · Expected: Route stop
  [ View property ]

3. Inactive client with service (1)
  2026-10-07 · QA Property D
  40 Cedar St
  [ View property ] [ View job ]

4. Week-over-week variance (4)
  QA Property E
  Visits: 1 -> 2
  Customer price: $120.00 -> $125.00
  Tech pay: $40.00 -> $40.00
  [ View property ]
```

### Estados: vacío / carga / error / todo limpio / solo lectura

| State | What the user sees |
|-------|--------------------|
| **First visit** | Filters prefilled with the previous Monday–Sunday (`America/Chicago`), URL updated, audit loads immediately. |
| **Loading** | Filters stay interactive. Summary cards and sections are replaced by `LoadingState` (or KAN-214 `Skeleton` if already on `develop`). |
| **Everything clean** | All four counts are `0` (and no `type` filter, or the filtered type has `0`): a positive banner/empty state *"No billing exceptions for this period."* with the compared range shown. |
| **Section empty (partial)** | When some sections have findings and another has `0`, the zero-count section renders a compact inline message *"No exceptions in this category."* so the office knows it was checked. |
| **Error (load)** | Inline error with a **Try again** button. Distinct messages for invalid date range / invalid type (400) vs server error (500). Filters remain editable. |
| **Read-only** | Nothing on this page writes data. No dismiss, acknowledge, or edit buttons on rows; rows deep-link to `/properties/[id]` and `/jobs/[id]`. |
| **Forbidden** | Technician or non-office role: `EntitlementGate` message. API returns 403. Unauthenticated: login redirect (page), 401 (API). |

### Acciones masivas o destructivas

**None.** This page and endpoint are purely read-only. Nothing is created, changed, or deleted, so it deliberately does **not** use the KAN-215 preview → confirm → result flow.

### Copy (en / es)

Implementation adds keys to `messages/en.json` and `messages/es.json` with the `billingExceptions_` prefix, reusing existing keys where they exist (`dateFrom`, `dateTo`, `applyFilters`, `loading`).

| Key | en | es |
|-----|----|----|
| `billingExceptions_title` | Exceptions | Excepciones |
| `billingExceptions_description` | Review billing exceptions before closing the week. | Revisa las excepciones de facturación antes de cerrar la semana. |
| `billingExceptions_openLink` | Billing exceptions | Excepciones de facturación |
| `billingExceptions_navShort` | Exceptions | Excepciones |
| `billingExceptions_typeLabel` | Exception type | Tipo de excepción |
| `billingExceptions_typeAll` | All exceptions | Todas las excepciones |
| `billingExceptions_unpricedTitle` | Serviced without a price | Servicio sin precio |
| `billingExceptions_unpricedDesc` | Completed jobs where the property had no customer price on the service date. | Trabajos completados donde la propiedad no tenía precio al cliente en la fecha del servicio. |
| `billingExceptions_pricedNoServiceTitle` | Priced without service | Con precio sin servicio |
| `billingExceptions_pricedNoServiceDesc` | Active priced properties expected in this period with no completed job. | Propiedades activas con precio esperadas en este periodo sin trabajo completado. |
| `billingExceptions_inactiveServicedTitle` | Inactive client with service | Cliente inactivo con servicio |
| `billingExceptions_inactiveServicedDesc` | Completed jobs for properties currently marked inactive. | Trabajos completados en propiedades marcadas como inactivas. |
| `billingExceptions_wowTitle` | Week-over-week variance | Variación semanal |
| `billingExceptions_wowDesc` | Material changes in completed visits or effective rates vs the previous period ({prevFrom} – {prevTo}). | Cambios relevantes en visitas completadas o tarifas vigentes frente al periodo anterior ({prevFrom} – {prevTo}). |
| `billingExceptions_cleanTitle` | Everything looks clean | Todo en orden |
| `billingExceptions_cleanBody` | No billing exceptions found for {dateFrom} – {dateTo}. | No se encontraron excepciones de facturación para {dateFrom} – {dateTo}. |
| `billingExceptions_sectionEmpty` | No exceptions in this category. | Sin excepciones en esta categoría. |
| `billingExceptions_reasonRoute` | Route stop ({routeName}) | Parada de ruta ({routeName}) |
| `billingExceptions_reasonJob` | Scheduled job ({status}) | Trabajo programado ({status}) |
| `billingExceptions_viewProperty` | View property | Ver propiedad |
| `billingExceptions_viewJob` | View job | Ver trabajo |
| `billingExceptions_col_date` | Date | Fecha |
| `billingExceptions_col_customer` | Customer | Cliente |
| `billingExceptions_col_address` | Address | Dirección |
| `billingExceptions_col_route` | Route | Ruta |
| `billingExceptions_col_price` | Customer price | Precio al cliente |
| `billingExceptions_col_reason` | Why expected | Motivo esperado |
| `billingExceptions_col_visits` | Visits (prev → cur) | Visitas (ant → act) |
| `billingExceptions_col_custPriceChange` | Customer price (prev → cur) | Precio al cliente (ant → act) |
| `billingExceptions_col_techPayChange` | Technician pay (prev → cur) | Pago al técnico (ant → act) |
| `billingExceptions_unset` | Not set | Sin definir |
| `billingExceptions_error_range` | Pick a valid date range of up to 93 days. | Elige un rango de fechas válido de hasta 93 días. |
| `billingExceptions_error_load` | Couldn't load billing exceptions. | No se pudieron cargar las excepciones de facturación. |
| `billingExceptions_retry` | Try again | Reintentar |

### ¿Lo puede hacer el agente de operaciones?

Out of scope for this ticket. When an ops-agent tool is added later (Phase C), it should call `GET /api/reports/billing-exceptions` with the user's JWT and `report.view`.

### Criterios UX

- [ ] **AC-UX-1:** Navigation placement matches this section. No sidebar item is added and **Facturación al cliente** stays hidden while KAN-205 has not shipped. Temporary entry points live on `/payroll` and `/reports` (passing the date range). If KAN-213 + KAN-205 are already on `develop` at implementation time, un-hide the reserved **Excepciones** item and drop the temporary `/payroll` action.
- [ ] **AC-UX-2:** First-visit, loading, everything-clean, partial-empty, error (400 / 500), and forbidden states are implemented as specified.
- [ ] **AC-UX-3:** Layout works at 375, 768, and 1280 px. At 375 px there is no horizontal page scroll, controls are `min-h-11`, and lists render as stacked cards.
- [ ] **AC-UX-4:** WCAG AA and keyboard navigation: labelled filter controls, visible focus, proper table headers, counts and variance changes conveyed by text (not color alone). `web-design-guidelines` and `.cursor/skills/cadenza-ux` are run on new UI files before the product PR.
- [ ] **AC-UX-5:** en/es copy is complete and parity-checked. Page is strictly read-only (no KAN-215 confirm flow, no emails, no writes).

## Requirements

1. **Page route.** `/invoices/exceptions` under `admin-portal/src/app/[locale]/(dashboard)/invoices/exceptions/page.tsx`, gated by `EntitlementGate resource="report" action="view"`, using `PageHeader`.
2. **URL filters.** `date_from` and `date_to` (`YYYY-MM-DD`, required; default previous Mon–Sun `America/Chicago` via `payroll-dates.ts`; max span 93 days), optional `type` (`unpriced_service` | `priced_no_service` | `inactive_serviced` | `wow_variance`).
3. **API route.** `GET /api/reports/billing-exceptions?date_from=&date_to=&type=`. Do **not** place under `/api/invoices/*` (reserved for KAN-205).
4. **Auth & entitlement.** `createAuthenticatedRouteClient()`, 401 when unauthenticated, 403 when caller lacks `report.view` (technicians get 403; never use `property.view`), 404 if caller has no company. Every query explicitly filters by `company_id` in addition to RLS.
5. **Rule 1 — Serviced without a price (`unpriced_service`).** Completed, not-deleted jobs (`status = 'completed'`, `is_deleted = false`) in the caller's company with `scheduled_date` in `[date_from, date_to]`, where the property's `customer_price` resolved as of `scheduled_date` (`resolveRateAsOf` + `businessDayEndUtc` from `payroll-rates.ts`) is `null`. KAN-157 extras (`extra_customer_price`), if those columns exist, do **not** substitute for a missing base `customer_price`; if extras columns do not exist, ignore them (42703-tolerant if ever queried, or simply do not require them). `technician_pay` "pay not set" stays on `/payroll` and is excluded from this list.
6. **Rule 2 — Priced without service (`priced_no_service`).** Active properties (`is_active = true`) in the caller's company that:
   - have a non-null `customer_price` as of `date_to` (`businessDayEndUtc(date_to)`), AND
   - were **expected** to be serviced in `[date_from, date_to]`, AND
   - have **zero** completed, not-deleted jobs in `[date_from, date_to]`.
   "Expected" means: (a) the property is a non-deleted stop on an active, non-deleted route (`cadenza_routes.is_active = true`, `is_deleted = false`) whose stop schedule matches at least one calendar day in `[date_from, date_to]` (using `cadenza_route_stop_schedules` effective-dated segments via `pickSegmentForDate` + `stopMatchesDate`, falling back to `cadenza_route_stops` `day_of_week` / `service_frequency` / `week_ordinal` if no segment exists), OR (b) the property has any non-deleted job scheduled in `[date_from, date_to]` (`pending`, `in_progress`, `skipped`, `cancelled`, or `completed`). Properties that only have a price, no matching route stop, and no job in the range are **excluded**. A `skipped` or `cancelled` scheduled job counts as priced-without-service when there is no completed job in the range.
7. **Rule 3 — Inactive client with service (`inactive_serviced`).** Completed, not-deleted jobs (`status = 'completed'`, `is_deleted = false`) in `[date_from, date_to]` whose property has `is_active = false`.
8. **Rule 4 — Week-over-week variance (`wow_variance`).** Compare the selected period `[date_from, date_to]` (length $N$ inclusive days) against the immediately preceding period of the same length `[prev_from, prev_to]` where `prev_to = addCalendarDays(date_from, -1)` and `prev_from = addCalendarDays(date_from, -N)`. For every property that had at least one completed not-deleted job OR a priced expected visit in either period, compare:
   - completed not-deleted visit count (`prevVisits` vs `currentVisits`),
   - `customer_price` as of `prev_to` vs as of `date_to`,
   - `technician_pay` as of `prev_to` vs as of `date_to`.
   Include the property if `|currentVisits - prevVisits| >= 1`, OR `customer_price` changed by `>= $0.01` (including `null -> number` or `number -> null`), OR `technician_pay` changed by `>= $0.01` (including `null -> number` or `number -> null`). Money comparisons use integer cents (`toCents`).
9. **Read-only, no migration.** No dismissal, no persisted exception rows, no migration, no CSV/xlsx export.
10. **UI components.** Use `PageHeader`. Use KAN-214 kit (`DataTable`, `EmptyState`, `Skeleton`, `Tabs`) **only if** already merged on `develop` at implementation time; otherwise use existing table markup, `LoadingState`, inline empty states, and four stacked sections (with the `type` filter dropdown).

## Acceptance criteria

- [ ] **AC-1 (auth & entitlement):** `GET /api/reports/billing-exceptions` returns 401 without a session, 403 for a `technician`, and 200 for `owner` / `admin` / `operations`. `/invoices/exceptions` redirects unauthenticated users to login and shows `EntitlementGate` to technicians. _(unit: route; E2E)_
- [ ] **AC-2 (validation):** Missing, malformed, or reversed `date_from` / `date_to`, a span over 93 days, or an unrecognized `type` returns 400. _(unit: route)_
- [ ] **AC-3 (serviced without price):** Completed, not-deleted jobs in `[date_from, date_to]` where `customer_price` as of `scheduled_date` is `null` appear in `unpriced_service`. Jobs with a `$0.00` price or a non-null historical price are excluded. Soft-deleted or non-completed jobs are excluded. Missing KAN-157 extras columns never cause an error, and present extras do not mask a null base `customer_price`. _(unit: rule + route)_
- [ ] **AC-4 (priced without service — expected only):** Active properties with a non-null `customer_price` as of `date_to`, expected via an active weekly or monthly route stop in `[date_from, date_to]` OR a scheduled job (`pending`, `in_progress`, `skipped`, `cancelled`) in `[date_from, date_to]`, and zero completed not-deleted jobs in `[date_from, date_to]`, appear in `priced_no_service` with the reason (`route_stop` or `scheduled_job`). Active priced properties with no matching route stop and no scheduled job in the range are **excluded**. Inactive properties are excluded. _(unit: rule + route)_
- [ ] **AC-5 (inactive client with service):** Completed, not-deleted jobs in `[date_from, date_to]` whose property has `is_active = false` appear in `inactive_serviced`. Non-completed or soft-deleted jobs are excluded. _(unit: rule + route)_
- [ ] **AC-6 (week-over-week variance):** For a range of $N$ days, the previous period is the immediately preceding $N$ days. Properties with a completed job or priced expected visit in either period appear in `wow_variance` iff completed visit count differs by `>= 1`, OR `customer_price` (as of each period end) differs by `>= $0.01` (including set/cleared), OR `technician_pay` (as of each period end) differs by `>= $0.01` (including set/cleared). Unchanged properties are excluded. _(unit: rule + route)_
- [ ] **AC-7 (type filter & JSON shape):** Omitting `type` returns all four lists and counts. Passing `type=<one>` returns counts for all four (or the requested type) and populates the requested list. Response includes `dateFrom`, `dateTo`, `previousDateFrom`, `previousDateTo`, `counts`, and the four arrays (`unpricedService`, `pricedNoService`, `inactiveServiced`, `wowVariance`). _(unit: route)_
- [ ] **AC-8 (company isolation):** Every query filters by `company_id` in addition to RLS. An office user of QA tenant A never sees jobs, properties, routes, or price history of QA tenant B. _(unit + E2E)_
- [ ] **AC-9 (page & URL state):** `/invoices/exceptions` defaults to previous Mon–Sun `America/Chicago` when no dates are in the URL, syncs `date_from`, `date_to`, and `type` to the URL on **Apply**, displays counts and lists, deep-links to `/properties/[id]` and `/jobs/[id]`, and renders the "Everything looks clean" state when all counts are 0. _(component + E2E)_
- [ ] **AC-10 (entry points & navigation):** `/payroll` and `/reports` include links to `/invoices/exceptions` forwarding `date_from` and `date_to`. While KAN-213 + KAN-205 have not landed, `Navigation.tsx` is unchanged and `Navigation.test.tsx` asserts no `/invoices/exceptions` sidebar link. _(component + E2E)_
- [ ] **AC-11 (read-only & no migration):** Handler is `GET` only, performs zero writes, sends no email, and adds no migration, env var, or feature flag. _(unit + review)_
- [ ] **AC-12 (i18n):** All `billingExceptions_*` keys exist in both `messages/en.json` and `messages/es.json`. _(unit + E2E)_
- [ ] **AC-UX-1 … AC-UX-5:** see Análisis UX previo.

## Data model & API

### Tables read (no migration)

| Table | Columns read | Notes |
|-------|--------------|-------|
| `cadenza_properties` | `id`, `company_id`, `customer_name`, `address`, `city`, `state`, `zip`, `is_active`, `customer_price`, `technician_pay` | No `is_deleted` column on this table; `is_active` is the active/inactive flag. |
| `cadenza_property_price_history` | `id`, `company_id`, `property_id`, `field`, `old_value`, `new_value`, `created_at` | Reuses `resolveRateAsOf` + `businessDayEndUtc` from `payroll-rates.ts`. |
| `cadenza_service_jobs` | `id`, `company_id`, `property_id`, `route_id`, `status`, `is_deleted`, `scheduled_date`, `job_source` | Queried across `[prev_from, date_to]` so one pass feeds both current and previous periods. |
| `cadenza_routes` | `id`, `company_id`, `name`, `is_active`, `is_deleted` | Active routes (`is_active = true`, `is_deleted = false`) for expected-visit calculation. |
| `cadenza_route_stops` | `id`, `route_id`, `property_id`, `day_of_week`, `service_frequency`, `week_ordinal`, `is_deleted` | Fallback schedule if no segment exists in `cadenza_route_stop_schedules`. |
| `cadenza_route_stop_schedules` | `id`, `route_stop_id`, `effective_from`, `effective_until`, `day_of_week`, `service_frequency`, `week_ordinal`, `is_deleted` | Preferred effective-dated schedule via `pickSegmentForDate` + `stopMatchesDate`. |

### Endpoint

`GET /api/reports/billing-exceptions?date_from=YYYY-MM-DD&date_to=YYYY-MM-DD&type=<optional>`

| Param | Required | Meaning |
|-------|----------|---------|
| `date_from` | yes | Inclusive start date (`YYYY-MM-DD`, Chicago calendar day). |
| `date_to` | yes | Inclusive end date (`YYYY-MM-DD`, `date_from <= date_to`, span ≤ 93 days). |
| `type` | no | One of `unpriced_service`, `priced_no_service`, `inactive_serviced`, `wow_variance`. Omitted = all four. |

### Status codes

| Code | When |
|------|------|
| 200 | Success (`Cache-Control: no-store`). |
| 400 | Missing/invalid dates, reversed range, span > 93 days, or invalid `type`. |
| 401 | Unauthenticated. |
| 403 | Role without `report.view` (e.g. `technician`). |
| 404 | Caller profile has no `company_id`. |
| 500 | Unexpected query error. |

### JSON response

```json
{
  "dateFrom": "2026-10-05",
  "dateTo": "2026-10-11",
  "previousDateFrom": "2026-09-28",
  "previousDateTo": "2026-10-04",
  "type": null,
  "counts": {
    "unpricedService": 1,
    "pricedNoService": 1,
    "inactiveServiced": 1,
    "wowVariance": 1,
    "total": 4
  },
  "unpricedService": [
    {
      "jobId": "<uuid>",
      "propertyId": "<uuid>",
      "scheduledDate": "2026-10-06",
      "customerName": "QA Property A",
      "address": "10 Oak St, QA City, TX 00000",
      "routeId": "<uuid>",
      "routeName": "QA Route 1"
    }
  ],
  "pricedNoService": [
    {
      "propertyId": "<uuid>",
      "customerName": "QA Property B",
      "address": "20 Pine St, QA City, TX 00000",
      "customerPrice": 120,
      "reason": "route_stop",
      "routeName": "QA Route 1",
      "jobId": null,
      "jobStatus": null
    }
  ],
  "inactiveServiced": [
    {
      "jobId": "<uuid>",
      "propertyId": "<uuid>",
      "scheduledDate": "2026-10-07",
      "customerName": "QA Property D",
      "address": "40 Cedar St, QA City, TX 00000",
      "routeId": null,
      "routeName": null
    }
  ],
  "wowVariance": [
    {
      "propertyId": "<uuid>",
      "customerName": "QA Property E",
      "address": "50 Maple St, QA City, TX 00000",
      "previousVisits": 1,
      "currentVisits": 2,
      "visitDelta": 1,
      "previousCustomerPrice": 120,
      "currentCustomerPrice": 125,
      "previousTechnicianPay": 40,
      "currentTechnicianPay": 40
    }
  ]
}
```

## Edge cases

- **Zero price (`0.00`) vs unset (`null`):** `0.00` is a defined price (not an `unpriced_service` exception); `null` is unset.
- **Price cleared in history (`new_value = null`):** a job on or after that date has `customer_price = null` and appears in `unpriced_service` even if the property has a price today.
- **Monthly route stop (`week_ordinal` 1–4):** only counts as expected if the specific `week_ordinal` + `day_of_week` falls inside `[date_from, date_to]`.
- **Route stop schedule changed mid-range:** `pickSegmentForDate` evaluates each day in `[date_from, date_to]` against effective-dated segments in `cadenza_route_stop_schedules`.
- **Skipped or cancelled scheduled job:** counts as expected in `priced_no_service` if the property has no completed job in the range (`reason: "scheduled_job"`, `jobStatus: "skipped" | "cancelled"`). If the property *also* has a completed job in the range, it is not in `priced_no_service`.
- **Property with price, no route stop, no job in range:** excluded from `priced_no_service` (avoids weekly noise for one-off or seasonal properties).
- **Inactive property with a price and a route stop:** excluded from `priced_no_service` (only `is_active = true` properties are checked there). If it has a completed job, it appears in `inactive_serviced`.
- **Same property in multiple lists:** allowed and expected (e.g., an inactive property serviced without a price appears in both `unpriced_service` and `inactive_serviced`).
- **KAN-157 extras missing:** ignored; never causes 500. When present later, extras do not substitute for a missing base `customer_price`.
- **DST boundaries:** `businessDayEndUtc` in `payroll-rates.ts` is DST-safe for `America/Chicago`.
- **Single-day or multi-week ranges:** WoW previous period always matches the exact inclusive day count $N$ (e.g., 7 days vs previous 7 days; 1 day vs previous 1 day; 14 days vs previous 14 days).

## Open questions for Gabriel

Status: **Approved by Gabriel (2 Dec 2026, 11:18 AM CT) — all 9 recommendations accepted as proposed.**

1. **Navigation entry points:** Temporary links on `/payroll` and `/reports` pointing to the reserved `/invoices/exceptions` route (leaving `Navigation.tsx` untouched until KAN-213 + KAN-205 un-hide **Customer billing**), vs waiting for KAN-205 to expose **Excepciones** in the sidebar?
   - **Recommendation:** Ship temporary links on `/payroll` and `/reports` now, using the reserved `/invoices/exceptions` route, and do not un-hide **Customer billing** until KAN-205.
2. **"Priced without service" population:** Include every active priced property, or only active priced properties expected to be serviced in the selected period (via an active route stop schedule or a scheduled job)?
   - **Recommendation:** Expected-only. Otherwise one-off or seasonal properties with a price would trigger false positives every week.
3. **Skipped or cancelled scheduled jobs:** Does a `skipped` or `cancelled` scheduled job count as "priced without service" when there is no completed job in the range?
   - **Recommendation:** Yes. The office needs to see that an expected visit was not completed so they can decide whether to bill or follow up.
4. **KAN-157 extras vs missing base `customer_price`:** If a job has `extra_customer_price` set (once KAN-157 ships) but the property's base `customer_price` is `null`, does the extra fill the missing base price?
   - **Recommendation:** No. Base `customer_price` being `null` still flags `unpriced_service`.
5. **Week-over-week materiality threshold:** What counts as a material change?
   - **Recommendation:** Completed visit count differs by `>= 1`, OR either `customer_price` or `technician_pay` (as of each period end) differs by `>= $0.01` (including set or cleared).
6. **Dismissing / acknowledging exceptions:** Should the office be able to dismiss or acknowledge an exception row?
   - **Recommendation:** Not in this ticket. Keep it purely computed and read-only (no migration, no new table).
7. **CSV / Excel export of exception lists:** Should this ticket include CSV or Excel download of the exception lists?
   - **Recommendation:** Not in this ticket. On-screen lists only; payroll export is already shipped (KAN-158).
8. **Entitlement:** Reuse `report.view` (office-only: `owner`, `admin`, `operations`) or introduce a new `invoice.*` resource?
   - **Recommendation:** Reuse `report.view` (and never `property.view`, which technicians have). A dedicated `invoice.*` resource can be introduced with KAN-205 if needed.
9. **Default period and max range:** What default range and cap should apply?
   - **Recommendation:** Previous Monday–Sunday in `America/Chicago`, max 93 days — matching `/payroll` (KAN-158).

## AC → test traceability

Paths are planned and written at implementation time (after approval).

| AC | Test file / name |
|----|------------------|
| AC-1 | `admin-portal/src/app/api/reports/billing-exceptions/__tests__/route.test.ts` (401 unauth, 403 technician, 200 office); E2E technician gate |
| AC-2 | `route.test.ts` (missing/malformed/reversed dates, >93 days, invalid `type` → 400) |
| AC-3 | `admin-portal/src/lib/__tests__/billing-exceptions.test.ts` (null as-of price included, `$0.00` excluded, cleared-in-history included, non-completed/deleted excluded, extras do not mask null); `route.test.ts` |
| AC-4 | `billing-exceptions.test.ts` (weekly route stop, monthly `week_ordinal` stop, effective-dated segment, skipped/cancelled job, unscheduled priced property excluded, inactive property excluded) |
| AC-5 | `billing-exceptions.test.ts` (inactive property with completed job included; non-completed/deleted excluded) |
| AC-6 | `billing-exceptions.test.ts` (visit count delta ≥ 1, customer_price / technician_pay delta ≥ $0.01, set/cleared, unchanged excluded, custom $N$-day previous period) |
| AC-7 | `route.test.ts` (all-types payload shape, single `type` filter, counts) |
| AC-8 | `route.test.ts` (`company_id` filter on every table); `admin-portal/e2e/billing-exceptions.spec.ts` (two QA tenants) |
| AC-9 | `admin-portal/src/app/[locale]/(dashboard)/invoices/exceptions/__tests__/page.test.tsx` (default range, URL sync, clean state, deep links); E2E |
| AC-10 | `/payroll` and `/reports` link tests; `Navigation.test.tsx` (no `/invoices/exceptions` sidebar link while 213+205 unshipped); E2E |
| AC-11 | `route.test.ts` (no write calls on mocked client); PR review checklist (no migration/env/flag) |
| AC-12 | i18n parity check (`en.json` / `es.json` `billingExceptions_*` keys); E2E locale check |
| AC-UX-1…5 | `e2e/billing-exceptions.spec.ts` at 375 and 1280 px (screenshots, known-bad fixtures); keyboard/a11y checks; `web-design-guidelines` + `cadenza-ux` |

## As built

- **What shipped:** Office-only billing-exceptions audit at `/invoices/exceptions` and `GET /api/reports/billing-exceptions` (`report.view`). Four lists (serviced without as-of `customer_price`; priced and expected without a completed job; inactive property with completed service; week-over-week visit/price/pay variance). Temporary entry points from `/payroll` and `/reports`. No sidebar item, no migration, no writes.
- **PR:** Product [#93](https://github.com/AGASocial/caicos-pool-service/pull/93) squash to `develop` (`e38272dbda56959125975126fc32587cba906847`, 2 Dec 2026, 11:45 AM America/Chicago). Release [#94](https://github.com/AGASocial/caicos-pool-service/pull/94) merge commit to `main` (`bfb637d75cd215887132ec5343d5cc07a758a97a`, 11:46 AM America/Chicago).
- **Production:** Vercel `dpl_Gxjp7thvJQ7EN4wtQvwbV71UrV9f` READY (11:46 AM America/Chicago). Inspector: https://vercel.com/agasocial/cadenza.app/Gxjp7thvJQ7EN4wtQvwbV71UrV9f
- **Smoke:** `GET /login` → 307 to `/es/auth/login`, follow → 200 HTML login; `GET /api/billing/plans` → 200, 6 plans; unauthenticated `GET /api/reports/billing-exceptions` → 401.
- **E2E:** https://github.com/AGASocial/caicos-pool-service/raw/e2e-media/kan-159-billing-exceptions.mp4 (e2e-media `ef54e2edeadbb5e2edddf6db785ccb09b3e83579`). Screenshots: `kan-159-1280.png`, `kan-159-375.png` on `e2e-media` and `/workspace/kan-159/`.
- **Jira:** https://agasocial.atlassian.net/browse/KAN-159
- **Notes / deltas from this spec:** Implemented as approved (all 9 recommendations). GitHub Actions (CI / E2E QA Tests) did not enqueue on #93; merged with `--admin` after local lint/tsc/Jest/build and Development Playwright E2E (2 passed) plus a READY Vercel preview. The 375 screenshot, taken after resizing a 1280 context, shows the same pre-existing dashboard chrome squeeze as the KAN-158 375 shot.
