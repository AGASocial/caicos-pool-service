-- KAN-293: system status banner (maintenance / incident)
-- UNAPPLIED — awaiting Gabriel approval on shared DB ejhrfnauifgvopshnnuv
-- Do NOT run from agents or CI against the shared project.

CREATE TABLE IF NOT EXISTS public.cadenza_system_status (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  active BOOLEAN NOT NULL DEFAULT false,
  severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'critical')),
  message_en TEXT NOT NULL,
  message_es TEXT NOT NULL,
  link_url TEXT,
  starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at TIMESTAMPTZ,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT cadenza_system_status_messages_nonempty
    CHECK (length(trim(message_en)) > 0 AND length(trim(message_es)) > 0)
);

CREATE INDEX IF NOT EXISTS cadenza_system_status_active_vigency_idx
  ON public.cadenza_system_status (active, starts_at DESC)
  WHERE active = true;

COMMENT ON TABLE public.cadenza_system_status IS
  'KAN-293: global maintenance/incident banner; public read of active rows; writes via service role only';

ALTER TABLE public.cadenza_system_status ENABLE ROW LEVEL SECURITY;

-- Public read of currently effective banners (anon + authenticated)
CREATE POLICY cadenza_system_status_select_active
  ON public.cadenza_system_status
  FOR SELECT
  TO anon, authenticated
  USING (
    active = true
    AND starts_at <= now()
    AND (ends_at IS NULL OR ends_at > now())
  );

-- No INSERT/UPDATE/DELETE for anon/authenticated (service role bypasses RLS).
-- Activation: admin-portal/scripts/system-status.ts with local SUPABASE_SERVICE_ROLE_KEY.
