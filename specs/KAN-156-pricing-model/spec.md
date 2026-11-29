# KAN-156 — Property pricing model (customer price + technician pay)

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-156 |
| **Status** | Built |
| **PR** | [#61](https://github.com/AGASocial/caicos-pool-service/pull/61) / release [#62](https://github.com/AGASocial/caicos-pool-service/pull/62) |

> Privacy: no customer data in this file. Details in Jira.

## Problem

Each property has two money amounts the office needs in the product, not in a spreadsheet: the price charged to the customer for regular service, and the amount paid to the technician for servicing that property. Both change over time (new properties, payer changes, and across-the-board adjustments such as “add $0.50 to every property currently at $120”). The office needs to see the current amounts on the property, a history of every change, and a bulk edit that shows a preview before anything is saved.

This ticket is **not** about payroll export, billing-exception audit, or Excel import (those are later tickets). It does **not** share prices or properties across companies. Isolation by `company_id` does not change. No customer-facing email is sent.

## Scope

### In scope

- Customer price and technician pay on each property, visible and editable in the admin portal by office roles.
- Every price change (single-property or bulk) writes an auditable history row.
- Bulk edit with a filter (e.g. current customer price equals $120), an adjustment (e.g. add $0.50 or set to a new amount), a preview of matching properties and new amounts, and an apply step that is refused if the set has changed since the preview.
- Company-scoped APIs that return 401 when unauthenticated and never return another company’s prices or history.

### Non-goals

- Payroll / timesheet export (KAN-158).
- Billing-exception audit (KAN-159).
- Excel import or round-trip (KAN-160).
- Ad-hoc job extras or one-off surcharges (KAN-157).
- Multi-currency, tax, discounts, or invoicing.
- Cross-company or cross-tenant price sharing. No RLS change that lets company A read company B.
- Customer-facing or technician-facing email about price changes.
- Changing how jobs are scheduled or how technicians are assigned.
- Showing customer price to technicians.

## Requirements

1. Additive nullable columns on `cadenza_properties`: `customer_price` and `technician_pay`, both `NUMERIC(10,2)` with `CHECK (>= 0)`. Null means “not set.” No backfill. Existing rows stay null.
2. Only office roles (`owner`, `admin`, `operations`) may read or write either amount, or read price history. Technicians must not receive these fields in property list/detail payloads, and must get 403 if they try to set them. Unauthenticated callers get 401.
3. A property create/update through the existing APIs and the property form (en/es) accepts both amounts. Changing a value (including clearing it to null, or setting a previously null amount) writes a history row. Unchanged amounts do not write history.
4. History table `cadenza_property_price_history` (company-scoped): property, field (`customer_price` | `technician_pay`), old value, new value, source (`manual` | `bulk`), optional `batch_id` for a bulk apply, actor (`changed_by`), optional note, `created_at`. RLS stays company-scoped. No loosening of existing property RLS.
5. Bulk preview and apply endpoints (office only):
   - Filter by one field and an exact current amount (including “currently unset” / null).
   - Adjustment is either add/subtract a delta or set to an absolute amount.
   - Preview returns the matching properties (name, address, current, next) and a count. Nothing is written.
   - Apply re-checks the same filter in one transaction. If the matching set or any current value differs from the preview, it aborts with 409 and writes nothing. On success, every updated property gets a history row with the same `batch_id` and `source = 'bulk'`.
   - If any next amount would be negative, reject the whole batch with 400 and write nothing.
   - Inactive properties are excluded by default; an explicit flag may include them.
6. Admin UI (en/es):
   - Property form and property detail show both amounts for office users, formatted as currency with two decimal places.
   - Property detail shows a price-history list (newest first) including source and, for bulk rows, the batch id.
   - Properties list shows both amounts for office users and a “Bulk price update” entry point.
   - Bulk page: choose field, match amount, adjustment, preview, then confirm apply. After apply, show how many properties changed and the batch id.
7. All new HTTP endpoints return 401 without a session. A foreign-company property or batch id returns 404, never another company’s data. Every query is filtered by the caller’s `company_id`.
8. Additive, idempotent migration. No existing price data to back up (columns are new). Rollback drops the history table, indexes, and the two columns. Do not run the migration from CI.

## Acceptance criteria

- [x] **AC-1:** An office user can set, change, and clear customer price and technician pay on a property in the admin portal. The property detail and list show the current amounts. A technician cannot see or change them.
- [x] **AC-2:** Each single-property edit that actually changes an amount writes a history row with old value, new value, actor, timestamp, and `source = 'manual'`. Unchanged amounts do not add rows. The history is visible on the property detail, newest first, and is limited to the caller’s company.
- [x] **AC-3:** Bulk edit supports a filter such as “customer price is currently $120” and an adjustment such as “add $0.50” (or set to an absolute amount). Preview lists the matching properties and next amounts without writing anything. Apply is refused (409, no writes) if the matching set has changed since the preview.
- [x] **AC-4:** A successful bulk apply updates every matching property in the caller’s company only, writes a history row per change with the same `batch_id` and `source = 'bulk'`, and is visible in each property’s history. Another company’s properties with the same current amount are never included.
- [x] **AC-5:** Unauthenticated calls to price history, bulk preview, and bulk apply return 401. A foreign-company property or apply target returns 404. Negative amounts and a bulk result that would go negative are rejected with 400 and no writes.

## Data model & API

### Columns

```
cadenza_properties.customer_price  NUMERIC(10,2) NULL  CHECK (customer_price >= 0)
cadenza_properties.technician_pay  NUMERIC(10,2) NULL  CHECK (technician_pay >= 0)
```

Comment on each column: regular-service customer price / technician pay for this property; not a Stripe/plan price; company-scoped only.

### History table

`cadenza_property_price_history`

| Column | Type | Notes |
|--------|------|-------|
| id | uuid PK | default gen |
| company_id | uuid NOT NULL | FK companies, ON DELETE CASCADE |
| property_id | uuid NOT NULL | FK properties, ON DELETE CASCADE |
| field | text NOT NULL | `customer_price` \| `technician_pay` |
| old_value | numeric(10,2) NULL | |
| new_value | numeric(10,2) NULL | must be distinct from old_value |
| source | text NOT NULL | `manual` \| `bulk` |
| batch_id | uuid NULL | set for `source = 'bulk'` |
| changed_by | uuid NULL | FK profiles, ON DELETE SET NULL |
| note | text NULL | unused for now; reserved |
| created_at | timestamptz NOT NULL | default now() |

Indexes: `(company_id, property_id, created_at DESC)`, `(company_id, batch_id)` where batch_id is not null.

RLS: company-scoped SELECT/INSERT, same pattern as other cadenza tables. No UPDATE/DELETE policies (history is append-only).

### HTTP

- Extend `GET`/`POST` `/api/properties` and `GET`/`PUT` `/api/properties/[id]` with `customer_price` and `technician_pay`. Office only; strip both fields for non-office roles.
- `GET /api/properties/[id]/price-history` — office only, newest first, paginated reasonably (default 50).
- `POST /api/properties/price-bulk/preview`
  - Body (illustrative): `{ field, match_value, mode: "add" | "set", amount, include_inactive?: false }`
  - `match_value` is a number or `null` (match unset).
  - Response: `{ count, items: [{ id, customer_name, address, current, next }], preview_token }`
- `POST /api/properties/price-bulk/apply`
  - Body: same filter plus `preview_token` (or the preview’s property id list + expected count).
  - Success: `{ batch_id, updated_count }`
  - 409 if the set changed; 400 if validation fails; 401/403/404 as above.

All new routes: 401 without auth.

### Admin UI

- Property form: two numeric inputs, office only, en/es.
- Property detail: current amounts + history table, office only.
- Properties list: both amount columns + link to `/properties/price-bulk`.
- Bulk page as described above.

## Edge cases

- Amounts accept at most two decimal places; reject other values with 400.
- Clearing a price (null) is a real change and must appear in history.
- Setting the same number that is already stored is a no-op (no history row, 200).
- Bulk match on null only matches unset amounts, not `0`.
- Bulk add that would make any next value negative: 400, no partial updates.
- Inactive properties are omitted from bulk unless `include_inactive` is true. Single-property edit still works on inactive properties.
- Soft-deleted properties (if the table uses `is_deleted`) are omitted from list, history consumers, and bulk.
- Preview/apply never cross `company_id`.
- Schema pending (columns/table missing): fail clearly, similar to other SCHEMA_PENDING handling; do not silently succeed.
- Currency display is USD-style (`$120.00`); no currency column in this ticket.

## AC → test traceability

| AC | Test file / name |
|----|------------------|
| AC-1 | `admin-portal/src/app/api/properties/[id]/__tests__` and property form/list unit or component coverage — office can set/see amounts; technician payload omits them and PUT is 403 |
| AC-2 | unit: changing a price writes a manual history row; no-op does not; `GET .../price-history` returns newest first, company-scoped |
| AC-3 | unit: preview returns the right matches and does not write; apply with a stale preview is 409 and writes nothing |
| AC-4 | unit + Playwright: apply updates only the caller’s matches, history rows share `batch_id` and `source = 'bulk'` |
| AC-5 | unit: unauthenticated 401; foreign company 404; negative / would-be-negative 400 |

E2E: `admin-portal/e2e/pricing-model.spec.ts` against Development, QA/qa-billing tenants only, system Chrome. Record an MP4 for the PR (`RECORD_VIDEO=1`).

## As built

- **What shipped:** Office roles (`owner`, `admin`, `operations`) can set, change, and clear per-property `customer_price` and `technician_pay` in the admin portal (form, detail, list). An append-only `cadenza_property_price_history` records each real change (manual or bulk). Bulk edit at `/properties/price-bulk` previews a filter (exact current amount, including unset) and an add/set adjustment, then applies in one transaction via `apply_property_price_bulk`. Stale preview is 409 with no writes; would-be-negative is 400 with no writes. Amounts are company-scoped and office-only; technicians do not receive them through the admin API or UI. Unauthenticated calls return 401; foreign-company targets return 404. No email is sent. No Vercel production env vars were changed.
- **PR:** [#61](https://github.com/AGASocial/caicos-pool-service/pull/61) (develop), squash `4542a2057b83b20f0e49b2694d34d3ff263dc719`
- **Release PR:** [#62](https://github.com/AGASocial/caicos-pool-service/pull/62) (develop → main), merge `d4c3ba8e233f3c7cad3e502566d4d8e414e21ab7`
- **Jira:** [KAN-156](https://agasocial.atlassian.net/browse/KAN-156)
- **Vercel production deploy:** `dpl_4r7Qo9zgMWEq1Kt2T1LkrZgYrQUp` (cadenza.app, READY at 3:05 PM America/Chicago, Nov 29, 2026) — https://vercel.com/agasocial/cadenza.app/4r7Qo9zgMWEq1Kt2T1LkrZgYrQUp
- **Migration:** `supabase/migrations/20261129160000_property_pricing_model.sql` (applied as `property_pricing_model` on `ejhrfnauifgvopshnnuv`); rollback in `supabase/migrations/rollback/20261129160000_property_pricing_model_rollback.sql`. Additive nullable `NUMERIC(10,2)` columns, history table, office-only RLS, `SECURITY DEFINER` bulk function. No backfill, no backup table.
- **Verification:** admin-portal lint/tsc/Jest (81 suites, 663 tests); Playwright `e2e/pricing-model.spec.ts` 8/8 against Development (system Chrome). Recording: [mp4](https://github.com/AGASocial/caicos-pool-service/raw/e2e-media/kan-156-pricing-model.mp4), [gif](https://raw.githubusercontent.com/AGASocial/caicos-pool-service/e2e-media/kan-156-pricing-model.gif). Production smoke (3:08 PM America/Chicago, Nov 29, 2026): `/login` 307 then 200 at `/es/auth/login`, `/api/billing/plans` 200 (6 plans), unauthenticated POST `/api/properties/price-bulk/preview` 401, POST `/api/properties/price-bulk/apply` 401, GET `/api/properties/<uuid>/price-history` 401.
- **Notes / deltas from this spec:** History is written by the API/RPC, not a generic table trigger. Bulk apply uses a sha256 `preview_token` of id:current pairs. Bulk “add” to an unset match is rejected (400). Soft-delete is `is_active`, not `is_deleted`. Residual: RLS is row-level, so a technician calling Supabase REST directly could still read the new price columns; the API/UI strip them. Closing that fully would need column privileges or a view (out of scope). Preview E2E on #61 failed only on known Stripe/dunning Checkout flakes (`billing-dunning` grace banner, `billing-stripe` Free→Standard); live status board passed. No Vercel production env vars were set or changed.
