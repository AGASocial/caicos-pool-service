-- KAN-293 rollback — cadenza_system_status
-- Run only after Gabriel approval if the forward migration was applied.

DROP POLICY IF EXISTS cadenza_system_status_select_active ON public.cadenza_system_status;
DROP TABLE IF EXISTS public.cadenza_system_status;
