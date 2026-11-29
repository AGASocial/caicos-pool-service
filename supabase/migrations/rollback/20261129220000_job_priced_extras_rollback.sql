-- Rollback for 20261129220000_job_priced_extras.sql (KAN-157)
-- Removes only the two columns added by KAN-157. There was no backfill, so no backup table exists.
-- WARNING: dropping the columns discards every job's extra_customer_price / extra_technician_pay.
-- Export them first if they must be kept.

ALTER TABLE public.cadenza_service_jobs DROP COLUMN IF EXISTS extra_technician_pay;
ALTER TABLE public.cadenza_service_jobs DROP COLUMN IF EXISTS extra_customer_price;
