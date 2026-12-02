# KAN-160 — Decision log

ADR-style entries. Chronological. Every ADR below is **Accepted**. Gabriel approved `spec.md` and all 10 recommendations, including the proposed migration, on 2 Dec 2026, 11:18 AM America/Chicago.

---

## ADR-001: Update-only import matched strictly by `property_id`

**Status:** Accepted

### Context

The office wants to update existing property details and prices from spreadsheets. Matching by `customer_name` + `address` risks updating the wrong property when names or addresses collide or have minor formatting differences. Creating new properties in bulk also has separate validation and onboarding concerns.

### Options

1. Match by `property_id` only; update existing properties only; report missing/unknown `property_id` as a row error.
2. Allow creating new properties when `property_id` is blank.
3. Fall back to matching by `customer_name` + `address`.

### Decision

Option 1. v1 is update-only and matches strictly by `property_id`. Missing, malformed, unknown, or other-company `property_id` is reported as "Unknown property" (without leaking cross-company UUID existence). Duplicate `property_id` in the same file is an error on every duplicate row. Creating new properties stays on `/properties/new` (and the internal engineering script).

### Consequences

- Positive: zero risk of accidental cross-property overwrites or duplicate property creation.
- Negative / follow-ups: the office must start from an exported file (which includes `property_id`); bulk creation of new properties would be a separate future ticket if needed.

---

## ADR-002: Blank cell leaves value unchanged; explicit `CLEAR` sentinel clears nullable fields

**Status:** Accepted

### Context

Users frequently upload partial spreadsheets or delete a column they did not intend to edit. Treating blank cells as `null` would silently wipe prices, phone numbers, or notes. Conversely, users still need a deliberate way to clear a nullable field.

### Options

1. Blank cell clears the stored value.
2. Blank / omitted cell leaves the stored value unchanged; case-insensitive `CLEAR` clears nullable fields; `$0.00` is a real price.

### Decision

Option 2. Blank or omitted cells are no-ops. Typing `CLEAR` (case-insensitive) clears a nullable field; typing `CLEAR` in a required field (`customer_name`, `address`, `is_active`) is a row error. `$0.00` is a valid price, distinct from `null`.

### Consequences

- Positive: re-importing an unmodified export is always a safe no-op; partial-column edits cannot wipe data.
- Negative / follow-ups: users must learn the `CLEAR` keyword (documented in the upload hint and the exported `Instructions` sheet).

---

## ADR-003: Partial apply of valid rows after explicit confirm; no silent skips

**Status:** Accepted

### Context

A spreadsheet with 200 rows may have 3 typos. Blocking the entire file forces repeated edits, while silently skipping invalid rows hides mistakes.

### Options

1. All-or-nothing: block apply if any row has an error.
2. Preview lists every row error and every valid change; after explicit confirm, apply only valid changes while invalid rows remain visible and unapplied.

### Decision

Option 2. Preview always surfaces every row error. The office can confirm **Apply N valid changes** while M invalid rows stay unapplied. Unchanged rows are no-ops. Apply is disabled when N = 0.

### Consequences

- Positive: unblocks the office on large sheets while guaranteeing zero silent skips.
- Negative / follow-ups: users must fix and re-upload the remaining M rows in a second pass if they want those applied too.

---

## ADR-004: Supported round-trip column set (excluding `gate_code` and `is_shared`)

**Status:** Accepted

### Context

The export must round-trip cleanly on the columns the office edits in spreadsheets without leaking sensitive access codes or breaking specialized shared-property rules.

### Options

1. Export every column of `cadenza_properties`.
2. Export and import a curated, stable `snake_case` set: `property_id`, `customer_name`, `address`, `customer_email`, `customer_phone`, `city`, `state`, `zip`, `is_active`, `pool_type`, `pool_surface`, `equipment_notes`, `notes`, `customer_price`, `technician_pay`. Exclude `gate_code`, `is_shared`, route assignments, photos, and KAN-157 job extras.

### Decision

Option 2. Unknown columns on import produce a file-level warning in preview and are ignored.

### Consequences

- Positive: safe round-trip; access codes never sit in downloaded spreadsheets; shared-property invariants stay intact.
- Negative / follow-ups: `gate_code` and `is_shared` continue to be edited in the property detail form.

---

## ADR-005: Dedicated `/api/properties/export`, `/import/preview`, and `/import/apply` endpoints

**Status:** Accepted

### Context

Properties already have `/api/properties/price-bulk/preview` and `/apply`. Import/export is a property-management workflow, not a report or invoice workflow.

### Options

1. Put export/import under `/api/reports/*` or `/api/invoices/*`.
2. Add `GET /api/properties/export`, `POST /api/properties/import/preview`, and `POST /api/properties/import/apply` (office-only, user JWT, company-scoped, `Cache-Control: no-store`).

### Decision

Option 2. Export defaults to `format=xlsx` and `active_only=false` (so inactive properties can be reactivated via spreadsheet).

### Consequences

- Positive: consistent with `/api/properties/price-bulk/*`; clear ownership and RLS scoping.
- Negative / follow-ups: three new route handlers and test suites to maintain.

---

## ADR-006: Proposed migration for `source = 'import'` and atomic `apply_property_spreadsheet_import` RPC

**Status:** Accepted

### Context

Today `cadenza_property_price_history.source` only allows `('manual', 'bulk')`, and looping `PUT /api/properties/[id]` from Node is not atomic and cannot verify a stale-preview token under row locks.

### Options

1. Loop `PUT /api/properties/[id]` from the apply route with `source = 'manual'`.
2. Add one proposed migration widening `source` to `('manual', 'bulk', 'import')`, widening the batch check to `source IN ('bulk', 'import')`, and adding `SECURITY DEFINER` RPC `public.apply_property_spreadsheet_import(p_rows jsonb, p_expected_token text)` modeled on `apply_property_price_bulk`.

### Decision

Option 2. Apply + price history happen in one transaction with `FOR UPDATE` row locks and `IMPORT_STALE` (`409 STALE_PREVIEW`). Until applied, the API returns `503 SCHEMA_PENDING`. The migration is **not** added or applied in this docs branch.

### Consequences

- Positive: atomic updates, accurate audit trail (`source = 'import'`, shared `batch_id`), and stale-write protection.
- Negative / follow-ups: requires Gabriel's approval before applying to the shared database; rollback is only safe if no `source = 'import'` rows exist.

---

## ADR-007: Accept `.xlsx` and `.csv`; default export `.xlsx` via existing `exceljs`; 2 MB / 5000-row cap

**Status:** Accepted

### Context

`exceljs` ^4.4.0 is already in `admin-portal` (server-only, from KAN-158). Office users primarily work in Excel, where `.xlsx` preserves numeric prices across locales, while `.csv` remains a common interchange format.

### Options

1. `.csv` only.
2. Accept `.xlsx` and `.csv`; default export `.xlsx` (`Properties` sheet first, optional `Instructions` sheet second); cap at 2 MB and 5000 data rows (matching `MAX_BULK_PROPERTIES`).

### Decision

Option 2. On `.xlsx` import, read the `Properties` sheet if present, else the first sheet; row 1 is headers.

### Consequences

- Positive: no new npm dependency; true numeric price cells in Excel; bounded memory and latency.
- Negative / follow-ups: companies with >5000 properties would need to split files.

---

## ADR-008: List actions on `/properties` and `/properties/import` page; no new sidebar item; KAN-215 optional

**Status:** Accepted

### Context

KAN-213 explicitly reserves **Importar / Import** as a `/properties` list action, not a sidebar item. KAN-215 (shared preview/confirm/result flow) is awaiting approval and not on `develop`.

### Options

1. Add an Import item to the sidebar and wait for KAN-215.
2. Add **Exportar / Export** and **Importar / Import** to `/properties` `PageHeader` actions, build `/properties/import`, and use KAN-215 only if it is already on `develop` at implementation time (otherwise mirror `/properties/price-bulk`).

### Decision

Option 2. Export is available to office roles even when the company is read-only; Import/preview/apply are blocked when read-only. Technicians never see either action.

### Consequences

- Positive: respects approved IA; does not block KAN-160 on KAN-213 or KAN-215.
- Negative / follow-ups: if KAN-215 lands later, `/properties/import` can adopt it in a small cleanup.
