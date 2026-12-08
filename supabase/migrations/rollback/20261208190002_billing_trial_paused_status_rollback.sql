-- Rollback for KAN-272 (20261208190002_billing_trial_paused_status.sql)
-- Live constraint backup (queried 8 Dec 2026, America/Chicago)
-- Project: cadenzaops (ref ejhrfnauifgvopshnnuv). Production and Development share this database.
--   cadenza_billing_subscriptions_status_check:
--     CHECK ((status = ANY (ARRAY['active'::text, 'past_due'::text, 'canceled'::text, 'incomplete'::text, 'trialing'::text, 'unpaid'::text])))
-- Before 20261208190002: plan_necessary_month and plan_pro_month had no features.trial_days key.
--
-- Rows in `paused` must be resolved first (resume in Stripe, or mark canceled) or the
-- constraint re-add fails. Check: SELECT count(*) FROM cadenza_billing_subscriptions WHERE status = 'paused';

ALTER TABLE public.cadenza_billing_subscriptions
  DROP CONSTRAINT IF EXISTS cadenza_billing_subscriptions_status_check;

ALTER TABLE public.cadenza_billing_subscriptions
  ADD CONSTRAINT cadenza_billing_subscriptions_status_check
  CHECK (status IN ('active', 'past_due', 'canceled', 'incomplete', 'trialing', 'unpaid'));

UPDATE public.cadenza_billing_plans
SET features = features - 'trial_days',
    updated_at = now()
WHERE id IN ('plan_necessary_month', 'plan_pro_month');
