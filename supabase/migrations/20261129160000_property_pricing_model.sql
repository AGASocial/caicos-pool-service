-- KAN-156: Per-property customer price and technician pay, with an append-only change history
-- and a transactional bulk-apply RPC.
-- Additive only. Idempotent. Do not run against the shared prod/develop database from agent
-- tooling or CI; apply via the normal migration process.
--
-- These amounts are the regular-service customer price and technician pay for one property.
-- They are NOT Stripe / plan prices, and they are company-scoped only: no policy here lets one
-- company read another company's amounts or history, and the existing cadenza_properties policies
-- are not changed.
--
-- No backfill (existing rows stay NULL = "not set"), therefore no backup table is created.
--
-- Rollback: migrations/rollback/20261129160000_property_pricing_model_rollback.sql

-- 1. Amount columns (nullable; NULL means "not set") -----------------------------------------------

ALTER TABLE public.cadenza_properties
  ADD COLUMN IF NOT EXISTS customer_price NUMERIC(10, 2) CHECK (customer_price >= 0);

ALTER TABLE public.cadenza_properties
  ADD COLUMN IF NOT EXISTS technician_pay NUMERIC(10, 2) CHECK (technician_pay >= 0);

COMMENT ON COLUMN public.cadenza_properties.customer_price IS
  'KAN-156: regular-service price charged to the customer for this property (USD-style amount). Not a Stripe/plan price. Company-scoped only. NULL = not set. Office roles only in the app.';

COMMENT ON COLUMN public.cadenza_properties.technician_pay IS
  'KAN-156: amount paid to the technician for regularly servicing this property (USD-style amount). Not a Stripe/plan price. Company-scoped only. NULL = not set. Office roles only in the app.';

-- 2. Append-only price history ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.cadenza_property_price_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.cadenza_companies(id) ON DELETE CASCADE,
  property_id UUID NOT NULL REFERENCES public.cadenza_properties(id) ON DELETE CASCADE,
  field TEXT NOT NULL CHECK (field IN ('customer_price', 'technician_pay')),
  old_value NUMERIC(10, 2) CHECK (old_value IS NULL OR old_value >= 0),
  new_value NUMERIC(10, 2) CHECK (new_value IS NULL OR new_value >= 0),
  source TEXT NOT NULL CHECK (source IN ('manual', 'bulk')),
  batch_id UUID,
  changed_by UUID REFERENCES public.cadenza_profiles(id) ON DELETE SET NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT cadenza_property_price_history_changed_chk CHECK (old_value IS DISTINCT FROM new_value),
  CONSTRAINT cadenza_property_price_history_batch_chk CHECK ((source = 'bulk') = (batch_id IS NOT NULL))
);

COMMENT ON TABLE public.cadenza_property_price_history IS
  'KAN-156: append-only log of customer_price / technician_pay changes per property. Company-scoped; office roles only. No UPDATE/DELETE policies.';

CREATE INDEX IF NOT EXISTS idx_cadenza_property_price_history_property
  ON public.cadenza_property_price_history (company_id, property_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cadenza_property_price_history_batch
  ON public.cadenza_property_price_history (company_id, batch_id)
  WHERE batch_id IS NOT NULL;

-- 3. RLS: company-scoped, office roles only, SELECT + INSERT (no UPDATE / DELETE) -------------------

ALTER TABLE public.cadenza_property_price_history ENABLE ROW LEVEL SECURITY;

-- Defence in depth on top of "no UPDATE/DELETE policy": the API roles cannot even attempt it.
REVOKE UPDATE, DELETE, TRUNCATE ON public.cadenza_property_price_history FROM anon, authenticated;

DROP POLICY IF EXISTS "Office can view property price history" ON public.cadenza_property_price_history;
CREATE POLICY "Office can view property price history"
  ON public.cadenza_property_price_history FOR SELECT
  USING (
    company_id = public.get_my_company_id()
    AND public.get_my_role() IN ('owner', 'admin', 'operations')
  );

DROP POLICY IF EXISTS "Office can insert property price history" ON public.cadenza_property_price_history;
CREATE POLICY "Office can insert property price history"
  ON public.cadenza_property_price_history FOR INSERT
  WITH CHECK (
    company_id = public.get_my_company_id()
    AND public.get_my_role() IN ('owner', 'admin', 'operations')
    AND (changed_by IS NULL OR changed_by = auth.uid())
  );

-- 4. Transactional bulk apply ---------------------------------------------------------------------
-- One call = one transaction: it locks the matching rows, verifies they are exactly the set the
-- office previewed (p_expected_token), refuses negative results, updates the amounts and writes one
-- history row per property with a shared batch_id. Any RAISE rolls everything back.
--
-- SECURITY DEFINER, so it re-derives the caller from auth.uid() and never trusts a caller-supplied
-- company id: only the caller's own company is read or written, and only for office roles.
--
-- Token = sha256 hex of "<id>:<current>" pairs (id ascending, C collation; current as numeric(10,2)
-- text or 'null') joined by ','. The admin portal computes the same string at preview time.
--
-- Errors (SQLSTATE P0001, stable message prefix):
--   PRICE_BULK_UNAUTHENTICATED, PRICE_BULK_FORBIDDEN, PRICE_BULK_INVALID, PRICE_BULK_STALE,
--   PRICE_BULK_NEGATIVE

CREATE OR REPLACE FUNCTION public.apply_property_price_bulk(
  p_field TEXT,
  p_match_value NUMERIC,
  p_mode TEXT,
  p_amount NUMERIC,
  p_include_inactive BOOLEAN,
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
  v_ids UUID[];
  v_curs NUMERIC[];
  v_token TEXT;
  v_batch UUID := gen_random_uuid();
  v_count INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'PRICE_BULK_UNAUTHENTICATED';
  END IF;

  SELECT cp.company_id, cp.role INTO v_company, v_role
  FROM public.cadenza_profiles cp
  WHERE cp.id = v_uid;

  IF v_company IS NULL OR v_role IS NULL OR v_role NOT IN ('owner', 'admin', 'operations') THEN
    RAISE EXCEPTION 'PRICE_BULK_FORBIDDEN';
  END IF;

  IF p_field IS NULL OR p_field NOT IN ('customer_price', 'technician_pay')
     OR p_mode IS NULL OR p_mode NOT IN ('add', 'set')
     OR p_amount IS NULL
     OR p_amount <> round(p_amount, 2)
     OR p_expected_token IS NULL THEN
    RAISE EXCEPTION 'PRICE_BULK_INVALID';
  END IF;
  IF p_mode = 'set' AND p_amount < 0 THEN
    RAISE EXCEPTION 'PRICE_BULK_NEGATIVE';
  END IF;
  -- Adding to an unset amount has no defined result; unset amounts are filled with mode "set".
  IF p_mode = 'add' AND p_match_value IS NULL THEN
    RAISE EXCEPTION 'PRICE_BULK_INVALID';
  END IF;

  -- Lock the matching rows of the caller's company, then fingerprint them.
  WITH locked AS (
    SELECT
      pr.id AS id,
      (CASE p_field WHEN 'customer_price' THEN pr.customer_price ELSE pr.technician_pay END) AS cur
    FROM public.cadenza_properties pr
    WHERE pr.company_id = v_company
      AND (p_include_inactive OR pr.is_active)
      AND (
        CASE
          WHEN p_match_value IS NULL THEN
            (CASE p_field WHEN 'customer_price' THEN pr.customer_price ELSE pr.technician_pay END) IS NULL
          ELSE
            (CASE p_field WHEN 'customer_price' THEN pr.customer_price ELSE pr.technician_pay END) = p_match_value
        END
      )
    FOR UPDATE OF pr
  )
  SELECT
    array_agg(l.id ORDER BY l.id::text COLLATE "C"),
    array_agg(l.cur ORDER BY l.id::text COLLATE "C"),
    string_agg(l.id::text || ':' || COALESCE(l.cur::numeric(10, 2)::text, 'null'), ','
               ORDER BY l.id::text COLLATE "C")
  INTO v_ids, v_curs, v_token
  FROM locked l;

  IF v_ids IS NULL OR encode(sha256(convert_to(v_token, 'UTF8')), 'hex') <> p_expected_token THEN
    RAISE EXCEPTION 'PRICE_BULK_STALE';
  END IF;

  IF p_mode = 'add' AND EXISTS (
    SELECT 1 FROM unnest(v_curs) AS u(cur) WHERE u.cur + p_amount < 0
  ) THEN
    RAISE EXCEPTION 'PRICE_BULK_NEGATIVE';
  END IF;

  -- Rows whose amount would not change (set to the value they already have) are skipped, so no
  -- no-op history rows are written. Update + history happen in the same statement.
  WITH changes AS (
    SELECT
      u.id AS property_id,
      u.cur AS old_value,
      (CASE p_mode WHEN 'set' THEN p_amount ELSE u.cur + p_amount END)::numeric(10, 2) AS new_value
    FROM unnest(v_ids, v_curs) AS u(id, cur)
    WHERE (CASE p_mode WHEN 'set' THEN p_amount ELSE u.cur + p_amount END) IS DISTINCT FROM u.cur
  ),
  upd AS (
    UPDATE public.cadenza_properties pr
    SET
      customer_price = CASE WHEN p_field = 'customer_price' THEN c.new_value ELSE pr.customer_price END,
      technician_pay = CASE WHEN p_field = 'technician_pay' THEN c.new_value ELSE pr.technician_pay END,
      updated_at = NOW()
    FROM changes c
    WHERE pr.id = c.property_id
      AND pr.company_id = v_company
    RETURNING pr.id AS property_id
  ),
  ins AS (
    INSERT INTO public.cadenza_property_price_history
      (company_id, property_id, field, old_value, new_value, source, batch_id, changed_by)
    SELECT v_company, c.property_id, p_field, c.old_value, c.new_value, 'bulk', v_batch, v_uid
    FROM changes c
    JOIN upd ON upd.property_id = c.property_id
    RETURNING 1
  )
  SELECT COUNT(*)::INTEGER INTO v_count FROM ins;

  RETURN QUERY SELECT v_batch, v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.apply_property_price_bulk(TEXT, NUMERIC, TEXT, NUMERIC, BOOLEAN, TEXT)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_property_price_bulk(TEXT, NUMERIC, TEXT, NUMERIC, BOOLEAN, TEXT)
  TO authenticated;
