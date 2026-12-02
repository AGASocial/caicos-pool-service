-- KAN-160: Allow source = 'import' in cadenza_property_price_history and add
-- transactional RPC apply_property_spreadsheet_import.
-- Additive / constraint-widening.
-- Live constraint names verified 2 Dec 2026, 11:55 AM America/Chicago on ejhrfnauifgvopshnnuv:
--   cadenza_property_price_history_source_check
--   cadenza_property_price_history_batch_chk
-- See supabase/migrations/rollback/20261202180000_property_spreadsheet_import_rollback.sql
-- for the full pre-apply constraint backup and the rollback script.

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
