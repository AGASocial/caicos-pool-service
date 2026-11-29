-- Rollback for 20261129160000_property_pricing_model.sql (KAN-156)
-- Removes only the objects added by KAN-156. There was no backfill, so no backup table exists.
-- WARNING: dropping the columns and the history table discards every property's customer_price /
-- technician_pay and the whole price history. Export them first if they must be kept.

DROP FUNCTION IF EXISTS public.apply_property_price_bulk(TEXT, NUMERIC, TEXT, NUMERIC, BOOLEAN, TEXT);

DROP POLICY IF EXISTS "Office can insert property price history" ON public.cadenza_property_price_history;
DROP POLICY IF EXISTS "Office can view property price history" ON public.cadenza_property_price_history;

DROP INDEX IF EXISTS public.idx_cadenza_property_price_history_batch;
DROP INDEX IF EXISTS public.idx_cadenza_property_price_history_property;

DROP TABLE IF EXISTS public.cadenza_property_price_history;

ALTER TABLE public.cadenza_properties DROP COLUMN IF EXISTS technician_pay;
ALTER TABLE public.cadenza_properties DROP COLUMN IF EXISTS customer_price;
