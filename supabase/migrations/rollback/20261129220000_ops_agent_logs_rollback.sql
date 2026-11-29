-- Rollback for 20261129220000_ops_agent_logs.sql (KAN-202)
-- Drops ops-agent log tables and the company cap column. Safe when the feature must be removed.

DROP POLICY IF EXISTS "Office staff can insert ops agent tool calls" ON public.cadenza_ops_agent_tool_calls;
DROP POLICY IF EXISTS "Office staff can view ops agent tool calls" ON public.cadenza_ops_agent_tool_calls;
DROP TABLE IF EXISTS public.cadenza_ops_agent_tool_calls;

DROP POLICY IF EXISTS "Office staff can insert ops agent messages" ON public.cadenza_ops_agent_messages;
DROP POLICY IF EXISTS "Office staff can view ops agent messages" ON public.cadenza_ops_agent_messages;
DROP TABLE IF EXISTS public.cadenza_ops_agent_messages;

DROP TRIGGER IF EXISTS set_updated_at ON public.cadenza_ops_agent_conversations;
DROP POLICY IF EXISTS "Office staff can update own ops agent conversations" ON public.cadenza_ops_agent_conversations;
DROP POLICY IF EXISTS "Office staff can insert ops agent conversations" ON public.cadenza_ops_agent_conversations;
DROP POLICY IF EXISTS "Office staff can view ops agent conversations" ON public.cadenza_ops_agent_conversations;
DROP TABLE IF EXISTS public.cadenza_ops_agent_conversations;

ALTER TABLE public.cadenza_companies
  DROP COLUMN IF EXISTS ops_agent_monthly_cap_usd;
