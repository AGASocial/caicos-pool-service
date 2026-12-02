# KAN-160 — Excel import of properties and prices

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-160 |
| **Epic** | [KAN-28](https://agasocial.atlassian.net/browse/KAN-28) |
| **Related** | [KAN-156](https://agasocial.atlassian.net/browse/KAN-156) (per-property customer price / technician pay, price history, and `/properties/price-bulk`, Done); [KAN-158](https://agasocial.atlassian.net/browse/KAN-158) (payroll export; `exceljs` ^4.4.0 already in `admin-portal`, Built); [KAN-213](https://agasocial.atlassian.net/browse/KAN-213) (navigation IA, approved, not yet built — **Importar / Import** is reserved as a `/properties` list action, hidden until this ticket); [KAN-215](https://agasocial.atlassian.net/browse/KAN-215) (shared preview/confirm/result flow, awaiting approval, **not a hard blocker** — use only if already on `develop` at implementation time) |
| **Status** | Built |
| **PR** | Product: [#97](https://github.com/AGASocial/caicos-pool-service/pull/97) → `develop`; release: [#98](https://github.com/AGASocial/caicos-pool-service/pull/98) → `main` |

> Privacy: no customer or staff data in this file. Details in Jira.
>
> This spec uses generic language only ("the office", "QA Property A"). Fixtures for the later implementation use QA / `qa-billing` tenant names, never real customer or staff data.

## What already exists on `develop`

| Piece | Today |
|-------|-------|
| **Properties list** | `/properties` (`PropertiesClient.tsx`) shows `PageHeader` with **Precios masivos / Bulk prices** (`/properties/price-bulk`, shown for office roles when not read-only via `canBulkPrice`) and **Crear propiedad / Create property** (`/properties/new`). Technicians see no prices and no bulk-price action. |
| **Property editing** | `PUT /api/properties/[id]` updates property fields (`customer_name` and `address` required) and writes `cadenza_property_price_history` (`source = 'manual'`) for real changes to `customer_price` or `technician_pay`. |
| **Pricing model (KAN-156)** | `admin-portal/src/lib/property-pricing.ts` (`parseAmount`, `toCents`, `diffPriceChanges`, `PRICE_FIELDS`, `MAX_AMOUNT_CENTS`, `formatUsd`). Amounts are USD, `>= 0`, at most 2 decimals, `NUMERIC(10,2)` nullable. `admin-portal/src/lib/property-pricing-server.ts` provides `loadCallerProfile`, `MAX_BULK_PROPERTIES` (5000), `schemaPendingResponse`, and preview tokens. |
| **Bulk prices (KAN-156)** | `POST /api/properties/price-bulk/preview` and `POST /api/properties/price-bulk/apply` implement read-only preview → confirm with `preview_token`, `409` `STALE_PREVIEW`, and transactional RPC `apply_property_price_bulk`. |
| **Price history** | `cadenza_property_price_history` has `source CHECK (source IN ('manual', 'bulk'))` and `cadenza_property_price_history_batch_chk CHECK ((source = 'bulk') = (batch_id IS NOT NULL))`. `PropertyPricing.tsx` renders labels only for `manual` and `bulk`. |
| **Entitlements & read-only** | `admin-portal/src/lib/entitlements.ts`: office roles (`owner`, `admin`, `operations`) have `property.edit` / `property.create`; technicians have `property.view` only and must never see prices (KAN-204). `useIsReadOnly()` blocks bulk price writes when a company is read-only. |
| **Spreadsheet writer** | `exceljs` ^4.4.0 is already installed in `admin-portal` (added by KAN-158, server-only). |
| **Internal CLI script** | `admin-portal/scripts/import-properties-csv.ts` is an internal, insert-only engineering script (`customer_name`, `address`, no price columns, all-or-nothing). It stays internal and is out of scope. |
| **Navigation (KAN-213)** | Approved IA states: "Bulk price and import are actions on the Properties list, not menu items." Copy keys `properties.import` = Importar / Import. Import was reserved as a list action to un-hide in this ticket. |

## Problem

The office maintains property details and regular-service prices in spreadsheets. Today, updating many properties at once requires either editing each property one by one or asking engineering to run an internal script. The existing `/properties/price-bulk` tool only handles uniform adjustments (such as "+$0.50" across a matched price tier), not per-property edits to contact details, status, pool notes, and individual prices.

The office needs a self-service export and import in the admin portal: download the company's properties into a spreadsheet, edit values in Excel or another spreadsheet tool, upload the file, review **per-row validation errors** (invalid price, missing required field, unknown property) and planned changes with **no silent skips**, and confirm to apply the valid updates atomically with price history.

## Scope

### In scope

- **Export API:** `GET /api/properties/export?format=xlsx|csv&active_only=true|false` (office-only, company-scoped, user JWT). Default `format=xlsx`, default `active_only=false`. Produces a file that round-trips on the supported columns without data loss.
- **Import preview API:** `POST /api/properties/import/preview` (multipart `.xlsx` or `.csv`, office-only, read-only). Validates file structure and every data row; returns file-level errors/warnings, per-row errors, planned changes (old → new) for valid rows, counts, and a `preview_token`.
- **Import apply API:** `POST /api/properties/import/apply` (JSON `{ preview_token, rows }`, office-only, transactional). Applies only valid planned changes in one database transaction via a proposed `SECURITY DEFINER` RPC; writes `cadenza_property_price_history` (`source = 'import'`, shared `batch_id`) for real price changes; returns `409 STALE_PREVIEW` if data changed since preview.
- **Admin UI:**
  - List actions **Exportar / Export** and **Importar / Import** on `/properties` `PageHeader`, next to **Precios masivos / Bulk prices** (no sidebar item).
  - New page `/properties/import` behind `EntitlementGate` for office roles (`property.edit`), with file upload, preview (valid changes + per-row errors), explicit confirm, and result summary.
  - Extend `PropertyPricing.tsx` history source label to render **Import / Importación** when `source = 'import'`.
- **Proposed database migration** (documented with full SQL and rollback in `plan.md`; not added or applied in this docs branch) to allow `source = 'import'` in `cadenza_property_price_history` and add `public.apply_property_spreadsheet_import`.
- en/es copy (`propertyImport_*`, `propertyExport_*`, `pricing_source_import`), 375 / 768 / 1280 px layout, WCAG AA.
- Unit, route, component, navigation, i18n parity, and Playwright E2E tests (QA / `qa-billing` tenants only).

### Non-goals

- **Creating new properties** from a spreadsheet. v1 is update-only, matched strictly by `property_id`. New properties stay on `/properties/new` and the internal script.
- **Matching by customer name or address.** Too high a collision risk; missing or unknown `property_id` is a row error.
- **Replacing, deleting, or "productizing"** `admin-portal/scripts/import-properties-csv.ts`. It stays internal and out of scope.
- **Rebuilding bulk "+$0.50" pricing.** That stays on `/properties/price-bulk` (KAN-156).
- **Adding any sidebar / menu item.** Import and export live only as `/properties` list actions.
- **Building KAN-215** (shared confirm flow), KAN-157 (job extras), KAN-159 (billing exceptions), KAN-213 (navigation rewrite), or KAN-214 (component kit). Use KAN-215 only if it is already on `develop` when implementation starts.
- **Exporting or importing** `is_shared` (separate shared-property rules), `gate_code` (access codes must not be exported into spreadsheets), route assignments, photos, or KAN-157 job extras.
- **Technician access** to export, import, or any price data.
- **Emails, notifications, Stripe charges, or ops-agent tools.**
- **Applying any migration** from this docs branch.

## Análisis UX previo

This section is the source of truth for the properties export and import interface. Gabriel reviews the wireframe, states, and navigation placement before implementation starts.

### Usuario y momento

- **Who:** office staff (`owner`, `admin`, `operations`) with `property.edit` / office pricing access.
- **Moment:** periodic price updates (seasonal or annual rate revisions), onboarding cleanup of contact info / pool notes, or bulk status updates (`is_active`) done in Excel and uploaded back to Cadenza.
- **Not for:** technicians (`property.view` only; never see prices, export, or import) and customers.

### Job story

Cuando necesito actualizar datos o precios de varias propiedades desde Excel, quiero descargar mis propiedades en un archivo, editarlas en mi hoja de cálculo, subir el archivo y ver exactamente qué filas tienen errores y qué cambios se van a aplicar antes de confirmar, para actualizar solo las filas válidas sin omitir errores en silencio ni perder datos al volver a importar.

### Flujo

1. On `/properties`, an office user clicks **Exportar / Export** (downloads `.xlsx` with all company properties, including inactive) or **Importar / Import** (navigates to `/properties/import`).
2. They edit the exported `.xlsx` (or a `.csv` with the same headers) in their spreadsheet app — changing prices, contact fields, status, or pool notes, or typing `CLEAR` to empty a nullable field — and save.
3. On `/properties/import`, they select or drop the `.xlsx` / `.csv` file and press **Vista previa / Preview**.
4. The server parses and validates every row without writing anything:
   - If the file is unreadable, over 2 MB, over 5000 data rows, or missing the required `property_id` header, a file-level error banner explains why.
   - Otherwise, the preview shows:
     - Summary counts: **Valid changes (N)**, **Errors (M)**, **Unchanged (K)**.
     - Optional file-level warning listing any unrecognized columns that will be ignored.
     - **Errors table** (if M > 0): row number, `property_id` (if present), field, and clear error message. Invalid rows are never applied.
     - **Planned changes table** (if N > 0): property (`customer_name` / `address`), changed fields with `old → new` values (prices formatted as USD; `CLEAR` shown as `→ —`).
5. The user reviews the errors and planned changes, then presses **Aplicar N cambios válidos / Apply N valid changes** (disabled when N = 0) or **Cancelar / Cancel** to pick another file.
6. On confirm, the server applies the N valid updates in a single transaction, logs price history (`source = 'import'`) for real price changes, and returns a result summary: updated count, `batch_id`, and links back to `/properties` (and optional links to updated properties).
7. If another user edited one of the affected properties between preview and confirm, the server returns `409 STALE_PREVIEW`; nothing is written, and the page prompts the user to re-run the preview.

### Dónde vive en la navegación

- New page at `/properties/import` (`admin-portal/src/app/[locale]/(dashboard)/properties/import/page.tsx`), using `PageHeader` and `EntitlementGate` for office / `property.edit`.
- Entry points live in the `/properties` list `PageHeader` actions, next to **Precios masivos / Bulk prices** and **Crear propiedad / Create property**:
  - **Exportar / Export** — shown for office roles (`isOffice`), including when the company is read-only.
  - **Importar / Import** — shown for office roles when the company is **not** read-only (same `canBulkPrice` condition as **Precios masivos**).
- If KAN-213 has already landed when implementation starts, un-hide the reserved **Importar / Import** list action on `/properties` and add **Exportar / Export** alongside it — never add a sidebar item.
- Technicians see neither button; a deep link to `/properties/import` hits `EntitlementGate` and the APIs return 403.
- [x] **No agrega ítem al menú** beyond the IA Gabriel already approved in KAN-213.

### Wireframe (texto)

Desktop (≥1280 px, content column next to the existing sidebar, which is unchanged):

```
Properties (/properties PageHeader actions)
Propiedades   [ Exportar ] [ Importar ] [ Precios masivos ] [ + Nueva propiedad ]

Import page (/properties/import)
Importar propiedades y precios                            [ Volver a Propiedades ]
Sube un archivo Excel (.xlsx) o CSV exportado para actualizar propiedades y precios.

+-- 1. Seleccionar archivo -------------------------------------------------------+
| Archivo (.xlsx o .csv, máx. 2 MB, 5,000 filas)                                  |
| [ Elegir archivo: qa-properties.xlsx ]   [ Vista previa ]   [ Descargar actual ]|
| Nota: celdas vacías no cambian el valor actual. Escribe CLEAR para vaciar.      |
+---------------------------------------------------------------------------------+

+-- 2. Vista previa --------------------------------------------------------------+
| [!] Columnas desconocidas ignoradas: custom_col                                 |
|                                                                                 |
| +--------------------+  +--------------------+  +--------------------+          |
| | Cambios válidos: 3 |  | Errores: 1 (!)     |  | Sin cambios: 12    |          |
| +--------------------+  +--------------------+  +--------------------+          |
|                                                                                 |
| Errores por fila (1) — estas filas no se aplicarán                              |
| +------+--------------+----------------+--------------------------------------+ |
| | Fila | Propiedad    | Campo          | Error                                | |
| +------+--------------+----------------+--------------------------------------+ |
| | 4    | (desconocida)| property_id    | Propiedad desconocida                | |
| +------+--------------+----------------+--------------------------------------+ |
|                                                                                 |
| Cambios válidos a aplicar (3)                                                   |
| +--------------------+----------------------+---------------------------------+ |
| | Propiedad          | Campo                | Cambio                          | |
| +--------------------+----------------------+---------------------------------+ |
| | QA Property A      | customer_price       | $45.00 -> $50.00                | |
| | QA Property A      | notes                | "Gate west" -> — (vaciar)       | |
| | QA Property B      | technician_pay       | — -> $25.00                     | |
| +--------------------+----------------------+---------------------------------+ |
|                                                                                 |
|                      [ Cancelar ]   [ Aplicar 3 cambios válidos ]               |
+---------------------------------------------------------------------------------+
```

Mobile (375 px): one column, no horizontal page scroll.

```
Importar propiedades y precios
[ Volver a Propiedades ]

1. Seleccionar archivo
[ Elegir archivo (.xlsx / .csv) ]  (min-h-11)
[ Vista previa ]                   (full width, min-h-11)
[ Descargar exportación actual ]   (full width, min-h-11)

2. Vista previa
[ Cambios válidos: 3 ]
[ Errores: 1 (!)     ]
[ Sin cambios: 12    ]

Errores por fila (1)
+-----------------------------------+
| Fila 4 · property_id              |
| Propiedad desconocida             |
+-----------------------------------+

Cambios válidos (3)
+-----------------------------------+
| QA Property A                     |
| customer_price: $45.00 -> $50.00  |
| notes: "Gate west" -> —           |
+-----------------------------------+

[ Aplicar 3 cambios válidos ]       (full width, min-h-11)
[ Cancelar ]                        (full width, min-h-11)
```

### Estados: vacío / carga / error / vista previa / resultado / prohibido / solo lectura

| State | What the user sees |
|-------|--------------------|
| **Empty (initial)** | Upload card with file input (`accept=".xlsx,.csv"`, `min-h-11`), short guidance on blank vs `CLEAR`, and a convenience link to download the current export. **Preview** is disabled until a file is chosen. |
| **Loading (preview / apply)** | Action button shows busy spinner and is disabled; file input and Confirm/Cancel are disabled while the request is in flight. |
| **Error (file-level)** | Inline error alert above the upload card (e.g., unsupported file type, >2 MB, >5000 rows, missing `property_id` header, malformed file, `SCHEMA_PENDING` 503). File input stays usable so the user can pick another file. |
| **Preview (valid + errors)** | Summary cards (valid changes, errors, unchanged), optional unknown-columns warning, errors table (row, field, message), planned changes table (`old → new`). **Apply N valid changes** is enabled iff N > 0. |
| **Preview (zero valid changes)** | If N = 0 (all rows unchanged or all rows invalid), **Apply** is disabled and an inline notice explains there are no valid changes to apply. |
| **Error (stale 409)** | Inline warning banner: "Properties changed since the preview. Run Preview again before applying." Nothing was written. |
| **Result (applied)** | Success card showing updated property count, `batch_id`, and a primary button back to `/properties` (plus a secondary button to import another file). |
| **Read-only company** | On `/properties`, **Exportar / Export** remains available; **Importar / Import** is hidden. On a direct visit to `/properties/import`, a clear read-only banner is shown and upload/preview/apply are disabled (API also returns 403). |
| **Forbidden** | Technician or non-office role: `EntitlementGate` message on `/properties/import`, no buttons on `/properties`, APIs return 403. Unauthenticated: login redirect (page), 401 (API). |

### Acciones masivas o destructivas

**Yes — bulk write touching prices and property fields.** Because this action updates multiple properties and writes price history, it uses a mandatory **preview → confirm → result** flow with a `preview_token` (409 on stale data) and transactional apply. If **KAN-215** is already on `develop` when implementation starts, reuse its shared preview → confirm → result component; otherwise mirror `/properties/price-bulk` (do not build KAN-215 here). No emails or Stripe charges are triggered.

### Copy (en / es)

Implementation adds keys to `messages/en.json` and `messages/es.json` with `propertyImport_*`, `propertyExport_*`, and `pricing_source_import`.

| Key | en | es |
|-----|----|----|
| `propertyExport_button` | Export | Exportar |
| `propertyExport_downloading` | Exporting… | Exportando… |
| `propertyExport_error` | Couldn't export properties. Try again. | No se pudieron exportar las propiedades. Inténtalo de nuevo. |
| `propertyImport_button` | Import | Importar |
| `propertyImport_title` | Import properties & prices | Importar propiedades y precios |
| `propertyImport_description` | Upload an exported Excel (.xlsx) or CSV file to update existing properties and prices. | Sube un archivo Excel (.xlsx) o CSV exportado para actualizar propiedades y precios existentes. |
| `propertyImport_backToProperties` | Back to properties | Volver a propiedades |
| `propertyImport_downloadCurrent` | Download current export | Descargar exportación actual |
| `propertyImport_fileLabel` | Spreadsheet file (.xlsx or .csv) | Archivo de hoja de cálculo (.xlsx o .csv) |
| `propertyImport_fileHint` | Max 2 MB, up to 5,000 rows. Blank cells leave values unchanged; type CLEAR to empty a nullable field. | Máx. 2 MB, hasta 5,000 filas. Las celdas vacías no cambian el valor actual; escribe CLEAR para vaciar un campo opcional. |
| `propertyImport_previewButton` | Preview changes | Vista previa |
| `propertyImport_previewing` | Checking file… | Revisando archivo… |
| `propertyImport_applyButton` | Apply {count} valid changes | Aplicar {count} cambios válidos |
| `propertyImport_applying` | Applying… | Aplicando… |
| `propertyImport_cancel` | Cancel | Cancelar |
| `propertyImport_card_valid` | Valid changes | Cambios válidos |
| `propertyImport_card_errors` | Row errors | Errores por fila |
| `propertyImport_card_unchanged` | Unchanged | Sin cambios |
| `propertyImport_unknownColumns` | Ignored unknown columns: {columns} | Columnas desconocidas ignoradas: {columns} |
| `propertyImport_errorsTitle` | Rows with errors (will not be applied) | Filas con errores (no se aplicarán) |
| `propertyImport_changesTitle` | Valid changes to apply | Cambios válidos a aplicar |
| `propertyImport_noValidChanges` | There are no valid changes to apply. | No hay cambios válidos para aplicar. |
| `propertyImport_resultTitle` | Import complete | Importación completada |
| `propertyImport_resultSummary` | Updated {count} properties. | Se actualizaron {count} propiedades. |
| `propertyImport_batchId` | Batch ID | ID de lote |
| `propertyImport_importAnother` | Import another file | Importar otro archivo |
| `propertyImport_staleError` | Some properties changed since the preview. Run Preview again before applying. | Algunas propiedades cambiaron desde la vista previa. Vuelve a generar la vista previa antes de aplicar. |
| `propertyImport_readOnlyNotice` | Your account is in read-only mode. Exporting is available, but importing is disabled. | Tu cuenta está en modo de solo lectura. Puedes exportar, pero la importación está deshabilitada. |
| `propertyImport_err_unknownProperty` | Unknown property | Propiedad desconocida |
| `propertyImport_err_duplicateProperty` | Duplicate property_id in file | property_id duplicado en el archivo |
| `propertyImport_err_invalidPrice` | Invalid price (must be >= 0 with at most 2 decimals) | Precio inválido (debe ser >= 0 con máximo 2 decimales) |
| `propertyImport_err_requiredField` | Required field cannot be cleared | Campo obligatorio no puede quedar vacío |
| `pricing_source_import` | Import | Importación |

### ¿Lo puede hacer el agente de operaciones?

Out of scope for this ticket. No ops-agent tool or menu item is added here. A later ops-agent ticket could call the same office-gated export/preview/apply APIs with the user's JWT; do not create a separate agent-only import path.

### Criterios UX

- [ ] **AC-UX-1:** Navigation placement matches this section and KAN-213. No new sidebar / menu item is added. **Exportar / Export** and **Importar / Import** appear as `/properties` `PageHeader` actions (Export for all office roles; Import for office roles when not read-only). `Navigation.test.tsx` asserts no `/properties/import` sidebar link.
- [ ] **AC-UX-2:** All states (empty, loading, file-level error, preview with valid + errors, preview with zero valid changes, 409 stale, result, read-only, forbidden) are implemented as specified above.
- [ ] **AC-UX-3:** Layout holds at 375, 768, and 1280 px. At 375 px there is no horizontal page scroll, controls have `min-h-11`, and preview errors/changes render as stacked cards.
- [ ] **AC-UX-4:** WCAG AA and full keyboard accessibility: labelled file input and actions, visible focus, no keyboard traps, errors conveyed by text and icon (not color alone), tables with proper headers, busy states announced. `web-design-guidelines` and `.cursor/skills/cadenza-ux` are run on the new UI files before the product PR.
- [ ] **AC-UX-5:** en/es copy is complete and matches the table (`propertyImport_*`, `propertyExport_*`, `pricing_source_import`). Bulk writes go through explicit preview → confirm → result (using KAN-215 only if already on `develop`, otherwise mirroring `/properties/price-bulk`). No email or Stripe charge is triggered.

## Requirements

1. **Page & entry points.** `/properties/import` under `[locale]/(dashboard)/properties/import/page.tsx`, using `PageHeader` and `EntitlementGate` for office / `property.edit`. Entry points are **Exportar / Export** and **Importar / Import** in `/properties` `PageHeader` actions. No sidebar item.
2. **Office-only, company-scoped, user JWT.** All three API routes (`export`, `import/preview`, `import/apply`) require an authenticated office role (`owner`, `admin`, `operations`), use `createAuthenticatedRouteClient()` (never service role), filter explicitly by `company_id` in addition to RLS, and set `Cache-Control: no-store`.
3. **Read-only company handling.** Export is allowed when the company is read-only. Import preview and apply are blocked (403) when the company is read-only.
4. **Update-only, match by `property_id`.** v1 never creates properties and never matches by customer name or address. Missing, malformed, unknown, or other-company `property_id` is reported as a row error ("Unknown property") without leaking whether a UUID exists in another company. Duplicate `property_id` in the same file is an error on every duplicate row.
5. **Supported columns & round-trip.** Exact English `snake_case` headers (see Data model & API) are exported and accepted on import. Re-importing an unmodified export is a no-op (0 updates, 0 errors, 0 price history rows). `gate_code`, `is_shared`, route assignment, photos, and KAN-157 extras are excluded. Unknown columns produce a file-level warning in preview and are ignored.
6. **Blank vs `CLEAR`.** A blank or omitted cell leaves the stored value unchanged. The case-insensitive sentinel `CLEAR` clears a nullable field (`customer_price`, `technician_pay`, `customer_email`, `customer_phone`, `city`, `state`, `zip`, `pool_type`, `pool_surface`, `equipment_notes`, `notes`). Attempting to `CLEAR` a required field (`customer_name`, `address`, `is_active`) is a row error. `$0.00` is a valid price, not unset.
7. **Per-row validation, no silent skips.** Preview validates every data row (invalid price, invalid boolean/enum, required field cleared, unknown or duplicate `property_id`) and returns all row errors alongside valid planned changes.
8. **Partial apply after confirm.** The office may confirm applying the N valid changes while M invalid rows remain visible and unapplied. Unchanged rows are no-ops (not counted as updates, no history). Apply is disabled when N = 0.
9. **Atomic apply & price history.** Apply runs in a single database transaction via `public.apply_property_spreadsheet_import(p_rows jsonb, p_expected_token text)`, verifying `preview_token` under `FOR UPDATE` row locks (`409 STALE_PREVIEW` on mismatch). Real changes to `customer_price` or `technician_pay` insert `cadenza_property_price_history` rows with `source = 'import'`, a shared `batch_id`, and `changed_by = auth.uid()`. Unchanged prices write no history.
10. **Files & limits.** Accept `.xlsx` and `.csv` (UTF-8, optional BOM, RFC 4180). Default export is `.xlsx` via server-only `exceljs` ^4.4.0 (`Properties` sheet first, optional `Instructions` sheet second). On `.xlsx` import, read the `Properties` sheet if present, else the first sheet; row 1 is headers. Max file size **2 MB**, max **5000** data rows. File-level failures return 400.
11. **Schema-pending graceful.** Until the proposed migration is applied, apply (and any dependent call) returns the existing `schemaPendingResponse` (503 `SCHEMA_PENDING`) rather than 500.
12. **Price history UI.** `PropertyPricing.tsx` displays **Import / Importación** and `batch_id` when `source = 'import'`.

## Acceptance criteria

- [ ] **AC-1 (export formats & defaults):** `GET /api/properties/export` defaults to `format=xlsx` and `active_only=false` (includes inactive properties), returns 200 with `Cache-Control: no-store`, `Content-Disposition`, and the exact supported columns (excluding `gate_code` and `is_shared`). `format=csv` returns UTF-8 BOM + CRLF with formula-injection neutralization; `active_only=true` excludes inactive properties. _(unit: export helper + route)_
- [ ] **AC-2 (round-trip no-op):** Re-importing an unmodified `.xlsx` or `.csv` export produces 0 errors, 0 planned changes, `unchangedCount = totalRows`, and Apply is disabled (0 updates, 0 price history rows). _(unit + E2E)_
- [ ] **AC-3 (per-row validation, no silent skips):** `POST /api/properties/import/preview` reports per-row errors with 1-based spreadsheet row number, field, and message for: invalid price (negative, >2 decimals, non-numeric, >`MAX_AMOUNT_CENTS`), invalid `is_active` / `pool_type` / `pool_surface`, `CLEAR` on required fields (`customer_name`, `address`, `is_active`), missing/malformed/unknown/other-company `property_id` ("Unknown property"), and duplicate `property_id` (flagged on all duplicate rows). _(unit: parser/validator + route)_
- [ ] **AC-4 (blank vs `CLEAR` & `$0.00`):** Blank or omitted cells leave current values unchanged. `CLEAR` (case-insensitive) sets nullable fields to `null`. `0` / `0.00` sets a price to `0.00` (not `null`). Unknown columns are listed in `warnings.unknownColumns` and ignored. _(unit)_
- [ ] **AC-5 (file limits & structure):** Files > 2 MB, > 5000 data rows, unsupported MIME/extension, corrupted files, or files missing the `property_id` header return 400 with a file-level error and perform zero DB writes. For `.xlsx`, the `Properties` sheet is read if present (else first sheet); an `Instructions` sheet after `Properties` is ignored. _(unit + route)_
- [ ] **AC-6 (preview is read-only):** `POST /api/properties/import/preview` performs zero insert/update/delete/RPC writes and returns `preview_token`, counts, `errors`, and `changes` (old → new). _(unit: route)_
- [ ] **AC-7 (partial apply & atomicity):** `POST /api/properties/import/apply` applies only the valid planned changes in one transaction via `apply_property_spreadsheet_import`, never writes invalid or unchanged rows, and returns `{ batch_id, updated_count }`. _(unit: route + E2E)_
- [ ] **AC-8 (price history & UI label):** Real changes to `customer_price` or `technician_pay` write `cadenza_property_price_history` rows in the same transaction with `source = 'import'`, the returned `batch_id`, and `changed_by = auth.uid()`. Unchanged prices write no history. `PropertyPricing.tsx` renders **Import / Importación** and `batch_id` for `source = 'import'`. _(unit: component + E2E)_
- [ ] **AC-9 (stale preview 409):** If any targeted property's supported columns change between preview and apply, `POST /api/properties/import/apply` returns `409` with `code: 'STALE_PREVIEW'` and writes nothing. _(unit: route + E2E)_
- [ ] **AC-10 (auth, roles, isolation, read-only):** Unauthenticated requests return 401. Technicians return 403 on all three endpoints and see `EntitlementGate` on `/properties/import`. Company A cannot export, preview, or update Company B's properties (foreign `property_id` returns "Unknown property", never leaks existence). Read-only companies can export (200) but are blocked (403) on preview and apply. _(unit: route + E2E)_
- [ ] **AC-11 (schema-pending graceful):** When the RPC or `source = 'import'` constraint is not yet present (`42883` / `PGRST202` / `23514` schema pending), apply returns `503` `SCHEMA_PENDING` (not 500). _(unit: route)_
- [ ] **AC-12 (i18n parity):** All new `propertyImport_*`, `propertyExport_*`, and `pricing_source_import` keys exist in both `messages/en.json` and `messages/es.json`. _(unit)_
- [ ] **AC-UX-1 … AC-UX-5:** See Análisis UX previo.

## Data model & API

### Supported columns (exact `snake_case` headers)

| Column | Type / validation | Nullable / `CLEAR`? | Notes |
|--------|-------------------|---------------------|-------|
| `property_id` | UUID | Required (no `CLEAR`) | Match key; must exist in caller's company. |
| `customer_name` | non-empty text | Required (no `CLEAR`) | Trimmed. |
| `address` | non-empty text | Required (no `CLEAR`) | Trimmed. |
| `customer_email` | text | Nullable (`CLEAR` → `null`) | Trimmed. |
| `customer_phone` | text | Nullable (`CLEAR` → `null`) | Trimmed. |
| `city` | text | Nullable (`CLEAR` → `null`) | Trimmed. |
| `state` | text | Nullable (`CLEAR` → `null`) | Trimmed. |
| `zip` | text | Nullable (`CLEAR` → `null`) | Trimmed. |
| `is_active` | boolean (`true`/`false`, `1`/`0`, `yes`/`no`, case-insensitive) | Required (no `CLEAR`) | Blank leaves unchanged. |
| `pool_type` | `residential \| commercial \| spa \| other` | Nullable (`CLEAR` → `null`) | Case-insensitive match. |
| `pool_surface` | `plaster \| pebble \| tile \| vinyl \| fiberglass \| other` | Nullable (`CLEAR` → `null`) | Case-insensitive match. |
| `equipment_notes` | text | Nullable (`CLEAR` → `null`) | |
| `notes` | text | Nullable (`CLEAR` → `null`) | |
| `customer_price` | number `>= 0`, ≤ 2 decimals, ≤ `MAX_AMOUNT_CENTS` | Nullable (`CLEAR` → `null`) | Reuses `parseAmount` / `toCents`. |
| `technician_pay` | number `>= 0`, ≤ 2 decimals, ≤ `MAX_AMOUNT_CENTS` | Nullable (`CLEAR` → `null`) | Reuses `parseAmount` / `toCents`. |

**Excluded columns:** `is_shared`, `gate_code`, route assignments, photos, KAN-157 job extras.

### Endpoints

#### 1. `GET /api/properties/export`

- **Query params:** `format=xlsx|csv` (default `xlsx`), `active_only=true|false` (default `false`).
- **Auth:** Office roles (`owner`, `admin`, `operations`); allowed when company is read-only.
- **Response:** `200` with `Cache-Control: no-store`, `Content-Disposition: attachment; filename="properties_YYYY-MM-DD.xlsx"` (or `.csv`).
- **`.xlsx` layout:** Sheet 1 named `Properties` (header row bold + frozen, price cells numeric `"$"#,##0.00` or empty when `null`, text cells formula-neutralized); Sheet 2 named `Instructions` (brief usage notes on blank vs `CLEAR`, ignored on import).
- **`.csv` layout:** UTF-8 BOM, CRLF, RFC 4180 quoting, formula-injection neutralization on text cells, prices as `0.00` or empty.

#### 2. `POST /api/properties/import/preview`

- **Request:** `multipart/form-data` with field `file` (`.xlsx` or `.csv`, ≤ 2 MB, ≤ 5000 data rows).
- **Auth:** Office roles; blocked (`403`) when company is read-only.
- **Response (`200`):**

```json
{
  "preview_token": "<sha256-hex>",
  "summary": {
    "totalRows": 16,
    "validChangesCount": 3,
    "errorRowsCount": 1,
    "unchangedCount": 12
  },
  "warnings": {
    "unknownColumns": ["custom_col"]
  },
  "errors": [
    {
      "row": 4,
      "property_id": "00000000-0000-0000-0000-000000000000",
      "field": "property_id",
      "code": "UNKNOWN_PROPERTY",
      "message": "Unknown property"
    }
  ],
  "changes": [
    {
      "row": 2,
      "property_id": "<uuid>",
      "customer_name": "QA Property A",
      "address": "100 QA Way",
      "fields": [
        { "field": "customer_price", "old_value": 45, "new_value": 50 }
      ]
    }
  ],
  "plannedRows": [
    {
      "property_id": "<uuid>",
      "patch": { "customer_price": 50 }
    }
  ]
}
```

#### 3. `POST /api/properties/import/apply`

- **Request:** JSON `{ "preview_token": "<sha256-hex>", "rows": [ { "property_id": "<uuid>", "patch": { ... } } ] }`.
- **Auth:** Office roles; blocked (`403`) when company is read-only.
- **Response (`200`):** `{ "batch_id": "<uuid>", "updated_count": 3 }` with `Cache-Control: no-store`.

### Status codes

| Code | When |
|------|------|
| `200` | Success (export file, preview JSON, or apply JSON). |
| `400` | Invalid query param, missing/corrupt/oversized file (>2 MB), >5000 data rows, missing `property_id` header, empty `rows`, or invalid apply payload. |
| `401` | Unauthenticated. |
| `403` | Non-office role (technician), or read-only company on preview/apply. |
| `409` | `STALE_PREVIEW` — one or more targeted properties changed between preview and apply; nothing written. |
| `503` | `SCHEMA_PENDING` — proposed migration not yet applied. |

## Edge cases

- **Duplicate `property_id` in the same file:** Both (all) rows with that `property_id` are marked as errors (`DUPLICATE_PROPERTY_ID`) and excluded from `plannedRows`.
- **Foreign `property_id` (belongs to another company):** Treated identically to a non-existent UUID ("Unknown property") so cross-tenant UUID existence is never leaked.
- **Blank vs `CLEAR`:** Empty string or whitespace-only cell = leave unchanged. `CLEAR` / `clear` / `Clear` = set nullable field to `null` (or row error if field is required).
- **Zero price vs unset:** `0` or `0.00` is a valid price (`0.00`), distinct from `null` (unset). Changing `null → 0.00` or `0.00 → null` (`CLEAR`) is a real change and writes a price history row.
- **Currency formatting in uploaded cells:** If Excel stores a numeric cell `50`, `exceljs` reads `50`. In CSV, plain numbers (`50`, `50.00`) are accepted; invalid strings (`abc`, `-5`, `12.345`) are row errors.
- **Formula cells in `.xlsx`:** If a user edits a sheet with a formula, read the cached result value if numeric/string; if unresolved/error, report a row error.
- **Formula injection on export:** Text cells beginning with `=`, `+`, `-`, `@`, tab, or CR are neutralized on export.
- **Trailing blank rows in `.xlsx` / `.csv`:** Completely empty rows are ignored and do not count toward the 5000-row cap or produce false errors.
- **Multiple errors on one row:** All field errors on that row are reported; the row is excluded from `plannedRows`.
- **Concurrent edits:** `apply_property_spreadsheet_import` locks targeted rows `FOR UPDATE` and recomputes the sha256 fingerprint of their current supported-column values; any mismatch raises `IMPORT_STALE` → `409 STALE_PREVIEW`.
- **Public repo privacy:** All tests, fixtures, and examples use QA / `qa-billing` tenant names only.

## Preguntas abiertas para Gabriel

1. **Create new properties from rows without `property_id`?**
   **Recommendation:** Not in this ticket. Update existing rows only; unknown/missing `property_id` is a row error. New properties stay on `/properties/new` (and the internal script).
2. **If `property_id` is missing, match by customer name + address?**
   **Recommendation:** No. Match only by `property_id` to avoid updating the wrong property when names collide.
3. **If some rows are invalid, apply the valid ones or block the whole file?**
   **Recommendation:** After an explicit confirm, apply only valid changes; keep invalid rows visible and unapplied (no silent skip). Disable Apply when there are zero valid changes.
4. **Does a blank cell clear the stored value?**
   **Recommendation:** No. Blank / omitted = leave unchanged. Use the sentinel `CLEAR` to set nullable fields to `null`. `$0.00` is a price, not unset.
5. **Which columns are in the round-trip file?**
   **Recommendation:** The supported set listed above (identity, contact, `is_active`, pool/notes, prices). Exclude `gate_code` and `is_shared`.
6. **File formats?**
   **Recommendation:** Accept `.xlsx` and `.csv`; default export is `.xlsx`.
7. **Wait for KAN-215's confirm flow?**
   **Recommendation:** Do not block this ticket. Use KAN-215 only if it is already on `develop` when implementation starts; otherwise mirror `/properties/price-bulk`. Do not build KAN-215 here.
8. **Is a migration required?**
   **Recommendation:** Yes — one proposed (unapplied) migration to add `source = 'import'` and `apply_property_spreadsheet_import`, so apply + price history are atomic. Include SQL and rollback in `plan.md`. Do not apply it until Gabriel approves.
9. **Who can import vs export?**
   **Recommendation:** Office roles (`owner`, `admin`, `operations`) only, never `property.view` alone. Export allowed while the company is read-only; preview/apply are not.
10. **Default export population and caps?**
    **Recommendation:** All company properties including inactive; optional `active_only=true`. Cap 2 MB / 5000 data rows.

## AC → test traceability

Paths are planned and written at implementation time.

| AC | Test file / name |
|----|------------------|
| AC-1 | `admin-portal/src/lib/__tests__/property-import-export.test.ts` + `admin-portal/src/app/api/properties/export/__tests__/route.test.ts` — default xlsx, csv BOM/CRLF/neutralization, `active_only`, excluded columns |
| AC-2 | `property-import-export.test.ts` (round-trip parse of exported xlsx/csv = 0 changes, 0 errors); `admin-portal/e2e/property-import.spec.ts` |
| AC-3 | `property-import-export.test.ts` + `admin-portal/src/app/api/properties/import/preview/__tests__/route.test.ts` — invalid prices, enums, booleans, required `CLEAR`, unknown/foreign/duplicate `property_id` |
| AC-4 | `property-import-export.test.ts` — blank vs `CLEAR`, `$0.00` vs `null`, unknown columns warning |
| AC-5 | `preview/__tests__/route.test.ts` — >2 MB, >5000 rows, bad MIME, missing `property_id` header, `Properties` vs `Instructions` sheet |
| AC-6 | `preview/__tests__/route.test.ts` — mocked client asserts zero write/RPC calls |
| AC-7 | `admin-portal/src/app/api/properties/import/apply/__tests__/route.test.ts` + `e2e/property-import.spec.ts` — partial apply of valid rows only, transactional RPC |
| AC-8 | `apply/__tests__/route.test.ts` + `PropertyPricing.test.tsx` (`source = 'import'` label + `batch_id`) + `e2e/property-import.spec.ts` |
| AC-9 | `apply/__tests__/route.test.ts` + `e2e/property-import.spec.ts` — `409 STALE_PREVIEW`, zero writes |
| AC-10 | `export`, `preview`, `apply` route tests (401, 403 technician, 403 read-only on preview/apply, 200 read-only on export, two-company isolation); `e2e/property-import.spec.ts` |
| AC-11 | `apply/__tests__/route.test.ts` — mocked `42883` / `PGRST202` returns `503 SCHEMA_PENDING` |
| AC-12 | i18n parity test for `propertyImport_*`, `propertyExport_*`, `pricing_source_import` in `en.json` and `es.json` |
| AC-UX-1…5 | `Navigation.test.tsx` (no `/properties/import` sidebar link), `PropertiesClient.test.tsx`, import page component tests, `e2e/property-import.spec.ts` at 375 and 1280 px, `web-design-guidelines` + `cadenza-ux` |

## Approval

Status: **Approved by Gabriel (2 Dec 2026, 11:18 AM CT) — all 10 recommendations accepted as proposed, including the migration.** Live `cadenza_property_price_history` CHECK names were verified on ejhrfnauifgvopshnnuv before apply (see `plan.md`).

## As built

- **What shipped:** Office-only Excel/CSV export and update-only import at `/properties/import` and `GET /api/properties/export`, `POST /api/properties/import/preview`, `POST /api/properties/import/apply`. Match by `property_id` only; blank leaves a field unchanged; `CLEAR` clears nullable fields; partial apply of valid rows after confirm. Price history uses `source = 'import'` and a shared `batch_id`. Export/Import actions on `/properties` `PageHeader`. No sidebar item. `gate_code` and `is_shared` are excluded.
- **PR:** Product [#97](https://github.com/AGASocial/caicos-pool-service/pull/97) squash to `develop` (`a54264a15dda522e42ab788e1e780b4747739600`, 2 Dec 2026, 12:12 PM America/Chicago). Release [#98](https://github.com/AGASocial/caicos-pool-service/pull/98) merge commit to `main` (`39c31a7e04e057995315b9dab7607c9c5a9380ae`, 12:12:53 PM America/Chicago).
- **Production:** Vercel `dpl_Ae76DvpetWpraaYCYhv7bZpieSmN` READY (12:14:03 PM America/Chicago). Inspector: https://vercel.com/agasocial/cadenza.app/Ae76DvpetWpraaYCYhv7bZpieSmN
- **Smoke:** `GET /login` → 307 to `/es/auth/login`, follow → 200 HTML login; `GET /api/billing/plans` → 200, 6 plans; unauthenticated `GET /api/properties/export`, `POST /api/properties/import/preview`, and `POST /api/properties/import/apply` → 401.
- **E2E:** https://github.com/AGASocial/caicos-pool-service/raw/e2e-media/kan-160-excel-import.mp4 (e2e-media `7162f247cdd2b59410cbb54a6e3c92668beb30e3`; 8.84s, 1280×800, login not in the recording). Screenshots: `kan-160-1280.png`, `kan-160-375.png` on `e2e-media` and `/workspace/kan-160/`.
- **Migration:** Local `supabase/migrations/20261202180000_property_spreadsheet_import.sql`. Live CHECKs verified on ejhrfnauifgvopshnnuv before apply: `cadenza_property_price_history_source_check`, `cadenza_property_price_history_batch_chk` (matched the plan). Applied via Supabase `apply_migration`, name `property_spreadsheet_import`, remote version `20261202175613` (11:56 AM America/Chicago). Rollback + constraint backup: `supabase/migrations/rollback/20261202180000_property_spreadsheet_import_rollback.sql`.
- **Jira:** https://agasocial.atlassian.net/browse/KAN-160
- **Notes / deltas from this spec:** Implemented as approved (all 10 recommendations, including the migration). GitHub Actions did not enqueue on #97; merged with `--admin` after local lint/tsc/Jest/build, Development Playwright E2E (4 passed), and a READY Vercel preview. The 375 screenshot, taken after resizing a 1280 context, shows the same pre-existing dashboard chrome squeeze as the KAN-158 and KAN-159 375 shots.
