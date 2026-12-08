-- KAN-272: 30-day free trial on paid plans (no card up front, pause at trial end).
-- APPLIED 8 Dec 2026 1:00 PM America/Chicago via Supabase MCP (version 20261208190002), approved by Gabriel. Record-only; do not re-apply manually.
-- 1) Allow Stripe's `paused` status on subscriptions (trial ended without a payment method).
-- 2) Trial length lives in plan data: features.trial_days = 30 on Standard and Pro.
-- Free plan unchanged. Idempotent. Rollback: rollback/20261208190002_billing_trial_paused_status_rollback.sql

ALTER TABLE public.cadenza_billing_subscriptions
  DROP CONSTRAINT IF EXISTS cadenza_billing_subscriptions_status_check;

ALTER TABLE public.cadenza_billing_subscriptions
  ADD CONSTRAINT cadenza_billing_subscriptions_status_check
  CHECK (status IN ('active', 'past_due', 'canceled', 'incomplete', 'trialing', 'unpaid', 'paused'));

UPDATE public.cadenza_billing_plans
SET features = jsonb_set(coalesce(features, '{}'::jsonb), '{trial_days}', '30'::jsonb),
    updated_at = now()
WHERE id IN ('plan_necessary_month', 'plan_pro_month')
  AND (features->>'trial_days') IS DISTINCT FROM '30';
