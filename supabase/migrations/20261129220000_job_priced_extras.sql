-- KAN-157: Job-level extra customer price and extra technician pay (priced extras on ad-hoc jobs).
-- Additive only. Idempotent. Do not run against the shared prod/develop database from CI;
-- apply via the normal migration process.
--
-- These amounts are the quoted extra / ad-hoc amounts on this one job. They are NOT the property's
-- regular-service rates (cadenza_properties.customer_price / technician_pay, KAN-156) and NOT
-- Stripe / plan prices. They are independent of has_paid_extras / send_paid_extra_report.
--
-- No backfill (existing rows stay NULL = "not set"), therefore no backup table is created.
-- RLS is not changed: cadenza_service_jobs keeps its existing company-scoped policies; office-only
-- read/write of these two columns is enforced in the API layer.
--
-- Rollback: migrations/rollback/20261129220000_job_priced_extras_rollback.sql

ALTER TABLE public.cadenza_service_jobs
  ADD COLUMN IF NOT EXISTS extra_customer_price NUMERIC(10, 2) CHECK (extra_customer_price >= 0);

ALTER TABLE public.cadenza_service_jobs
  ADD COLUMN IF NOT EXISTS extra_technician_pay NUMERIC(10, 2) CHECK (extra_technician_pay >= 0);

COMMENT ON COLUMN public.cadenza_service_jobs.extra_customer_price IS
  'KAN-157: quoted extra / ad-hoc customer price for this job (USD-style amount). Not the property''s regular-service rate and not a Stripe/plan price. NULL = not set. Office roles only in the app.';

COMMENT ON COLUMN public.cadenza_service_jobs.extra_technician_pay IS
  'KAN-157: quoted extra / ad-hoc technician pay for this job (USD-style amount). Not the property''s regular-service rate and not a Stripe/plan price. NULL = not set. Office roles only in the app.';
