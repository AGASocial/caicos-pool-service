# KAN-158 — Payroll export by technician, date range, and route

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-158 |
| **Epic** | [KAN-28](https://agasocial.atlassian.net/browse/KAN-28) |
| **Related** | [KAN-156](https://agasocial.atlassian.net/browse/KAN-156) (property customer price / technician pay and price history, shipped); [KAN-157](https://agasocial.atlassian.net/browse/KAN-157) (priced extras on jobs, spec approved, **not merged**, not built by this ticket); [KAN-159](https://agasocial.atlassian.net/browse/KAN-159) (billing exceptions, later, out of scope); [KAN-205](https://agasocial.atlassian.net/browse/KAN-205) (customer invoicing, later); [KAN-213](https://agasocial.atlassian.net/browse/KAN-213) (navigation, approved, not yet built); [KAN-214](https://agasocial.atlassian.net/browse/KAN-214) / [KAN-215](https://agasocial.atlassian.net/browse/KAN-215) (component kit and preview/confirm flow, awaiting approval, **not hard blockers**) |
| **Status** | Built — 1 Dec 2026, 2:44 PM CT |
| **PR** | [#89](https://github.com/AGASocial/caicos-pool-service/pull/89) → `develop` (`1c256b6`); [#90](https://github.com/AGASocial/caicos-pool-service/pull/90) → `main` (`487494d`). |

> Privacy: no customer data in this file. Details in Jira.
>
> This spec uses generic language only ("the office", "Friday payroll", "a completed job"). Fixtures for the later implementation use QA tenant names, never real customer or staff data.

## What already exists on `develop`

This ticket extends a payroll export that is already in production. It is not a greenfield API.

| Piece | Today |
|-------|-------|
| **API** | `GET /api/reports/jobs/payroll?date_from=&date_to=&format=csv\|json&locale=&tz=&summary=1`. Requires a session (401 otherwise) and the `report.view` entitlement (403 otherwise; `owner`, `admin`, `operations` have it, `technician` does not). |
| **Which jobs** | Only `status = 'completed'`, `is_deleted = false`, with a `technician_id`, in the caller's company, keyed on `scheduled_date`. Max range 93 days, page size 1000, max 50 000 rows. |
| **CSV columns** | Technician, Date, Customer, Address, Completed Time (en/es headers). UTF-8 BOM + CRLF. `csvEscape` neutralizes spreadsheet formula injection. Optional `summary=1` appends a per-technician "Completed Pools" block. |
| **JSON** | `{ dateFrom, dateTo, rows, summary, completed }`. `completed` comes from `get_job_report_stats`, so it reconciles with the Reports screen. |
| **Money / filters / xlsx** | None. No money columns, no `technician_id` / `route_id` filter, no `.xlsx`. |
| **Helpers** | `admin-portal/src/lib/payroll-export.ts` (`mapPayrollRows`, `buildPayrollCsv`, `formatCompletedTime`, `csvEscape`, `isValidDate`) with unit tests, plus route tests under `admin-portal/src/app/api/reports/jobs/payroll/__tests__/`. |
| **UI** | `/reports` has a date range and a button **Export payroll (CSV)** / **Exportar nómina (CSV)** (`data-testid="payroll-export-csv"`) that downloads the CSV directly. There is no payroll screen and no preview. |
| **Job data** | Jobs have a nullable `route_id` (ad-hoc jobs may have none) and join `cadenza_routes(name)`. Properties have `customer_price` and `technician_pay` (KAN-156), and every change is logged in `cadenza_property_price_history`. |
| **Time zone** | Business default is `America/Chicago` (`payroll-export.ts`, `technician-map.ts` `BUSINESS_TIME_ZONE`). There is no per-company time zone column. |
| **Navigation** | KAN-212 shipped section headers. The section **Equipo y nómina** / **Team & payroll** exists but contains only Equipo `/team`. KAN-213 (approved 29 Nov 2026, product code not shipped) reserves **Nómina** `/payroll` there, hidden until KAN-158. |

## Problem

Every Friday the office has to turn a week of completed jobs into payroll for each technician. Today the export gives only who serviced which address and when. The office still has to look up, by hand and in another spreadsheet, how much each technician is paid for each property and any extra amounts quoted on specific jobs, then add it all up. They also cannot export a single technician or a single route, and they cannot see what the file will contain before they download it.

The goal is a file that is a *starting point* for Friday payroll: one row per completed job with the right money columns, filtered by technician, date range, and optionally route, with a read-only preview so the office can spot gaps (jobs with no pay defined) before downloading. Only genuine exceptions should remain for manual review. The exceptions UI itself is KAN-159.

## Scope

### In scope

- A new office page `/payroll` (title **Nómina** / **Payroll**): filters (date range required, technician optional, route optional) in the URL, a read-only preview (summary cards, rows table, per-technician totals), and **Download CSV** / **Download Excel**.
- Extending the existing `GET /api/reports/jobs/payroll`: optional `technician_id` and `route_id`, `format=xlsx`, and new columns (route, property customer price, property technician pay, extra amounts, customer total, technician total).
- Property rates resolved **as of the job's `scheduled_date`** from `cadenza_property_price_history`, falling back to the current property columns (rule in Data model & API).
- KAN-157 compatibility: the two job-level extra amounts are shown when the columns exist, and treated as blank (never an error) when they do not exist yet.
- Jobs with unset technician pay or unset extras stay in the file with blank cells; the preview shows a "pay not set" count.
- Temporary entry points until KAN-213 ships: an action on `/team`, and the Reports payroll control now opens `/payroll` with the current date range.
- en/es copy, 375 / 768 / 1280 px layout, WCAG AA.
- Unit tests, local Playwright against Development with QA tenants only, screenshots at 375 and 1280, MP4 on `e2e-media` embedded in the **product** PR (not in this docs PR).

### Non-goals

- Billing-exception audit or exceptions UI (KAN-159), including "serviced without a price" findings.
- Entering or editing extra amounts on jobs (KAN-157). This ticket only *reads* the two columns if present. It does **not** write, apply, or rewrite KAN-157's migration.
- The full KAN-213 navigation rewrite. This ticket does not add any menu item beyond the already-approved **Nómina** `/payroll` placeholder. Until KAN-213's chrome exists, that item stays off the sidebar (temporary entry is `/team` and `/reports`). If KAN-213 has already shipped when this product PR is written, this ticket un-hides the reserved item — KAN-213 itself says Nómina stays hidden until KAN-158 ships.
- Customer invoicing, AutoPay, quotes (KAN-205 / KAN-206).
- Technician-facing payroll or pay statements; showing any dollar amount in the technician app.
- Emails or notifications of any kind. No real charges.
- Applying any database migration. No new tables, columns, feature flags, or Vercel environment variables.
- A line-item extras catalog. One pair of extra amounts per job (KAN-157).
- A new ops-agent tool or menu item.
- Timesheet / hours, taxes, withholdings, overtime, or deductions.
- Jobs that are not `completed`, not technician-assigned, or soft-deleted.

## Análisis UX previo

This section is the source of truth for the payroll interface. Gabriel reviews the wireframe and the navigation placement before implementation starts.

### Usuario y momento

- **Who:** office staff: `owner`, `admin`, `operations`. The same audience as the Reports page and the `report.view` entitlement.
- **Moment:** usually the end of the work week (the Friday payroll run), and occasionally mid-week to check a single technician or a single route. They already know the period they want.
- **Not for:** technicians (no entitlement, no menu entry, the existing gate answers a deep link) and customers.

### Job story

Cuando es viernes y tengo que armar la nómina de la semana, quiero filtrar por rango de fechas (y, si hace falta, por técnico o por ruta), ver en pantalla qué trabajos completados y qué montos van en el archivo, y descargarlo en CSV o Excel, para que el archivo sea mi punto de partida y yo solo revise a mano las excepciones (por ejemplo un trabajo sin pago definido).

### Flujo

1. The office user opens `/payroll`: from the **Payroll** action on `/team`, from the payroll control on `/reports` (which carries the date range already chosen there), or from a bookmarked URL such as `/payroll?date_from=…&date_to=…&technician_id=…&route_id=…`.
2. On a first visit with no query string the date range defaults to the **previous Monday to Sunday** in `America/Chicago`. Technician defaults to **All technicians** and route to **All routes**.
3. They adjust the filters and press **Apply**. The URL updates (filters are in the URL) and the preview reloads.
4. They read the five summary cards, the per-technician totals, and the rows table. A job with no technician pay shows an empty pay cell with a **Pay not set** badge, and the card **Jobs with pay not set** counts them.
5. They press **Export payroll (CSV)** or **Export payroll (Excel)**. The file downloads with the same filters. Nothing is written to the database, no email is sent.
6. They open the file in a spreadsheet and review only the exceptions (blank pay cells, unexpected totals) by hand.

### Dónde vive en la navegación

- New page at the reserved route `/payroll`. Page title **Nómina** / **Payroll**, using `PageHeader`.
- **Until KAN-213 ships:** the current sidebar stays as it is. Section **Equipo y nómina** keeps only **Equipo**. Entry points:
  - A primary action **Payroll** / **Nómina** in the `PageHeader` actions of `/team`, next to the existing invite action, linking to `/payroll`.
  - On `/reports`, the existing payroll control stops downloading directly and becomes a link to `/payroll?date_from=&date_to=` with the range currently in the Reports date fields. The download now happens on the payroll page.
  - Deep links to `/payroll` work with or without these entry points.
- **Sidebar item, depending on order:**
  - If KAN-213 has **not** shipped yet (the likely case, it waits on KAN-214): this ticket does not add **Nómina** to the sidebar. Temporary entry remains the `/team` action and the `/reports` link.
  - If KAN-213 **has** already shipped when this product PR is written: this ticket un-hides the reserved **Nómina** `/payroll` item under **Equipo y nómina** (owner, admin, operations; never technicians) and removes the temporary `/team` action. The Reports link may stay as a contextual shortcut. This matches KAN-213: the item stays hidden until KAN-158 ships.
  - If this page ships first and KAN-213 lands later: KAN-213 un-hides **Nómina** because the page already exists, and it removes the temporary `/team` action.
- Technicians: the existing entitlement gate (same `EntitlementGate resource="report" action="view"` as `/reports`). No menu entry for them, ever.
- [x] **No agrega ítem al menú** beyond the IA Gabriel already approved in KAN-213. This ticket does not invent a new leftover item, and it does not add a ninth item to the current KAN-212 sidebar.

### Wireframe (texto)

Desktop (≥1280 px, content column next to the existing sidebar, which is unchanged):

```
Nómina                      [ Export payroll (CSV) ] [ Export payroll (Excel) ]
Preview the completed jobs and amounts that go into the payroll file.

+-- Filters -------------------------------------------------------------+
| From [2026-10-05]  To [2026-10-11]  Technician [All technicians v]     |
| Route [All routes v]                                    [ Apply ]      |
+-------------------------------------------------------------------------+

+-----------+ +-----------+ +-----------+ +-----------+ +---------------+
| Completed | | Tech pay  | | Extras    | | Total     | | Pay not set   |
|    42     | | $1,260.00 | |   $75.00  | | $1,335.00 | |  3 jobs  (!)  |
+-----------+ +-----------+ +-----------+ +-----------+ +---------------+

Totals by technician
+-------------+------+----------+--------+----------+----------+---------+
| Technician  | Jobs | Tech pay | Extras | Tech tot | Cust tot | No pay  |
+-------------+------+----------+--------+----------+----------+---------+
| QA Tech A   |  20  |  $600.00 |  $0.00 |  $600.00 |  $900.00 |    0    |
| QA Tech B   |  22  |  $660.00 | $75.00 |  $735.00 |  $990.00 |    3    |
+-------------+------+----------+--------+----------+----------+---------+

Completed jobs  (42)
+------------+----------+-------------+-----------+----------+---------+...
| Technician | Date     | Customer    | Route     | Cust $   | Pay $   |
|            |          | Address     |           | Extra $  | Extra $ |
+------------+----------+-------------+-----------+----------+---------+
| QA Tech B  | 10-06    | QA Property | QA Route 1| $45.00   | [Pay    |
|            |          | 1 A St      |           |          |  not    |
|            |          |             |           |          |  set]   |
+------------+----------+-------------+-----------+----------+---------+
                                        « 1 2 3 »   (100 rows per page)
```

Mobile (375 px): one column, no horizontal page scroll.

```
Nómina
[ Export payroll (CSV)   ]
[ Export payroll (Excel) ]

Filters
From  [ 2026-10-05 ]
To    [ 2026-10-11 ]
Technician [ All technicians v ]
Route      [ All routes v ]
[ Apply ]

Summary (2 x 3 grid of cards)
[Completed 42][Tech pay $1,260.00]
[Extras $75.00][Total $1,335.00]
[Pay not set 3 (!)]

Totals by technician  (one card per technician)
 QA Tech B · 22 jobs
 Pay $660.00 · Extras $75.00 · Total $735.00
 Customer total $990.00 · Pay not set: 3

Completed jobs (stacked cards, 25 per page)
 2026-10-06 · QA Tech B
 QA Property · 1 A St · QA Route 1
 Customer $45.00 · Pay: not set · Extra: —
```

The two download buttons are full width at 375 px and sit directly under the title so they are reachable without scrolling past the table.

### Estados: vacío / carga / error / solo lectura

| State | What the user sees |
|-------|--------------------|
| **First visit** | Filters prefilled with the previous Monday–Sunday (Chicago), preview loads immediately. |
| **Loading** | Filters stay interactive. Cards, totals, and table are replaced by the existing `LoadingState` (or the KAN-214 `Skeleton` if that kit has already merged when implementation starts). Download buttons are disabled. |
| **Empty** | No completed, technician-assigned jobs match the filters: an empty-state message "No completed jobs match these filters." with a hint to widen the date range or clear the technician / route. Download buttons are disabled. Cards are not shown. |
| **Pay not set** | Included rows with a blank pay cell and a **Pay not set** badge (text, not color alone). The card **Jobs with pay not set** is highlighted (icon + text) when above zero. |
| **Extras unavailable** | If the extra-amount columns do not exist in the database yet, extras cells are blank, the Extras card shows "—", and a muted notice explains "Extra amounts aren't available yet. The export still includes everything else." The export is never blocked. |
| **Error (load)** | Inline error with a **Try again** button. Messages differ for a bad range (400), a technician or route that is not in the company (404), and a server failure (500). The filters stay editable. |
| **Error (download)** | A toast "Couldn't generate the file. Try again." and the button returns to normal. No partial file is saved. |
| **Too large** | The API answers 422 when the filters match more than 50 000 rows. The page says "This export is too large. Narrow the date range or pick a technician or route." Never a silently truncated file. |
| **Downloading** | The pressed button shows a spinner and is disabled until the file is saved. |
| **Read-only** | Nothing on this page writes data. There are no row actions. Rows link to the job and to the property for follow-up (technician name is plain text). |
| **Forbidden** | Technician or other non-office role: the existing entitlement gate message. The API answers 403. Unauthenticated: login redirect (page), 401 (API). |

### Acciones masivas o destructivas

**None are written.** This page and endpoint only read data. Because nothing is created, changed, or deleted, and there is nothing to undo, this is a read-only preview and **not** the KAN-215 preview → confirm → result flow. KAN-215 is for bulk writes that touch money (for example KAN-156 bulk prices). Gabriel should read AC-UX-5 with that in mind.

### Copy (en / es)

Implementation adds keys to `messages/en.json` and `messages/es.json` with the `payroll_` prefix, reusing existing keys where they exist (`payrollExportCsv`, `dateFrom`, `dateTo`, `applyFilters`, `loading`, `team`). No customer or staff names appear in this file.

| Key | en | es |
|-----|----|----|
| `payroll_title` | Payroll | Nómina |
| `payroll_description` | Preview the completed jobs and amounts that go into the payroll file, then download it. | Revisa los trabajos completados y los montos que van en el archivo de nómina, y luego descárgalo. |
| `payroll_openPayroll` (Reports link and `/team` action) | Payroll | Nómina |
| `payroll_filtersTitle` | Filters | Filtros |
| `payroll_technician` | Technician | Técnico |
| `payroll_allTechnicians` | All technicians | Todos los técnicos |
| `payroll_route` | Route | Ruta |
| `payroll_allRoutes` | All routes | Todas las rutas |
| `payroll_noRoute` | No route | Sin ruta |
| `dateFrom` / `dateTo` / `applyFilters` (existing) | From / To / Apply filters | Desde / Hasta / Aplicar filtros |
| `payrollExportCsv` (existing, reused for the CSV button) | Export payroll (CSV) | Exportar nómina (CSV) |
| `payroll_exportXlsx` | Export payroll (Excel) | Exportar nómina (Excel) |
| `payroll_downloading` | Preparing file… | Preparando archivo… |
| `payroll_card_completed` | Completed jobs | Trabajos completados |
| `payroll_card_technicianPay` | Technician pay | Pago a técnicos |
| `payroll_card_extras` | Extras | Extras |
| `payroll_card_total` | Total to pay | Total a pagar |
| `payroll_card_missingPay` | Jobs with pay not set | Trabajos sin pago definido |
| `payroll_totalsByTechnician` | Totals by technician | Totales por técnico |
| `payroll_jobsTitle` | Completed jobs | Trabajos completados |
| `payroll_col_jobs` | Jobs | Trabajos |
| `payroll_col_customerPrice` | Customer price | Precio al cliente |
| `payroll_col_technicianPay` | Technician pay | Pago al técnico |
| `payroll_col_extraCustomerPrice` | Extra customer price | Precio extra al cliente |
| `payroll_col_extraTechnicianPay` | Extra technician pay | Pago extra al técnico |
| `payroll_col_customerTotal` | Customer total | Total al cliente |
| `payroll_col_technicianTotal` | Technician total | Total al técnico |
| `payroll_payNotSet` | Pay not set | Pago no definido |
| `payroll_unset` | — (not set) | — (sin definir) |
| `payroll_empty` | No completed jobs match these filters. | Ningún trabajo completado coincide con estos filtros. |
| `payroll_emptyHint` | Widen the date range or clear the technician or route. | Amplía el rango de fechas o quita el técnico o la ruta. |
| `payroll_extrasUnavailable` | Extra amounts aren't available yet. The export still includes everything else. | Los montos extra aún no están disponibles. La exportación incluye todo lo demás. |
| `payroll_error_range` | Pick a valid date range of up to 93 days. | Elige un rango de fechas válido de hasta 93 días. |
| `payroll_error_notFound` | That technician or route isn't in your company. | Ese técnico o esa ruta no está en tu empresa. |
| `payroll_error_load` | Couldn't load the payroll preview. | No se pudo cargar la vista previa de nómina. |
| `payroll_error_tooLarge` | This export is too large. Narrow the date range or pick a technician or route. | Esta exportación es demasiado grande. Acorta el rango de fechas o elige un técnico o una ruta. |
| `payroll_error_download` | Couldn't generate the file. Try again. | No se pudo generar el archivo. Inténtalo de nuevo. |
| `payroll_retry` | Try again | Reintentar |
| `payroll_pageOf` | Page {page} of {pages} | Página {page} de {pages} |

CSV / Excel column headers are listed in Data model & API (en and es).

### ¿Lo puede hacer el agente de operaciones?

Later. Phase C of the ops-agent epic comes after KAN-158 / KAN-159. This ticket adds no ops-agent tool and no menu item for the agent. When a tool is added later it should call the same endpoint with the user's JWT and `report.view`.

### Criterios UX

- [ ] **AC-UX-1:** Navigation placement matches this section. No menu item is added beyond the IA approved in KAN-213. While KAN-213 is not yet in the tree, the sidebar is unchanged (no **Nómina** item) and the entry points are the `/team` action, the `/reports` link, and direct URLs. If KAN-213 is already in the tree, this ticket un-hides the reserved **Nómina** item and drops the `/team` action.
- [ ] **AC-UX-2:** First-visit, loading, empty, pay-not-set, extras-unavailable, error (load and download), too-large, and forbidden states are specified above and implemented.
- [ ] **AC-UX-3:** The layout works at 375, 768, and 1280 px. At 375 px there is no horizontal page scroll, the download buttons are full width, and rows render as stacked cards.
- [ ] **AC-UX-4:** WCAG AA and full keyboard use: labelled filter controls, visible focus, no keyboard traps, "Pay not set" conveyed by text and icon (not color alone), table with proper headers, download buttons announce busy state. `web-design-guidelines` and `.cursor/skills/cadenza-ux` are run on the new UI files before the product PR.
- [ ] **AC-UX-5:** en/es copy is defined as in the table. The page is a **read-only preview**: nothing is written and there is nothing to undo, so it deliberately does **not** use the KAN-215 preview → confirm → result flow. No email or notification is sent.

## Requirements

1. **Page.** `/payroll` is an office-only page under `[locale]/(dashboard)/payroll/`, gated with `EntitlementGate resource="report" action="view"`. Page title **Nómina** / **Payroll**.
2. **Filters in the URL.** `date_from` and `date_to` (required, `YYYY-MM-DD`), `technician_id` (optional UUID), `route_id` (optional UUID). The page reads them on load and writes them on **Apply**. Without `date_from` / `date_to` the page uses the previous Monday–Sunday in `America/Chicago`.
3. **Extend, do not fork.** All data comes from `GET /api/reports/jobs/payroll`. No parallel `/api/payroll` route.
4. **New query params.** `technician_id` and `route_id` (UUIDs). Each must belong to the caller's company: malformed → 400, unknown or foreign → 404, never another company's data. `format` accepts `csv` (default), `xlsx`, `json`. `date_from`, `date_to` (required), the 93-day cap, `locale`, `tz`, and `summary=1` keep working as today.
5. **Rows.** One row per completed, not-deleted, technician-assigned job in the caller's company, keyed on `scheduled_date`, as today. Sort order stays technician name, date, completed time (with job id as the final tie-breaker so output is deterministic).
6. **Columns.** The five existing columns keep their names and positions. New columns are appended: Route, Customer Price, Technician Pay, Extra Customer Price, Extra Technician Pay, Customer Total, Technician Total (exact headers below). The spreadsheet files carry no raw UUIDs.
7. **Route.** Route name from the job's `route_id`; empty when the job has no route (typical for ad-hoc jobs).
8. **Property rates as of the job date.** Customer Price and Technician Pay are the property's rates in effect on the job's `scheduled_date`, resolved from `cadenza_property_price_history` with fallback to the current property columns (rule below). No new snapshot columns.
9. **Extras (KAN-157 contract).** Extra Customer Price and Extra Technician Pay are the job columns `extra_customer_price` and `extra_technician_pay`, one pair per job. If those columns do not exist in the database yet, every extras cell is blank and the export still succeeds (graceful SCHEMA_PENDING). This ticket never creates the columns.
10. **Totals.** `Technician Total = (technician_pay ?? 0) + (extra_technician_pay ?? 0)` and `Customer Total = (customer_price ?? 0) + (extra_customer_price ?? 0)`, computed in integer cents and written with two decimals. The source cells stay blank when unset. A job with nothing set therefore shows a total of `0.00`; the preview marks it **Pay not set**.
11. **Unset values are included.** Completed jobs with unset technician pay (or unset extras, or unset customer price) stay in the file with blank cells. The preview counts jobs whose property **technician pay** is unset as **Jobs with pay not set**.
12. **Completed only.** The status filter stays `completed`. Skipped, cancelled, pending, unassigned, and soft-deleted jobs are out.
13. **Formats.** CSV (default) keeps UTF-8 BOM, CRLF, and formula-injection neutralization. `.xlsx` has the same columns on a first sheet plus a second sheet of per-technician totals. Money cells in `.xlsx` are numbers, blanks are empty cells.
14. **Preview.** `/payroll` shows summary cards (completed count, technician pay, extras, total to pay, jobs with pay not set), per-technician totals, and a paginated rows table, all from `format=json`, **before** any download.
15. **Downloads from the page.** **Export payroll (CSV)** and **Export payroll (Excel)** request the same filters with `format=csv` / `format=xlsx` and save the response. Failures surface as an error toast, not as a saved error file.
16. **Row cap is never silent.** If the filters match more than 50 000 rows the API returns 422 with a clear message instead of truncating.
17. **Entitlement.** `report.view` (office roles only) for both the page and the API. No new `payroll` resource.
18. **Entry points.** The `/team` action and the `/reports` link described in the UX analysis. No sidebar change unless KAN-213 is already in the tree, in which case un-hide the reserved **Nómina** item and drop the `/team` action.
19. **No writes.** No migration, no new table, no new flag, no Vercel env var, no email, no real charges, no secrets.
20. **i18n.** All new copy exists in en and es, with `payrollExportCsv` and the date labels reused.
21. **Components.** `PageHeader` is used. `DataTable`, `EmptyState`, and `Skeleton` from KAN-214 are used **only if** that kit has already merged when implementation starts. Otherwise the existing table markup, `LoadingState`, and an inline empty state are used. This ticket does not wait for KAN-214.
22. **Isolation.** Every query filters by the caller's `company_id` in addition to RLS. A user of company A never receives a row, technician, route, or price-history row of company B.

## Acceptance criteria

- [ ] **AC-1 (filters):** `GET /api/reports/jobs/payroll?date_from=&date_to=&technician_id=<uuid>` returns only that technician's rows. With `route_id=<uuid>` it returns only jobs on that route. With both it returns the intersection. With neither it returns every technician in the company (the all-technician Friday file). _(unit: route)_
- [ ] **AC-2 (filter validation and isolation):** A malformed `technician_id` or `route_id` returns 400. A well-formed id that does not exist, or belongs to another company, returns 404 and no rows. Existing behavior is unchanged: 401 without a session, 403 for a technician role, 400 for a missing or reversed date range, and 400 for a range over 93 days. _(unit: route)_
- [ ] **AC-3 (columns):** The CSV header is, in en: `Technician, Date, Customer, Address, Completed Time, Route, Customer Price, Technician Pay, Extra Customer Price, Extra Technician Pay, Customer Total, Technician Total`, and the es equivalents listed under Data model & API. The first five columns are unchanged in name and position. CSV and `.xlsx` contain no UUID column. _(unit: `buildPayrollCsv`, xlsx builder)_
- [ ] **AC-4 (rates as of job date):** For a job on date D, Customer Price and Technician Pay come from the latest `cadenza_property_price_history` row for that property and field created before the end of D in `America/Chicago`. If there is none but later rows exist, the value is the `old_value` of the earliest later row. If the property has no history, the current property column is used. A history row that cleared a value (null) yields a blank cell even if the property currently has a price. _(unit: `payroll-rates`, route)_
- [ ] **AC-5 (totals):** Technician Total and Customer Total equal the sum of the base and extra amounts with unset treated as 0, to two decimals, and the source cells stay blank when unset. Sums in the JSON totals and the totals sheet are computed in integer cents (no float drift: for example three jobs at 0.10 sum to exactly 0.30). _(unit)_
- [ ] **AC-6 (extras present):** When `extra_customer_price` / `extra_technician_pay` exist on the job, they appear in the Extra columns and in JSON as `extra_customer_price` / `extra_technician_pay` (same key names as KAN-157), and they are included in the totals. _(unit)_
- [ ] **AC-7 (extras schema pending):** When the database does not have the extras columns (Postgres `42703 undefined_column` on those columns), the endpoint returns 200, extras are blank/null, JSON `warnings` contains `extras_unavailable`, and totals use only the base amounts. The same request does not fail the whole export. _(unit: route with a mocked 42703)_
- [ ] **AC-8 (inclusion rules):** A completed, assigned job with unset `technician_pay` is included with a blank pay cell and counted in `missingTechnicianPay`. Jobs that are not completed, have no technician, or are soft-deleted are excluded. A job without `route_id` is included with an empty Route cell when no route filter is set, and is excluded when a `route_id` filter is set. _(unit)_
- [ ] **AC-9 (xlsx):** `format=xlsx` returns 200 with content type `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, a `Content-Disposition` filename `payroll_<from>_<to>.xlsx` (with `_technician` / `_route` suffixes when filtered), and a valid workbook with two sheets: the rows sheet with the same columns and order as the CSV, and a totals sheet with one line per technician plus a grand total. Money cells are numeric; unset cells are empty. Headers follow `locale` (en/es). _(unit: parse the buffer back)_
- [ ] **AC-10 (csv safety unchanged):** CSV still starts with the UTF-8 BOM, uses CRLF, and neutralizes cells that begin with `=`, `+`, `-`, `@`, tab, or CR (including a route name, customer name, or technician name that does). Text cells in `.xlsx` are never written as formulas and get the same neutralization. `summary=1` still appends the per-technician block, now with money totals and a grand-total line. _(unit)_
- [ ] **AC-11 (JSON shape):** `format=json` returns `dateFrom`, `dateTo`, `filters`, `rows`, `summary`, `technicianTotals`, `totals`, `completed`, `rowCount`, and `warnings`. Rows include `jobId`, `technicianId`, `propertyId`, and `routeId` for the preview table links. `completed` keeps its current meaning (the unfiltered `get_job_report_stats` figure for the date range) so existing consumers and the Reports reconciliation do not change. `rowCount` is the number of rows after filters. _(unit: route)_
- [ ] **AC-12 (row cap):** If the filters match more than 50 000 rows the endpoint returns 422 and no file. It never returns a truncated file. _(unit with a mocked paging loop)_
- [ ] **AC-13 (page):** `/payroll` with no query string loads the previous Monday–Sunday in `America/Chicago`. Filters round-trip through the URL. The preview shows the five cards, per-technician totals, and the rows, and the card values equal the JSON `totals`. **Jobs with pay not set** equals `totals.missingTechnicianPay`. _(unit: date helper + component; E2E)_
- [ ] **AC-14 (downloads):** On the page, **Export payroll (CSV)** and **Export payroll (Excel)** download files whose row count equals the preview's completed count for the same filters. A failed download shows the error toast and saves nothing. _(E2E)_
- [ ] **AC-15 (entry points):** `/team` shows a **Payroll** action linking to `/payroll`. The `/reports` payroll control links to `/payroll` with `date_from` and `date_to` equal to the Reports date fields and no longer downloads directly. While KAN-213 is not in the tree, the sidebar contains no link to `/payroll`. If KAN-213 is already in the tree, the reserved **Nómina** item is visible for office roles and the `/team` action is omitted. _(component + E2E)_
- [ ] **AC-16 (access):** A technician opening `/payroll` sees the existing access gate, and the API answers 403. Unauthenticated page requests redirect to login and the API answers 401. _(unit + E2E)_
- [ ] **AC-17 (read-only and no side effects):** The route handler is `GET` only, performs no insert/update/delete/rpc-with-writes, and calls no email or notification helper. No migration file, env var, or feature flag is added by this ticket. _(unit: no write calls on the mocked client; review checklist)_
- [ ] **AC-18 (isolation, E2E):** With two QA tenants, an office user of tenant A cannot see tenant B's jobs, technicians, routes, or price history through the page or API, including with a forged `technician_id` / `route_id`. _(E2E)_
- [ ] **AC-19 (i18n):** Every new key exists in `en.json` and `es.json`; the CSV and `.xlsx` headers switch with `locale`. _(unit + E2E locale check)_
- [ ] **AC-UX-1 … AC-UX-5:** see Análisis UX previo.

## Data model & API

### Tables used (no migration)

| Table | Columns read | Notes |
|-------|--------------|-------|
| `cadenza_service_jobs` | `id`, `company_id`, `status`, `is_deleted`, `scheduled_date`, `updated_at`, `technician_id`, `route_id`, `property_id`, and **if present** `extra_customer_price`, `extra_technician_pay` | Extras columns are added by KAN-157's own migration, not by this ticket. |
| `cadenza_profiles` | `id`, `company_id`, `full_name` | Technician name, and company membership check for `technician_id`. |
| `cadenza_routes` | `id`, `company_id`, `name` | Route name and company membership check for `route_id`. |
| `cadenza_properties` | `id`, `customer_name`, `address`, `city`, `state`, `zip`, `customer_price`, `technician_pay` | Rates are office-only already (KAN-156). Current values are the fallback. |
| `cadenza_property_price_history` | `property_id`, `field`, `old_value`, `new_value`, `created_at` | Append-only, office-only RLS, company-scoped. |
| `cadenza_service_reports` | `departure_time`, `is_deleted` | Completed time, unchanged. |

**No new tables, columns, indexes, policies, RPCs, flags, or env vars.** There is no SQL in this ticket and none is applied. KAN-157's migration is applied by KAN-157, never from here.

### Query parameters

| Param | Required | Meaning |
|-------|----------|---------|
| `date_from`, `date_to` | yes | `YYYY-MM-DD`, from ≤ to, span ≤ 93 days (unchanged). |
| `technician_id` | no | UUID of a profile in the caller's company. Omitted = all technicians. |
| `route_id` | no | UUID of a route in the caller's company. Omitted = all routes (including jobs without a route). |
| `format` | no | `csv` (default; any unrecognized value also yields `csv`, as today), `xlsx`, `json`. |
| `locale` | no | `en` or `es` (anything starting with `es`). Headers and sheet names. |
| `tz` | no | IANA zone used only to **display** Completed Time. Default `America/Chicago`. The `/payroll` page omits it so every file reads the same regardless of the user's laptop. It does not affect which job belongs to which date or which rate applies. |
| `summary` | no | `1` appends the per-technician block to the CSV (off by default so data rows equal the completed count). |

### Status codes

| Code | When |
|------|------|
| 200 | Success. `xlsx` / `csv` / `json` body. |
| 400 | Missing or invalid dates, range over 93 days, malformed `technician_id` / `route_id`. |
| 401 | No session. |
| 403 | Role without `report.view` (technician). |
| 404 | No company for the caller, or `technician_id` / `route_id` not found in the caller's company. |
| 422 | More than 50 000 matching rows (`PAYROLL_TOO_LARGE`). |
| 500 | Query failure (unchanged handling). |

### Property rates as of the job date

For a job with `scheduled_date = D` and its property P, resolve each of the two fields independently (`customer_price`, `technician_pay`):

1. Compute the cutoff instant: the start of day D+1 in `America/Chicago` (DST-safe: 23- and 25-hour days are handled by the helper, not by adding 24 hours). A history row applies if `created_at < cutoff`.
2. Take the history rows for (P, field) ordered by `created_at` ascending (tie-break `id`).
3. If any row applies, the value is the **last** applying row's `new_value`. A `null` means "cleared", so the cell is blank even if the property has a price today.
4. Else, if rows exist but all are after the cutoff, the value is the `old_value` of the **earliest** such row. That is the value the property had before its first recorded change.
5. Else (no history at all for that field), use the current `cadenza_properties` column.

Step 4 refines the "fall back to current if no history" shortcut so a later change never retroactively reprices an earlier job. It only reads history; it writes nothing. Known limit: history exists only from when KAN-156 shipped, so a change made before then is not recorded and old jobs show the earliest *recorded* value.

The history is read for the distinct property ids in the result set, company-scoped, in chunks (`in` with at most ~200 ids, 1000-row pages) so the URL and result limits are respected. If the history table is unavailable (undefined table), the endpoint behaves as "no history" (current values) and adds `rates_current_only` to `warnings`.

### Columns (CSV and `.xlsx` rows sheet)

| # | en | es | Source | Format |
|---|----|----|--------|--------|
| 1 | Technician | Técnico | profile `full_name` | text |
| 2 | Date | Fecha | `scheduled_date` | `YYYY-MM-DD` text |
| 3 | Customer | Cliente | property `customer_name` | text |
| 4 | Address | Dirección | property address parts | text |
| 5 | Completed Time | Hora de finalización | report `departure_time`, else job `updated_at`, shown in `tz` | `YYYY-MM-DD HH:mm` text |
| 6 | Route | Ruta | `cadenza_routes.name` via `route_id` | text, empty if none |
| 7 | Customer Price | Precio al cliente | property rate as of date | `0.00`, empty if unset |
| 8 | Technician Pay | Pago al técnico | property rate as of date | `0.00`, empty if unset |
| 9 | Extra Customer Price | Precio extra al cliente | job `extra_customer_price` | `0.00`, empty if unset or column missing |
| 10 | Extra Technician Pay | Pago extra al técnico | job `extra_technician_pay` | `0.00`, empty if unset or column missing |
| 11 | Customer Total | Total al cliente | col 7 + col 9 (unset = 0) | `0.00` |
| 12 | Technician Total | Total al técnico | col 8 + col 10 (unset = 0) | `0.00` |

The property is identified by Customer and Address (there is no separate property-name column). CSV money has no currency symbol and uses a dot as the decimal separator. `.xlsx` money cells are numeric with a `"$"#,##0.00` number format.

### Totals (JSON `technicianTotals`, CSV `summary=1`, `.xlsx` totals sheet)

One line per technician with at least one row, sorted by name, then a grand total line.

| en | es |
|----|----|
| Technician | Técnico |
| Completed Pools | Piscinas completadas |
| Technician Pay | Pago al técnico |
| Extra Technician Pay | Pago extra al técnico |
| Technician Total | Total al técnico |
| Customer Total | Total al cliente |
| Pay Not Set | Pago no definido |
| Total (grand total row label) | Total |

For the CSV block, `Completed Pools` keeps its existing header and meaning; the money columns are appended after it. `technicianTotals`, the CSV block, and the `.xlsx` totals sheet are always derived from the exported rows, so cards, sheet, and CSV always agree. The existing JSON field `summary` (technician + completed count) keeps coming from `get_job_report_stats` when no filter is set, and is derived from the filtered rows when `technician_id` or `route_id` is set (the stats function cannot filter by route).

### JSON response

```json
{
  "dateFrom": "2026-10-05",
  "dateTo": "2026-10-11",
  "filters": { "technicianId": null, "routeId": null },
  "rows": [
    {
      "jobId": "<uuid>",
      "technicianId": "<uuid>",
      "technicianName": "QA Tech A",
      "date": "2026-10-06",
      "customer": "QA Property",
      "address": "1 A St, QA City, TX 00000",
      "completedAt": "2026-10-06T15:00:00Z",
      "propertyId": "<uuid>",
      "routeId": "<uuid>",
      "routeName": "QA Route 1",
      "customerPrice": 45,
      "technicianPay": null,
      "extra_customer_price": null,
      "extra_technician_pay": 10,
      "customerTotal": 45,
      "technicianTotal": 10,
      "ratesFrom": "history"
    }
  ],
  "summary": [{ "technicianId": "<uuid>", "fullName": "QA Tech A", "completed": 1 }],
  "technicianTotals": [
    {
      "technicianId": "<uuid>", "fullName": "QA Tech A", "completed": 1,
      "technicianPay": 0, "extraTechnicianPay": 10, "technicianTotal": 10,
      "customerTotal": 45, "missingTechnicianPay": 1
    }
  ],
  "totals": {
    "completed": 1,
    "technicianPay": 0, "extraTechnicianPay": 10, "technicianTotal": 10,
    "customerPrice": 45, "extraCustomerPrice": 0, "customerTotal": 45,
    "missingTechnicianPay": 1
  },
  "completed": 1,
  "rowCount": 1,
  "warnings": []
}
```

Notes:

- The extras keys keep KAN-157's snake_case names so its approved contract is not rewritten; every other new key is camelCase like the existing row fields.
- `ratesFrom` is `history` when at least one of the two rates came from history rows and `current` when both came from the property columns. It is for the preview and for debugging; spreadsheets omit it.
- `warnings` values are stable codes: `extras_unavailable`, `rates_current_only`.
- All amounts are JSON numbers with at most two decimals.

### `.xlsx` workbook

- Sheet 1, named **Payroll** / **Nómina**: the twelve columns above, header row bold and frozen, text columns auto-sized to a sensible maximum.
- Sheet 2, named **Totals** / **Totales**: the per-technician totals table and the grand-total row.
- Generated server-side on the Node runtime. No client-side spreadsheet library is added to the browser bundle.

### Admin UI data layer

- `/payroll` is a client page using TanStack Query (the pattern in `src/lib/team.ts`): one query keyed by the filters calling `format=json`.
- Technician options come from the existing team data and route options from the existing routes list. No new endpoint.
- Downloads call the same URL with `format=csv` / `format=xlsx` and save the blob.

## Edge cases

- **Technician with no completed jobs in range:** not in the totals and no rows. If the filter points at a valid technician with no jobs, the empty state shows (not a 404).
- **Deactivated technician:** still listed in the filter and still exported; payroll for past work does not disappear when someone leaves.
- **Ad-hoc job without a route:** included, Route empty. Excluded only when a `route_id` filter is set.
- **Job moved to another date:** keyed on its current `scheduled_date`; the rate resolves for that date.
- **Property deleted or inactive:** the completed job still exports with whatever property data is still readable; customer and address may be empty (as today).
- **Property price changed mid-range:** each job gets the rate in effect on its own date, so two jobs for the same property in the same week can legitimately differ.
- **Price changed on the job's date:** the cutoff is the end of the Chicago calendar day, so a change made any time on date D applies to a job scheduled on D.
- **Cleared price (null) in history:** blank cell even if the property has a price now; the preview counts it as pay not set when it is the technician pay.
- **Zero is not unset:** `0.00` is a real amount and is not counted as pay not set. Unset (null) is.
- **Extras columns missing:** blank extras, `warnings: ["extras_unavailable"]`, still 200 (AC-7). Once KAN-157's migration exists the same request returns the values with no code change.
- **KAN-157 merges first or second:** both touch `payroll-export.ts` and the route. KAN-157's CSV appends its two columns at positions 6–7; this ticket moves them to 9–10 so related money columns sit together, which means KAN-157's header test is updated in the KAN-158 PR if 157 has merged by then. Implementation order is in `plan.md`.
- **Customer total with unset customer price:** the job still exports; customer total reflects only what is set.
- **Formula injection:** a customer, route, or technician name beginning with `=`, `+`, `-`, `@`, tab, or CR is neutralized in CSV and `.xlsx` (AC-10).
- **Locale spreadsheets:** a spreadsheet configured with a comma decimal separator may read CSV amounts as text. The `.xlsx` carries true numbers and is the safer choice there. Documented in the page help, not solved by changing the CSV format.
- **Time zone:** the 93-day range check, the rate cutoff, and the date column use dates / Chicago days. Only the Completed Time display uses `tz`. There is no per-company time zone and none is invented. The Monday digest's `America/New_York` is intentionally not used.
- **Large file:** up to 50 000 rows are exported; above that, 422 with no file (AC-12).
- **File reflects the server at download time:** if a job is edited between preview and download, the file wins. **Apply** reloads the preview.
- **Concurrent edits to prices:** reading history while a bulk price apply runs is safe (single read per request, append-only table).
- **Invalid URL filter:** a bad or foreign `technician_id` in the page URL shows the not-found error with the filters editable, never a blank page.
- **Public repo:** tests, fixtures, screenshots, and this spec use QA tenant data only. No real customer or staff data is committed.

## Preguntas abiertas para Gabriel

**Resolved.** Gabriel approved all eight recommendations as proposed (relayed by Cadenza, 1 Dec 2026, 1:25 PM CT, America/Chicago). The answers below are now binding for implementation.


1. **¿El filtro de técnico es obligatorio o puede exportarse toda la empresa?** **Approved:** opcional, por defecto todos los técnicos, que es el archivo que sirve el viernes. Quien quiera un solo técnico lo elige en el filtro, y esa selección queda en la URL.

2. **¿Los precios de propiedad son los actuales, los vigentes en la fecha del trabajo (usando el historial de KAN-156) o un snapshot nuevo en el job?** **Approved:** vigentes a `scheduled_date` vía el historial; si la propiedad no tiene historial se usa el valor actual. Sin migración ni columna snapshot. Un matiz que conviene aprobar: si el único cambio registrado ocurrió *después* del trabajo, se usa el valor anterior a ese cambio (`old_value`), no el actual, para que un cambio posterior no reprecie trabajos viejos. Limitación: el historial solo existe desde que salió KAN-156.

3. **¿CSV solamente, o CSV y Excel (.xlsx)?** **Approved:** ambos. El CSV (ya con BOM) abre bien en Excel y sigue siendo el predeterminado; el .xlsx es una conveniencia con una segunda hoja de totales por técnico y números reales (útil si el Excel de la oficina usa coma decimal).

4. **¿Cuál es el rango de fechas por defecto?** **Approved:** lunes a domingo de la semana anterior, en zona `America/Chicago`. El usuario lo puede cambiar y queda en la URL. Si la nómina del viernes cubre otro periodo (por ejemplo la semana en curso hasta el jueves), dínoslo y cambiamos el valor por defecto.

5. **¿Hay que esperar a que KAN-157 esté mergeado y su migración aplicada antes de implementar este ticket?** **Approved:** aprobar esta spec ahora; implementar el código después de que la migración de KAN-157 exista en la base compartida. Mientras tanto el export tolera extras `null` si las columnas aún no existen y nunca aplica ni reescribe la migración de KAN-157.

6. **Hasta que KAN-213 redibuje el menú, ¿cómo se llega a `/payroll`?** **Approved:** no añadir ítem al menú de KAN-212. Una acción **Nómina** en Equipo (`/team`) y el botón de Reportes pasa a abrir `/payroll` con el rango de fechas elegido. Si KAN-213 ya está en `develop` cuando se implemente este ticket, este PR muestra el ítem reservado **Nómina** (KAN-213 lo deja oculto hasta que KAN-158 exista) y quita la acción temporal de Equipo. Si este ticket sale antes, KAN-213 mostrará el ítem al aterrizar. Alternativa si prefieres no esperar a KAN-213: mostrar **Nómina** ya dentro de la sección existente **Equipo y nómina**; es el ítem aprobado, pero adelanta una parte del menú de KAN-213.

7. **¿Los trabajos completados sin `technician_pay` se incluyen?** **Approved:** sí, con celdas vacías y un contador de "pago no definido" en la vista previa, para no ocultar trabajo hecho. Su total al técnico sale como `0.00` (no vacío); la vista previa lo marca con la etiqueta "Pago no definido". KAN-159 auditará después "trabajo hecho sin precio".

8. **¿Incluir trabajos skipped / cancelled?** **Approved:** no. Solo `completed` con técnico asignado y no eliminados, igual que el API actual.

## AC → test traceability

Paths are planned and are written at implementation time.

| AC | Test file / name |
|----|------------------|
| AC-1 | `admin-portal/src/app/api/reports/jobs/payroll/__tests__/route.test.ts` — `technician_id`, `route_id`, both, neither |
| AC-2 | same — malformed 400, unknown/foreign 404, plus existing 401 / 403 / 400 range / 93-day cases |
| AC-3 | `admin-portal/src/lib/__tests__/payroll-export.test.ts` — `buildPayrollCsv` header order en/es, first five columns unchanged, no UUIDs |
| AC-4 | `admin-portal/src/lib/__tests__/payroll-rates.test.ts` — as-of resolution: latest-before-cutoff, earliest-after `old_value`, no history, cleared null, DST boundary days; route test for history paging |
| AC-5 | `payroll-export.test.ts` — totals math, integer-cent sums |
| AC-6 | `payroll-export.test.ts` — extras present map to columns and totals |
| AC-7 | `route.test.ts` — mocked `42703` on extras columns returns 200 with `warnings` |
| AC-8 | `route.test.ts` / `payroll-export.test.ts` — unset pay included and counted; route-less job under route filter |
| AC-9 | `admin-portal/src/lib/__tests__/payroll-xlsx.test.ts` — parse workbook: two sheets, numeric cells, blanks, es headers; `route.test.ts` — content type and filename |
| AC-10 | `payroll-export.test.ts` — BOM, CRLF, injection in route/customer/technician; xlsx text cells; `summary=1` block |
| AC-11 | `route.test.ts` — JSON shape, ids, `completed` vs `rowCount` |
| AC-12 | `route.test.ts` — paging loop returns more than 50 000 rows, expects 422 |
| AC-13 | `admin-portal/src/lib/__tests__/payroll-dates.test.ts` (previous Mon–Sun incl. Sunday and Monday edges); page component test; E2E |
| AC-14 | `admin-portal/e2e/payroll-export.spec.ts` — CSV and Excel downloads, row count equals preview; failed-download toast |
| AC-15 | team page and reports page component tests; `Navigation.test.tsx` asserts no `/payroll` link unless KAN-213 is already in the tree, in which case the reserved item is present for office roles; E2E |
| AC-16 | `route.test.ts` (401 / 403); E2E technician access gate |
| AC-17 | `route.test.ts` — mocked client records no write calls; review checklist in the PR |
| AC-18 | `payroll-export.spec.ts` — two QA tenants, forged ids |
| AC-19 | i18n parity check (`en.json` / `es.json` keys); E2E locale check |
| AC-UX-1…5 | E2E at 375 and 1280 px (screenshots); keyboard / a11y assertions; `web-design-guidelines` run on the new UI files |

## As built

- **What shipped:** Payroll preview and export for completed jobs: `/payroll` behind `EntitlementGate` (`report.view`) with URL filters and a default previous Mon–Sun Chicago range; summary cards, per-technician totals, and a jobs table (cards at 375 px); CSV (UTF-8 BOM + CRLF) and two-sheet Excel via `exceljs` ^4.4.0 (server-only). The existing `GET /api/reports/jobs/payroll` gained optional `technician_id` / `route_id` (400 / company-scoped 404), `format=xlsx`, rate-as-of-scheduled-date from `cadenza_property_price_history`, integer-cent totals, and graceful extras (`42703` retry, `warnings: ['extras_unavailable']`). Unset technician pay is included with blank source cells, `$0.00` totals, and a “pay not set” count. Entry points: Payroll action on `/team`, and the Reports control now links to `/payroll` with the current range. No new sidebar item (KAN-213 had not landed). No migration. KAN-157 extras columns were not added or edited. No Vercel production env changes. No customer emails or real charges.
- **PR:** [#89](https://github.com/AGASocial/caicos-pool-service/pull/89) → `develop` (`1c256b6`); [#90](https://github.com/AGASocial/caicos-pool-service/pull/90) → `main` (`487494d`).
- **Production:** Vercel deploy `dpl_DuFfG9VhYywjtW6sPyAa5y4cLrjB` READY on `admin.cadenzaops.com`. Inspector: https://vercel.com/agasocial/cadenza.app/DuFfG9VhYywjtW6sPyAa5y4cLrjB
- **Smoke (2026-12-01, America/Chicago):** `GET /login` → 307 to `/es/auth/login` (follow → 200 HTML login); `GET /api/billing/plans` → 200 (6 plans); unauthenticated `GET /api/reports/jobs/payroll` → 401.
- **E2E:** Local Playwright `e2e/payroll-export.spec.ts` 3/3 against Development (QA / qa-billing tenants only, bundled Chromium). Video: https://github.com/AGASocial/caicos-pool-service/raw/e2e-media/kan-158-payroll-export.mp4 — screenshots `kan-158-375.png` and `kan-158-1280.png` on `e2e-media` (also copied to `/workspace/kan-158/` on the box). Login is trimmed from the public video.
- **Jira:** https://agasocial.atlassian.net/browse/KAN-158
- **Notes / deltas from this spec:**
  - Spreadsheet library is `exceljs` ^4.4.0, imported only from server modules. The 50 000-row cap is enforced in the API (422 `PAYROLL_TOO_LARGE`); coverage is the route unit test, not a live 50 000-row timing measurement.
  - `next-intl`'s nested `@swc/helpers@0.5.24` was kept in the lockfile when adding exceljs.
  - Page unit tests live under `admin-portal/src/app/[locale]/(dashboard)/payroll/__tests__/`.
  - Filter apply copy reuses the existing `applyFilters` key (“Apply” / “Aplicar”) rather than a longer “Apply filters” string.
  - Pagination aria-labels and the date column header are localized (`payroll_prevPage`, `payroll_nextPage`, `payroll_col_date`).
  - `Navigation.tsx` was not changed; `Navigation.test.tsx` asserts there is no `/payroll` sidebar link.
  - Preview CI on #89 did not run `payroll-export.spec.ts` (that job covers full-flow / billing only). Local payroll E2E was 3/3. Preview E2E failures were only the known flakes: `billing-dunning` and `billing-stripe` Free→Standard (webhook). `full-flow` including the live status board passed.
  - The product PR also un-expired a date-hardcoded `seat-management` unit fixture (`currentPeriodEnd` 2026-12-01T00:00Z, which stopped counting as a paid period on 1 Dec 2026) and taught the billing QA cleanup helper to soft-delete jobs, reports, and routes before hard-delete. Some leftover `qa-billing-*` auth users still fail `deleteUser` because triggers reject hard deletes; that is a pre-existing cleanup gap, not a payroll regression.
