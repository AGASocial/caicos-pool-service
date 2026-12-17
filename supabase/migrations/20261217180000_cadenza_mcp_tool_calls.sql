-- KAN-292: audit log for remote MCP tool calls (read-only connector)
-- DO NOT APPLY without Gabriel approval (shared project ejhrfnauifgvopshnnuv).
--
-- ROLLBACK: supabase/migrations/rollback/20261217180000_cadenza_mcp_tool_calls_rollback.sql

CREATE TABLE IF NOT EXISTS public.cadenza_mcp_tool_calls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.cadenza_companies(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.cadenza_profiles(id),
  oauth_client_id TEXT,
  tool_name TEXT NOT NULL,
  args_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  result_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL CHECK (status IN ('ok', 'error', 'denied', 'rate_limited')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.cadenza_mcp_tool_calls IS
  'KAN-292: append-only audit of remote MCP tool invocations (ChatGPT/Claude). No customer payloads beyond short summaries.';

CREATE INDEX IF NOT EXISTS idx_cadenza_mcp_tool_calls_company_created
  ON public.cadenza_mcp_tool_calls (company_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cadenza_mcp_tool_calls_user_created
  ON public.cadenza_mcp_tool_calls (user_id, created_at DESC);

ALTER TABLE public.cadenza_mcp_tool_calls ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Office can view mcp tool calls" ON public.cadenza_mcp_tool_calls;
CREATE POLICY "Office can view mcp tool calls"
  ON public.cadenza_mcp_tool_calls FOR SELECT
  TO authenticated
  USING (
    company_id = public.get_my_company_id()
    AND public.get_my_role() IN ('owner', 'admin', 'operations')
  );

DROP POLICY IF EXISTS "Users insert own mcp tool calls" ON public.cadenza_mcp_tool_calls;
CREATE POLICY "Users insert own mcp tool calls"
  ON public.cadenza_mcp_tool_calls FOR INSERT
  TO authenticated
  WITH CHECK (
    company_id = public.get_my_company_id()
    AND user_id = auth.uid()
  );

-- No UPDATE/DELETE for authenticated (append-only).
REVOKE ALL ON TABLE public.cadenza_mcp_tool_calls FROM PUBLIC;
REVOKE ALL ON TABLE public.cadenza_mcp_tool_calls FROM anon;
GRANT SELECT, INSERT ON TABLE public.cadenza_mcp_tool_calls TO authenticated;
GRANT ALL ON TABLE public.cadenza_mcp_tool_calls TO service_role;
