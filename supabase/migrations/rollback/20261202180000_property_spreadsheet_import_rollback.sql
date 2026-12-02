-- Live constraint backup (queried 2 Dec 2026, 11:55 AM America/Chicago)
-- Project: cadenzaops (ref ejhrfnauifgvopshnnuv). Production and Development share this database.
-- Table: public.cadenza_property_price_history
--
-- CHECK constraints (pg_get_constraintdef):
--   cadenza_property_price_history_source_check:
--     CHECK (source = ANY (ARRAY['manual'::text, 'bulk'::text]))
--   cadenza_property_price_history_batch_chk:
--     CHECK ((source = 'bulk'::text) = (batch_id IS NOT NULL))
--   cadenza_property_price_history_changed_chk:
--     CHECK (old_value IS DISTINCT FROM new_value)
--   cadenza_property_price_history_field_check:
--     CHECK (field = ANY (ARRAY['customer_price'::text, 'technician_pay'::text]))
--   cadenza_property_price_history_new_value_check:
--     CHECK (new_value IS NULL OR new_value >= 0::numeric)
--   cadenza_property_price_history_old_value_check:
--     CHECK (old_value IS NULL OR old_value >= 0::numeric)
--
-- Other constraints (unchanged by this migration):
--   cadenza_property_price_history_pkey PRIMARY KEY (id)
--   cadenza_property_price_history_changed_by_fkey FOREIGN KEY (changed_by) REFERENCES cadenza_profiles(id) ON DELETE SET NULL
--   cadenza_property_price_history_company_id_fkey FOREIGN KEY (company_id) REFERENCES cadenza_companies(id) ON DELETE CASCADE
--   cadenza_property_price_history_property_id_fkey FOREIGN KEY (property_id) REFERENCES cadenza_properties(id) ON DELETE CASCADE
--
-- Pre-apply counts: history_rows=0, source='import' rows=0,
-- apply_property_spreadsheet_import did not exist.
-- Constraint names and definitions MATCHED the approved plan; forward and rollback SQL
-- use these live names unchanged.

-- Rollback for 20261202180000_property_spreadsheet_import.sql
-- Safe ONLY when no rows with source = 'import' exist in cadenza_property_price_history.
-- Verify: SELECT COUNT(*) FROM public.cadenza_property_price_history WHERE source = 'import';
-- Restores the exact CHECK definitions captured in the live backup below.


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
