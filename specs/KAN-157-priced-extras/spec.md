# KAN-157 — Priced extras on ad-hoc jobs

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-157 |
| **Status** | Approved |
| **PR** | _(link when open)_ |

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

## UX analysis

Written before further implementation, under the rule that no new admin-portal sidebar or menu item is added while a navigation proposal is prepared. New UI must live inside existing pages, tabs, or actions. This ticket does **not** need a new menu entry.

### Where it lives in navigation

Existing sidebar (unchanged):

- **Jobs** → `/jobs`
  - Existing action **Ad-hoc dispatch** / **Create job** → `/jobs/new` (and `/jobs/new?mode=dispatch`)
  - Existing job row → job detail `/jobs/[id]` (edit and close)
- **Reports** → `/reports`
  - Existing action **Export payroll (CSV)** (same endpoint also serves JSON)

No new sidebar item, submenu, Settings nav link, or standalone page (for example `/jobs/extras` or `/reports/payroll`).

### User flow

1. An office user (owner, admin, or operations) opens **Jobs** and chooses **Ad-hoc dispatch** or **Create job**.
2. On the existing new-job form they fill the usual fields (property, date, technician, visit reason, notes) and, optionally, **Extra customer price** and **Extra technician pay**. Leaving a field blank means "not set."
3. They save. The job is created with those amounts (or null).
4. At close — or later, including after the job is already completed — they open the existing job detail, set or change the same two amounts next to the existing "Paid extras on this visit" controls, and save. Clearing a field stores null. This does not by itself email the customer or flip the paid-extras email flags.
5. To see the extra in payroll data for that job date, they open **Reports**, pick a range that includes the job's scheduled date, and use the existing **Export payroll (CSV)** action (or the same URL as JSON). The row for that completed, assigned job includes the two extra columns. Empty extras stay blank.
6. Technicians never see these fields in the admin portal or the technician app.

### Text wireframe

New job / ad-hoc dispatch (existing page, excerpt):

```
Jobs > Ad-hoc dispatch

[ Property            v ]
[ Date                ]  [ Technician v ]
[ Visit reason        v ]
[ Notes                     ]

Extra on this job
  Customer price      [        ]   e.g. 25.00
  Technician pay      [        ]   optional, may differ

[ Cancel ]  [ Save ]
```

Job detail (existing page, extras block):

```
Jobs > Job detail

Status [ Completed v ]   Date [...]   Technician [...]

Notes  [ ... ]

┌ Paid extras on this visit          [ switch ] ┐
│ Send report to customer            [ switch ] │
│                                               │
│ Extra on this job                             │
│   Customer price   [ 25.00 ]                  │
│   Technician pay   [ 20.00 ]                  │
└───────────────────────────────────────────────┘

[ Save ]
```

Reports (existing page; layout unchanged):

```
Reports
  Date from [ .... ]  Date to [ .... ]
  [ Export payroll (CSV) ]

CSV columns (existing five, then two appended):
  Technician, Date, Customer, Address, Completed Time,
  Extra customer price, Extra technician pay
```

### Empty, loading, and error states

**Empty**
- Both amount fields are optional. Empty input = not set (null). There is no separate empty-state page or illustration.
- Payroll rows with no extras still appear as they do today; the two new columns are empty cells (JSON: `null`).
- Technicians (and other non-office roles) do not see the fields at all — hidden, not shown as empty.

**Loading**
- New-job form: the two inputs render with the rest of the existing form once that page has loaded properties / visit reasons. No extra spinner just for these fields.
- Job detail: amounts load with the existing job fetch. While the page is loading, keep the current page-level loading state; do not flash a second skeleton for the extras block.
- Save: reuse the existing Save button disabled / "saving" state.
- Payroll export: reuse the existing download action; no new loading screen.

**Error**
- Invalid or negative amount: block save, show an inline field error (and the page's existing error alert / toast if present). Nothing is written.
- Server 400 / 500 on save: stay on the same form and show the existing error treatment.
- Unauthenticated or forbidden: existing 401 / 403 handling; technicians who try to set amounts get 403.
- Payroll export failure: existing Reports error handling.
- No new standalone error page.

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

<!-- Fill on close. -->

- **What shipped:** …
- **PR:** …
- **Jira:** https://agasocial.atlassian.net/browse/KAN-157
- **Notes / deltas from this spec:** …
