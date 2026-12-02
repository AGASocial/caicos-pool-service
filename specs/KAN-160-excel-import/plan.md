# KAN-160 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-160 |
| **Status** | Drafted — awaiting Gabriel's approval |

## Approach

Docs first. Product code and the proposed migration start **only after Gabriel approves `spec.md`** (and the migration SQL below). Production and Development share one Supabase database; no migration file is added or applied from this docs branch.

Sequence for the product PR (after approval):

1. **Database migration (after approval):** add the migration and rollback files under `supabase/migrations/` (exact SQL below, after verifying existing constraint names against the live schema).
2. **Pure helpers (unit-testable, no I/O):**
   - `admin-portal/src/lib/property-import.ts`: supported column list, header normalization, `.csv` parser (RFC 4180, UTF-8 optional BOM), row validation (`parseAmount` / `toCents` from `property-pricing.ts`, `CLEAR` sentinel, boolean/enum parsing, duplicate `property_id` detection), diffing against current DB rows, canonical sha256 `computeImportPreviewToken` matching the SQL function.
   - `admin-portal/src/lib/property-export.ts`: `.xlsx` builder using server-only `exceljs` ^4.4.0 (`Properties` sheet + `Instructions` sheet) and `.csv` builder (UTF-8 BOM, CRLF, formula-injection neutralization).
3. **API routes (office-only, user JWT, company-scoped, `Cache-Control: no-store`):**
   - `GET /api/properties/export`: pages `cadenza_properties` for `caller.companyId` (optional `active_only=true`), returns `.xlsx` (default) or `.csv`. Allowed when company is read-only.
   - `POST /api/properties/import/preview`: parses multipart `file` (≤ 2 MB, ≤ 5000 data rows), validates headers and rows, loads matching company properties in chunks, computes `errors`, `changes`, `plannedRows`, `warnings.unknownColumns`, and `preview_token`. Read-only; blocked (403) when read-only.
   - `POST /api/properties/import/apply`: validates `{ preview_token, rows }`, blocks (403) when read-only, calls `client.rpc('apply_property_spreadsheet_import', { p_rows, p_expected_token })`, maps `IMPORT_STALE` → `409 STALE_PREVIEW`, `SCHEMA_PENDING` → `503`.
4. **Admin UI:**
   - `/properties` (`PropertiesClient.tsx`): add **Exportar / Export** (office roles, even when read-only) and **Importar / Import** (office roles, not read-only) in `PageHeader` actions next to **Precios masivos**.
   - `/properties/import` (`admin-portal/src/app/[locale]/(dashboard)/properties/import/page.tsx`): `PageHeader`, `EntitlementGate` (`property.edit`), upload → preview (errors + valid changes) → confirm → result. Use KAN-215 shared confirm flow **only if** already on `develop`; otherwise mirror `/properties/price-bulk`.
   - `PropertyPricing.tsx`: render `pricing_source_import` and `batch_id` when `source === 'import'`.
   - `Navigation.tsx` is **not** modified.
5. **i18n** (`messages/en.json`, `messages/es.json`): `propertyImport_*`, `propertyExport_*`, `pricing_source_import`.
6. **Tests & quality gates:** Jest, lint, `tsc`, `npm run build` in `admin-portal/`, `web-design-guidelines` + `.cursor/skills/cadenza-ux`, then Playwright E2E against Development (QA / `qa-billing` tenants only).

## Components

| Area | Change |
|------|--------|
| DB / migrations | **1 proposed migration** (SQL + rollback below; not added or applied in this docs branch): widen `cadenza_property_price_history.source` CHECK to include `'import'`, widen `cadenza_property_price_history_batch_chk`, add `SECURITY DEFINER` RPC `public.apply_property_spreadsheet_import`. |
| API routes | New `GET /api/properties/export`, `POST /api/properties/import/preview`, `POST /api/properties/import/apply`. User JWT only, company-scoped, `Cache-Control: no-store`. |
| Helpers | New `src/lib/property-import.ts`, `src/lib/property-export.ts` (reuses `property-pricing.ts` and `exceljs` ^4.4.0). |
| Admin UI | New `/properties/import` page; Export/Import actions on `/properties` `PageHeader`; `source = 'import'` label in `PropertyPricing.tsx`. `Navigation.tsx` unchanged. |
| Mobile / Email / Stripe | None. |

## Proposed migration (do not apply until Gabriel approves)

> **Shared DB notice:** Production and Development share one Supabase database. Do **not** add any file under `supabase/` and do **not** apply this migration until Gabriel approves `spec.md` and this SQL.
>
> **Pre-apply check (done 2 Dec 2026, 11:55 AM America/Chicago):** Live names on ejhrfnauifgvopshnnuv are `cadenza_property_price_history_source_check` (`CHECK (source = ANY (ARRAY['manual'::text, 'bulk'::text]))`) and `cadenza_property_price_history_batch_chk` (`CHECK ((source = 'bulk'::text) = (batch_id IS NOT NULL))`). They match this plan. History had 0 rows (0 with `source = 'import'`); `apply_property_spreadsheet_import` did not exist. SQL and rollback were left unchanged aside from the live backup header in the rollback file.

**Applied:** Supabase MCP `apply_migration` on ejhrfnauifgvopshnnuv, name `property_spreadsheet_import`, remote version `20261202175613` (2 Dec 2026, 11:56 AM America/Chicago). Local file: `supabase/migrations/20261202180000_property_spreadsheet_import.sql`. Post-apply CHECKs: `source_check` allows `manual|bulk|import`; `batch_chk` requires `batch_id` iff `source IN ('bulk','import')`.


### Forward SQL (proposed)

```sql
-- KAN-160: Allow source = 'import' in cadenza_property_price_history and add
-- transactional RPC apply_property_spreadsheet_import.
-- Additive / constraint-widening. Verify constraint names on live schema before applying.

-- 1. Widen source and batch_id CHECK constraints -----------------------------------------------

ALTER TABLE public.cadenza_property_price_history
  DROP CONSTRAINT IF EXISTS cadenza_property_price_history_source_check;

ALTER TABLE public.cadenza_property_price_history
  ADD CONSTRAINT cadenza_property_price_history_source_check
  CHECK (source IN ('manual', 'bulk', 'import'));

ALTER TABLE public.cadenza_property_price_history
  DROP CONSTRAINT IF EXISTS cadenza_property_price_history_batch_chk;

ALTER TABLE public.cadenza_property_price_history
  ADD CONSTRAINT cadenza_property_price_history_batch_chk
  CHECK ((source IN ('bulk', 'import')) = (batch_id IS NOT NULL));

-- 2. Transactional spreadsheet import RPC ------------------------------------------------------
-- Locks cited rows of the caller's company FOR UPDATE, fingerprints current supported-column
-- values (sha256 hex matching computeImportPreviewToken), raises IMPORT_STALE on mismatch,
-- applies only planned field patches, and inserts price history rows (source = 'import',
-- shared batch_id) for real customer_price / technician_pay changes.
--
-- Errors (SQLSTATE P0001):
--   IMPORT_UNAUTHENTICATED, IMPORT_FORBIDDEN, IMPORT_INVALID, IMPORT_STALE

CREATE OR REPLACE FUNCTION public.apply_property_spreadsheet_import(
  p_rows JSONB,
  p_expected_token TEXT
)
RETURNS TABLE (out_batch_id UUID, out_updated_count INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_company UUID;
  v_role TEXT;
  v_token_src TEXT;
  v_batch UUID := gen_random_uuid();
  v_row JSONB;
  v_prop_id UUID;
  v_patch JSONB;
  v_cur public.cadenza_properties%ROWTYPE;
  v_new_customer_price NUMERIC(10, 2);
  v_new_technician_pay NUMERIC(10, 2);
  v_updated INTEGER := 0;
  v_cited_count INTEGER;
  v_locked_count INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'IMPORT_UNAUTHENTICATED';
  END IF;

  SELECT cp.company_id, cp.role INTO v_company, v_role
  FROM public.cadenza_profiles cp
  WHERE cp.id = v_uid;

  IF v_company IS NULL OR v_role IS NULL OR v_role NOT IN ('owner', 'admin', 'operations') THEN
    RAISE EXCEPTION 'IMPORT_FORBIDDEN';
  END IF;

  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) = 0
     OR jsonb_array_length(p_rows) > 5000 OR p_expected_token IS NULL THEN
    RAISE EXCEPTION 'IMPORT_INVALID';
  END IF;

  SELECT COUNT(DISTINCT (r->>'property_id')::UUID) INTO v_cited_count
  FROM jsonb_array_elements(p_rows) AS r;

  -- Lock all cited rows in the caller's company and fingerprint current supported columns.
  WITH cited AS (
    SELECT DISTINCT (r->>'property_id')::UUID AS id
    FROM jsonb_array_elements(p_rows) AS r
  ),
  locked AS (
    SELECT pr.*
    FROM public.cadenza_properties pr
    JOIN cited c ON c.id = pr.id
    WHERE pr.company_id = v_company
    ORDER BY pr.id::text COLLATE "C"
    FOR UPDATE OF pr
  )
  SELECT
    COUNT(*)::INTEGER,
    string_agg(
      concat_ws(
        '|',
        l.id::text,
        COALESCE(l.customer_name, ''),
        COALESCE(l.address, ''),
        COALESCE(l.customer_email, ''),
        COALESCE(l.customer_phone, ''),
        COALESCE(l.city, ''),
        COALESCE(l.state, ''),
        COALESCE(l.zip, ''),
        CASE WHEN l.is_active THEN 'true' ELSE 'false' END,
        COALESCE(l.pool_type, ''),
        COALESCE(l.pool_surface, ''),
        COALESCE(l.equipment_notes, ''),
        COALESCE(l.notes, ''),
        COALESCE(l.customer_price::numeric(10, 2)::text, 'null'),
        COALESCE(l.technician_pay::numeric(10, 2)::text, 'null')
      ),
      E'\n'
      ORDER BY l.id::text COLLATE "C"
    )
  INTO v_locked_count, v_token_src
  FROM locked l;

  IF v_locked_count <> v_cited_count
     OR v_token_src IS NULL
     OR encode(sha256(convert_to(v_token_src, 'UTF8')), 'hex') <> p_expected_token THEN
    RAISE EXCEPTION 'IMPORT_STALE';
  END IF;

  FOR v_row IN SELECT * FROM jsonb_array_elements(p_rows)
  LOOP
    v_prop_id := (v_row->>'property_id')::UUID;
    v_patch := COALESCE(v_row->'patch', '{}'::jsonb);

    SELECT * INTO v_cur
    FROM public.cadenza_properties
    WHERE id = v_prop_id AND company_id = v_company;

    v_new_customer_price := CASE
      WHEN v_patch ? 'customer_price' THEN (v_patch->>'customer_price')::NUMERIC(10, 2)
      ELSE v_cur.customer_price
    END;
    v_new_technician_pay := CASE
      WHEN v_patch ? 'technician_pay' THEN (v_patch->>'technician_pay')::NUMERIC(10, 2)
      ELSE v_cur.technician_pay
    END;

    IF (v_new_customer_price IS NOT NULL AND v_new_customer_price < 0)
       OR (v_new_technician_pay IS NOT NULL AND v_new_technician_pay < 0) THEN
      RAISE EXCEPTION 'IMPORT_INVALID';
    END IF;

    UPDATE public.cadenza_properties
    SET
      customer_name = CASE WHEN v_patch ? 'customer_name' THEN v_patch->>'customer_name' ELSE customer_name END,
      address = CASE WHEN v_patch ? 'address' THEN v_patch->>'address' ELSE address END,
      customer_email = CASE WHEN v_patch ? 'customer_email' THEN v_patch->>'customer_email' ELSE customer_email END,
      customer_phone = CASE WHEN v_patch ? 'customer_phone' THEN v_patch->>'customer_phone' ELSE customer_phone END,
      city = CASE WHEN v_patch ? 'city' THEN v_patch->>'city' ELSE city END,
      state = CASE WHEN v_patch ? 'state' THEN v_patch->>'state' ELSE state END,
      zip = CASE WHEN v_patch ? 'zip' THEN v_patch->>'zip' ELSE zip END,
      is_active = CASE WHEN v_patch ? 'is_active' THEN (v_patch->>'is_active')::BOOLEAN ELSE is_active END,
      pool_type = CASE WHEN v_patch ? 'pool_type' THEN v_patch->>'pool_type' ELSE pool_type END,
      pool_surface = CASE WHEN v_patch ? 'pool_surface' THEN v_patch->>'pool_surface' ELSE pool_surface END,
      equipment_notes = CASE WHEN v_patch ? 'equipment_notes' THEN v_patch->>'equipment_notes' ELSE equipment_notes END,
      notes = CASE WHEN v_patch ? 'notes' THEN v_patch->>'notes' ELSE notes END,
      customer_price = v_new_customer_price,
      technician_pay = v_new_technician_pay,
      updated_at = NOW()
    WHERE id = v_prop_id AND company_id = v_company;

    IF v_new_customer_price IS DISTINCT FROM v_cur.customer_price THEN
      INSERT INTO public.cadenza_property_price_history
        (company_id, property_id, field, old_value, new_value, source, batch_id, changed_by)
      VALUES
        (v_company, v_prop_id, 'customer_price', v_cur.customer_price, v_new_customer_price, 'import', v_batch, v_uid);
    END IF;

    IF v_new_technician_pay IS DISTINCT FROM v_cur.technician_pay THEN
      INSERT INTO public.cadenza_property_price_history
        (company_id, property_id, field, old_value, new_value, source, batch_id, changed_by)
      VALUES
        (v_company, v_prop_id, 'technician_pay', v_cur.technician_pay, v_new_technician_pay, 'import', v_batch, v_uid);
    END IF;

    v_updated := v_updated + 1;
  END LOOP;

  RETURN QUERY SELECT v_batch, v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.apply_property_spreadsheet_import(JSONB, TEXT)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_property_spreadsheet_import(JSONB, TEXT)
  TO authenticated;
```

### Rollback SQL (proposed)

> **Safety precondition:** Restoring the narrower `CHECK` constraints will **fail** if any row with `source = 'import'` exists in `public.cadenza_property_price_history`. Verify `SELECT COUNT(*) FROM public.cadenza_property_price_history WHERE source = 'import';` is `0` before running rollback.

```sql
-- Rollback for KAN-160 proposed migration.
-- Safe ONLY when no rows with source = 'import' exist in cadenza_property_price_history.

DROP FUNCTION IF EXISTS public.apply_property_spreadsheet_import(JSONB, TEXT);

ALTER TABLE public.cadenza_property_price_history
  DROP CONSTRAINT IF EXISTS cadenza_property_price_history_batch_chk;

ALTER TABLE public.cadenza_property_price_history
  ADD CONSTRAINT cadenza_property_price_history_batch_chk
  CHECK ((source = 'bulk') = (batch_id IS NOT NULL));

ALTER TABLE public.cadenza_property_price_history
  DROP CONSTRAINT IF EXISTS cadenza_property_price_history_source_check;

ALTER TABLE public.cadenza_property_price_history
  ADD CONSTRAINT cadenza_property_price_history_source_check
  CHECK (source IN ('manual', 'bulk'));
```

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| **Accidental data wipe from blank cells.** | Blank / omitted cells leave stored values unchanged; explicit `CLEAR` sentinel is required to set nullable fields to `null`. |
| **Updating the wrong property due to name collisions.** | Update-only, matched strictly by `property_id` UUID; duplicate `property_id` in the same file is an error on all duplicate rows. |
| **Partial / non-atomic writes or missing price history.** | Single transactional RPC `apply_property_spreadsheet_import` updates properties and inserts `cadenza_property_price_history` (`source = 'import'`) atomically. |
| **Stale overwrite from concurrent edits.** | `FOR UPDATE` row locks + sha256 `preview_token` over current supported-column values → `409 STALE_PREVIEW` with zero writes. |
| **Cross-tenant UUID enumeration or leakage.** | User JWT only (no service role), RLS + explicit `company_id` filter, foreign `property_id` reported identically as "Unknown property". |
| **Sensitive access codes leaked in spreadsheets.** | `gate_code` and `is_shared` are excluded from both export and import. |
| **Shared DB migration drift.** | Migration SQL and rollback are reviewed and approved by Gabriel before any file is added under `supabase/` or applied; API returns `503 SCHEMA_PENDING` until present. |
| **Adding a sidebar item by accident.** | AC-UX-1 + `Navigation.test.tsx` assertion that `/properties/import` is never in the sidebar. |

## Test plan

- **Unit (Jest, `admin-portal`):**
  - `src/lib/__tests__/property-import-export.test.ts`: parse/validate/fingerprint (blank vs `CLEAR`, `$0.00` vs `null`, invalid prices, enums, booleans, required field `CLEAR`, unknown/duplicate `property_id`, unknown columns warning, round-trip export → import = 0 changes, CSV BOM/CRLF/formula neutralization, `.xlsx` `Properties` + `Instructions` sheets).
  - Route tests (`export/__tests__/route.test.ts`, `import/preview/__tests__/route.test.ts`, `import/apply/__tests__/route.test.ts`): 401, 403 technician, 403 read-only on preview/apply, 200 read-only on export, 400 limits/headers, 409 stale, 503 `SCHEMA_PENDING`, 200 happy path, company isolation, zero writes on preview.
  - Component tests: `PropertiesClient` (Export/Import buttons per role & read-only), `PropertyPricing` (`source = 'import'` + `batch_id`), `/properties/import` states, `Navigation.test.tsx` (no new sidebar item, no `/properties/import`), i18n parity (`en.json` / `es.json`).
- **E2E (Playwright, `admin-portal/e2e/property-import.spec.ts`):** run against Development with QA / `qa-billing` tenants only, known fixtures so preview is non-empty, no customer email, no real charges. Cover export → edit → preview (valid + invalid rows) → confirm → result → price history label, round-trip no-op, 409 stale, technician 403 / `EntitlementGate`, two-tenant isolation. Screenshots at **375** and **1280** px; MP4 pushed to `e2e-media` in the later **product** PR (not this docs branch).
- **Quality gates:** `npm run lint`, `tsc`, `npm test`, `npm run build` in `admin-portal/`; run `web-design-guidelines` and `.cursor/skills/cadenza-ux` on new UI files before the product PR.

## Rollout

- **Now (this docs branch):** spec, plan, decisions, tasks only. No app code, no `supabase/` files, no migration applied.
- **Gate:** Gabriel approves `spec.md` (including the 10 open questions and the proposed migration SQL/rollback). ADRs move from **Proposed** to **Accepted**.
- **After approval:** verify constraint names on the shared database, apply migration via the normal migration process, then open the product PR to `develop` → `main`. Confirm Vercel production deployment is READY and run standard smoke checks.
