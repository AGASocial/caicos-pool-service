# KAN-157 — Priced extras on ad-hoc jobs

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-157 |
| **Status** | Accepted |
| **PR** | [#121](https://github.com/AGASocial/caicos-pool-service/pull/121) → `develop`; [#122](https://github.com/AGASocial/caicos-pool-service/pull/122) → `main` |

> Privacy: no customer data in this file. Details in Jira.

## Problem

The office often quotes a dollar amount for one-off or extra work at the moment they dispatch the job, or when they close it. Those amounts need to stay on the job and show up in the technician's payroll data for that job's date.

Today a job can only be flagged with `has_paid_extras` (a boolean used to decide whether to email a customer report). There is no place to store a customer price or a technician pay for that extra, and the existing payroll export (`GET /api/reports/jobs/payroll`) has no money columns. Property-level rates from KAN-156 stay on the property; they are not a substitute for a price quoted on a specific job.

This ticket is **not** the payroll export UI (KAN-158) and it does **not** add a catalog of many line items per job. Isolation by `company_id` does not change. No new customer-facing email is sent.

## Scope

### In scope

- Two job-level amounts, aligned with KAN-156 types: extra customer price and extra technician pay.
- Office roles can set, change, or clear either amount when creating a job (ad-hoc dispatch / new job) and when editing a job (including at close or after close).
- Those amounts appear in the existing payroll JSON and CSV for the job's `scheduled_date`.
- Company-scoped APIs that return 401 when unauthenticated, never return another company's amounts, and never show these amounts to technicians.

### Non-goals

- Payroll / timesheet export UI or new payroll screens (KAN-158).
- A new admin-portal sidebar or menu item. UI lives on existing Jobs and Reports pages only (see UX analysis). Gabriel is preparing a navigation proposal; do not add nav entries in this ticket.
- Billing-exception audit (KAN-159) or Excel import (KAN-160).
- A line-item extras catalog (multiple priced rows per job). One pair of amounts per job is enough for this ticket.
- Snapshotting the property's current `customer_price` / `technician_pay` onto the job, or using those property rates as the job extra.
- Auto-toggling `has_paid_extras` or `send_paid_extra_report` when an amount is set. Those flags already control customer report email; this ticket must not start sending mail.
- Multi-currency, tax, discounts, or invoicing.
- Cross-company data. No RLS change that lets company A read company B.
- Showing extra amounts to technicians (admin API or mobile app).
- Customer-facing or technician-facing email about the extra.

## Análisis UX previo

This section is the UX analysis Gabriel must approve before the feature is merged. It was written against the current admin-portal navigation. A separate UX quick-fix (renames such as Dashboard → Hoy, Incidencias, and so on) is expected to land on `develop` first; this ticket adds **no** sidebar or menu item and must be rebased onto that change before any merge.

### Usuario y momento

- **Who:** office roles only — owner, admin, and operations. Technicians never see or edit these amounts.
- **When:**
  1. At **dispatch**, when the office creates a one-off / ad-hoc job and quotes a price on the spot.
  2. At **close** (or after the job is already completed), when they record or correct that quote on the job.
  3. When they **review payroll** for that job's date, using the existing Reports export.

### Historia de trabajo (job story)

As an office user, I want to save a customer price and a technician pay for extra or ad-hoc work on a specific job, at dispatch or when I close it, so those amounts appear in that technician's payroll data for the job's date — without adding a new menu screen and without emailing the customer.

### Flujo

1. The office user opens **Jobs** (current sidebar; later possibly renamed by the UX quick-fix) and chooses the existing action **Ad-hoc dispatch** or **Create job**.
2. On the existing new-job form they fill the usual fields and, optionally, **Extra customer price** and **Extra technician pay**. An empty field means "not set."
3. They save. The job is created with those amounts (or null).
4. At close — or later, including after the job is already completed — they open the existing **job detail**. The same two fields live in the extras block, next to the existing "Paid extras on this visit" controls. They set, change, or clear the amounts and save. This does not email the customer and does not flip the paid-extras email flags.
5. To see the extra in payroll data for that job date, they open **Reports**, choose a range that includes the job's scheduled date, and use the existing **Export payroll (CSV)** action (or the same URL as JSON). The row for that completed, assigned job includes the two extra columns. Empty extras stay blank.
6. Technicians never see these fields in the admin portal or the technician app.

### Dónde vive

**No new sidebar or menu item.**

- **Primary home:** the existing **job detail** (`/jobs/[id]`), inside the paid-extras block. This is where the office records or corrects the quote at close.
- **Also (existing action, not a new page):** the existing **Ad-hoc dispatch / Create job** form (`/jobs/new`, including `?mode=dispatch`), so the quote can be entered at dispatch as the ticket requires.
- **Payroll:** no new screen. The existing Reports action **Export payroll (CSV)** (and the same endpoint as JSON) appends two columns.
- Settings, a standalone `/jobs/extras` page, or a new payroll menu entry are out of scope.

### Wireframe de texto

Job detail (primary; existing page):

```
Jobs > Job detail

Status [ Completed v ]   Date [...]   Technician [...]

Notes  [ ... ]

┌ Paid extras on this visit          [ switch ] ┐
│ Send report to customer            [ switch ] │
│                                               │
│ Extra amounts on this job                     │
│ Quoted extra or ad-hoc amounts for this job   │
│ only, in USD. Leave empty for not set.        │
│   Extra customer price   [ 25.00 ]  $25.00    │
│   Extra technician pay   [ 20.00 ]  $20.00    │
└───────────────────────────────────────────────┘

[ Save ]
```

Ad-hoc dispatch / Create job (existing page, excerpt):

```
Jobs > Ad-hoc dispatch

[ Property            v ]
[ Date                ]  [ Technician v ]
[ Visit reason        v ]
[ Notes                     ]

Extra amounts on this job
  Extra customer price      [        ]
  Extra technician pay      [        ]

[ Cancel ]  [ Save ]
```

Reports (existing page; layout unchanged):

```
Reports
  Date from [ .... ]  Date to [ .... ]
  [ Export payroll (CSV) ]

CSV columns (existing five, then two appended):
  Technician, Date, Customer, Address, Completed Time,
  Extra Customer Price, Extra Technician Pay
```

### Estados (vacío, carga, error)

**Vacío (empty)**
- Both amount fields are optional. Empty input = not set (null). No separate empty-state page or illustration.
- Payroll rows with no extras still appear as they do today; the two new columns are empty cells (JSON: `null`).
- Technicians and other non-office roles do not see the fields at all (hidden, not shown as empty).

**Carga (loading)**
- New-job form: the two inputs render with the rest of the existing form once properties / visit reasons have loaded. No extra spinner just for these fields.
- Job detail: amounts load with the existing job fetch. Keep the current page-level loading state; do not flash a second skeleton for the extras block.
- Save: reuse the existing Save button disabled / saving state.
- Payroll export: reuse the existing download action; no new loading screen.

**Error**
- Invalid or negative amount: block save, show the existing page error with `pricing_invalidAmount`, write nothing.
- Server 400 / 500 on save: stay on the same form and show the existing error treatment.
- Unauthenticated or forbidden: existing 401 / 403 handling; technicians who try to set amounts get 403.
- Payroll export failure: existing Reports error handling.
- No new standalone error page.

### Copys en / es

| Key | en | es |
|-----|----|----|
| `jobExtras_title` | Extra amounts on this job | Montos extra de este trabajo |
| `jobExtras_help` | Quoted extra or ad-hoc amounts for this job only, in USD. Leave empty for not set. Only the office can see these. They do not turn on paid extras or send any email. | Montos extra o ad hoc cotizados solo para este trabajo, en USD. Déjelo vacío si no está definido. Solo la oficina puede verlos. No activan los extras pagados ni envían ningún correo. |
| `jobExtras_customerPrice` | Extra customer price | Precio extra al cliente |
| `jobExtras_technicianPay` | Extra technician pay | Pago extra al técnico |
| `pricing_invalidAmount` (reused) | Enter a valid amount of 0 or more with at most 2 decimals. | Ingresa un monto válido de 0 o más con máximo 2 decimales. |
| Payroll CSV columns | Extra Customer Price, Extra Technician Pay | Precio extra al cliente, Pago extra al técnico |

Existing strings used as-is (may later be renamed by the UX quick-fix): Jobs / Trabajos, Ad-hoc dispatch / Despacho ad-hoc, Create job / Crear trabajo, Reports / Reportes, Export payroll (CSV) / Exportar nómina (CSV), Save / Guardar, Paid extras on this visit / Extras de pago en esta visita.

### AC-UX-1 … AC-UX-5

**AC-UX-1 — Location (no new menu item).** The amounts appear on the existing job detail and on the existing new-job / ad-hoc dispatch form. The sidebar and any other menu are unchanged by this ticket. There is no new `/jobs/extras` (or similar) page.

**AC-UX-2 — Dispatch and close.** An office user can enter both amounts when creating a job from the existing dispatch / create form, and can set, change, or clear them on job detail, including when closing the job and after it is already completed.

**AC-UX-3 — Empty.** Leaving a field blank stores "not set." Payroll rows without extras keep empty cells for the new columns. Non-office users do not see the fields.

**AC-UX-4 — Loading.** The fields appear with the existing page load (no extra spinner or second skeleton). Save and payroll export reuse the existing saving / download states.

**AC-UX-5 — Error and copy.** Invalid or negative amounts block save, show the en/es `pricing_invalidAmount` copy, and write nothing. Visible labels and help text match the en/es table above. No customer email is sent as a result of editing these amounts.

## Requirements

1. Additive nullable columns on `cadenza_service_jobs`: `extra_customer_price` and `extra_technician_pay`, both `NUMERIC(10,2)` with `CHECK (>= 0)`. Null means "not set." No backfill. Existing rows stay null. Reuse the same parse/validate rules as KAN-156 (`parseAmount` in `property-pricing.ts`, or a shared helper).
2. Only office roles (`owner`, `admin`, `operations`) may read or write either amount. Technicians must not receive these fields in job list/detail payloads (admin or mobile), and must get 403 if they try to set them. Unauthenticated callers get 401.
3. `POST /api/jobs` and `PATCH /api/jobs/[id]` accept both amounts. The office can set them on ad-hoc jobs at dispatch and on any job (ad-hoc or route) when editing or closing. Clearing an amount writes null. Invalid or negative values return 400 and write nothing. Amounts are independent of `has_paid_extras` / `send_paid_extra_report`.
4. Admin UI (en/es): amount fields on the new-job / ad-hoc dispatch form and on the job detail form, next to the existing paid-extras controls. Labels reuse the KAN-156 wording for customer price and technician pay, clearly marked as the extra on this job.
5. Payroll data: `GET /api/reports/jobs/payroll` JSON rows and CSV include `extra_customer_price` and `extra_technician_pay` for each completed, technician-assigned job in the date range (the job's `scheduled_date`, same as today). Null amounts appear as empty cells / `null`. Existing columns stay in place; new columns are appended. Another company's jobs never appear. Entitlement stays `report:view`.
6. Additive migration only (prod and develop share one database). Rollback file under `supabase/migrations/rollback/`. Do not run the migration from CI.

## Acceptance criteria

Mapped to tests below. Every AC must have an automated test.

### AC-1 — Office sets extra amounts at dispatch and at close

- Given an office user in their company, when they create an ad-hoc job with `extra_customer_price` and/or `extra_technician_pay`, the job is stored with those amounts (two-decimal, `>= 0`).
- Given an existing job, when they PATCH the same fields on the job detail (including when setting status to `completed`, or after it is already completed), the new amounts are stored.
- They can clear an amount back to null.
- The admin new-job and job-detail screens (en/es) expose both fields.
- A technician does not see these fields on job payloads and receives 403 if they try to set them.

**Tests:** unit (create/update parse + role checks) + E2E (dispatch form and job detail, then reload).

### AC-2 — Priced extras appear in payroll data for the job date

- Given a completed job assigned to a technician, with extra amounts set, when an office user requests `GET /api/reports/jobs/payroll?date_from=&date_to=` for a range that includes the job's `scheduled_date`, the JSON row and the CSV row for that job include those amounts.
- Jobs with null extras still appear as they do today; the new columns are empty / `null`.
- Payroll continues to key off `scheduled_date` (the job date), not some other clock.
- A job in another company with the same date and amounts does not appear.

**Tests:** unit (`mapPayrollRows` / CSV) + E2E (create and complete a job with extras, then call payroll JSON and CSV).

### AC-3 — Validation, auth, and isolation

- Unauthenticated `POST /api/jobs`, `PATCH /api/jobs/[id]`, and `GET /api/reports/jobs/payroll` return 401.
- Negative or non-numeric amounts return 400 and write nothing.
- An office user of company B gets 404 (or an empty payroll list) for company A's job; they cannot change A's extras.
- Setting or changing amounts does not by itself send a customer email and does not flip `has_paid_extras` or `send_paid_extra_report`.

**Tests:** unit + E2E API checks (401 / 400 / foreign 404).

## Out of scope (explicit)

- Changing how `has_paid_extras` triggers customer report email (KAN-151).
- Property rate history or bulk property edit (KAN-156).
- Technician-facing payroll, or showing any dollar amount in the technician app.

## As built

- **What shipped:** job-level extra customer price and extra technician pay on ad-hoc (and any) jobs — office-only create/edit, en/es fields on the existing new-job / dispatch form and job detail (no new nav), payroll JSON/CSV columns for the job's `scheduled_date`, independent of `has_paid_extras` / `send_paid_extra_report`.
- **PRs / commits:**
  - Feature: [#121](https://github.com/AGASocial/caicos-pool-service/pull/121) squash `ad76c3d` → `develop` (9 Dec 2026). Admin squash after known flaky CI (`billing-dunning:274`, `billing-stripe:300` #5, `full-flow:330`) failed twice.
  - Release: [#122](https://github.com/AGASocial/caicos-pool-service/pull/122) merge `83bcec0` → `main` (9 Dec 2026). Also carried `docs(KAN-161): As built` (#120).
- **Production deploy:** Vercel `cadenza.app` `dpl_6dUxmWMB2eVLQpm79hiqRWHfcUfs` → **Ready** (aliases include `admin.cadenzaops.com`). Smoke (9 Dec 2026 CT): `/es/auth/login` HTTP 200; `/api/billing/plans` HTTP 200.
- **Migration:** `supabase/migrations/20261129220000_job_priced_extras.sql` (`job_priced_extras`) — already applied on the shared Supabase DB before merge; rollback `supabase/migrations/rollback/20261129220000_job_priced_extras_rollback.sql`. Not re-applied at release.
- **E2E video:** https://github.com/AGASocial/caicos-pool-service/raw/e2e-media/kan-157-priced-extras.mp4
- **Jira:** https://agasocial.atlassian.net/browse/KAN-157
- **Notes / deltas from this spec:**
  - Payroll CSV/JSON also include KAN-158 route, property rates, and totals; the two extra columns sit between rates and totals (ADR-003 still holds: extras come from job columns).
  - Local Playwright `e2e/priced-extras.spec.ts` 7/7 against Development (QA tenants only, no real charges).

| Job detail extras (1280) | Dispatch form (1280) | 375 px |
|---|---|---|
| ![](https://github.com/AGASocial/caicos-pool-service/raw/e2e-media/kan-157-1280.png) | ![](https://github.com/AGASocial/caicos-pool-service/raw/e2e-media/kan-157-dispatch-1280.png) | ![](https://github.com/AGASocial/caicos-pool-service/raw/e2e-media/kan-157-375.png) |
