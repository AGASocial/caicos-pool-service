-- KAN-202: Ops-agent conversation / tool-call log and per-company monthly cap
-- Additive only. Idempotent.
--
-- ROLLBACK: supabase/migrations/rollback/20261129220000_ops_agent_logs_rollback.sql

-- ---------------------------------------------------------------------------
-- Company monthly ops-agent cap (USD)
-- ---------------------------------------------------------------------------
ALTER TABLE public.cadenza_companies
  ADD COLUMN IF NOT EXISTS ops_agent_monthly_cap_usd NUMERIC NOT NULL DEFAULT 5;

COMMENT ON COLUMN public.cadenza_companies.ops_agent_monthly_cap_usd IS
  'KAN-202: monthly USD budget for the admin operations agent per company (default 5).';

-- ---------------------------------------------------------------------------
-- Conversations
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cadenza_ops_agent_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.cadenza_companies(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.cadenza_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.cadenza_ops_agent_conversations IS
  'KAN-202: office-staff operations-agent conversations. Append-mostly; office roles of the same company may read and insert via RLS (no service role required).';

CREATE INDEX IF NOT EXISTS idx_cadenza_ops_agent_conversations_company_created
  ON public.cadenza_ops_agent_conversations (company_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cadenza_ops_agent_conversations_user
  ON public.cadenza_ops_agent_conversations (company_id, user_id, created_at DESC);

DROP TRIGGER IF EXISTS set_updated_at ON public.cadenza_ops_agent_conversations;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.cadenza_ops_agent_conversations
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at();

ALTER TABLE public.cadenza_ops_agent_conversations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Office staff can view ops agent conversations"
  ON public.cadenza_ops_agent_conversations;
CREATE POLICY "Office staff can view ops agent conversations"
  ON public.cadenza_ops_agent_conversations FOR SELECT
  TO authenticated
  USING (
    company_id = public.get_my_company_id()
    AND public.get_my_role() IN ('owner', 'admin', 'operations')
  );

DROP POLICY IF EXISTS "Office staff can insert ops agent conversations"
  ON public.cadenza_ops_agent_conversations;
CREATE POLICY "Office staff can insert ops agent conversations"
  ON public.cadenza_ops_agent_conversations FOR INSERT
  TO authenticated
  WITH CHECK (
    company_id = public.get_my_company_id()
    AND user_id = auth.uid()
    AND public.get_my_role() IN ('owner', 'admin', 'operations')
  );

DROP POLICY IF EXISTS "Office staff can update own ops agent conversations"
  ON public.cadenza_ops_agent_conversations;
CREATE POLICY "Office staff can update own ops agent conversations"
  ON public.cadenza_ops_agent_conversations FOR UPDATE
  TO authenticated
  USING (
    company_id = public.get_my_company_id()
    AND user_id = auth.uid()
    AND public.get_my_role() IN ('owner', 'admin', 'operations')
  )
  WITH CHECK (
    company_id = public.get_my_company_id()
    AND user_id = auth.uid()
    AND public.get_my_role() IN ('owner', 'admin', 'operations')
  );

REVOKE ALL ON TABLE public.cadenza_ops_agent_conversations FROM PUBLIC;
REVOKE ALL ON TABLE public.cadenza_ops_agent_conversations FROM anon;
REVOKE ALL ON TABLE public.cadenza_ops_agent_conversations FROM authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.cadenza_ops_agent_conversations TO authenticated;
GRANT ALL ON TABLE public.cadenza_ops_agent_conversations TO service_role;

-- ---------------------------------------------------------------------------
-- Messages
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cadenza_ops_agent_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.cadenza_ops_agent_conversations(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.cadenza_companies(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.cadenza_profiles(id),
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT,
  model_id TEXT,
  input_tokens INTEGER CHECK (input_tokens IS NULL OR input_tokens >= 0),
  output_tokens INTEGER CHECK (output_tokens IS NULL OR output_tokens >= 0),
  cost_usd NUMERIC CHECK (cost_usd IS NULL OR cost_usd >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.cadenza_ops_agent_messages IS
  'KAN-202: ops-agent messages and per-turn token/cost estimates. Append-only for office roles of the same company.';

CREATE INDEX IF NOT EXISTS idx_cadenza_ops_agent_messages_conversation
  ON public.cadenza_ops_agent_messages (conversation_id, created_at);

CREATE INDEX IF NOT EXISTS idx_cadenza_ops_agent_messages_company_created
  ON public.cadenza_ops_agent_messages (company_id, created_at);

ALTER TABLE public.cadenza_ops_agent_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Office staff can view ops agent messages"
  ON public.cadenza_ops_agent_messages;
CREATE POLICY "Office staff can view ops agent messages"
  ON public.cadenza_ops_agent_messages FOR SELECT
  TO authenticated
  USING (
    company_id = public.get_my_company_id()
    AND public.get_my_role() IN ('owner', 'admin', 'operations')
  );

DROP POLICY IF EXISTS "Office staff can insert ops agent messages"
  ON public.cadenza_ops_agent_messages;
CREATE POLICY "Office staff can insert ops agent messages"
  ON public.cadenza_ops_agent_messages FOR INSERT
  TO authenticated
  WITH CHECK (
    company_id = public.get_my_company_id()
    AND user_id = auth.uid()
    AND public.get_my_role() IN ('owner', 'admin', 'operations')
    AND EXISTS (
      SELECT 1
      FROM public.cadenza_ops_agent_conversations c
      WHERE c.id = cadenza_ops_agent_messages.conversation_id
        AND c.company_id = cadenza_ops_agent_messages.company_id
    )
  );

REVOKE ALL ON TABLE public.cadenza_ops_agent_messages FROM PUBLIC;
REVOKE ALL ON TABLE public.cadenza_ops_agent_messages FROM anon;
REVOKE ALL ON TABLE public.cadenza_ops_agent_messages FROM authenticated;
GRANT SELECT, INSERT ON TABLE public.cadenza_ops_agent_messages TO authenticated;
GRANT ALL ON TABLE public.cadenza_ops_agent_messages TO service_role;

-- ---------------------------------------------------------------------------
-- Tool-call log
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cadenza_ops_agent_tool_calls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.cadenza_ops_agent_conversations(id) ON DELETE CASCADE,
  message_id UUID REFERENCES public.cadenza_ops_agent_messages(id) ON DELETE SET NULL,
  company_id UUID NOT NULL REFERENCES public.cadenza_companies(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.cadenza_profiles(id),
  tool_name TEXT NOT NULL,
  arguments JSONB,
  result_summary JSONB,
  status TEXT NOT NULL CHECK (status IN ('ok', 'error')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.cadenza_ops_agent_tool_calls IS
  'KAN-202: high-level log of ops-agent tool calls. Append-only for office roles of the same company.';

CREATE INDEX IF NOT EXISTS idx_cadenza_ops_agent_tool_calls_conversation
  ON public.cadenza_ops_agent_tool_calls (conversation_id, created_at);

CREATE INDEX IF NOT EXISTS idx_cadenza_ops_agent_tool_calls_company_created
  ON public.cadenza_ops_agent_tool_calls (company_id, created_at DESC);

ALTER TABLE public.cadenza_ops_agent_tool_calls ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Office staff can view ops agent tool calls"
  ON public.cadenza_ops_agent_tool_calls;
CREATE POLICY "Office staff can view ops agent tool calls"
  ON public.cadenza_ops_agent_tool_calls FOR SELECT
  TO authenticated
  USING (
    company_id = public.get_my_company_id()
    AND public.get_my_role() IN ('owner', 'admin', 'operations')
  );

DROP POLICY IF EXISTS "Office staff can insert ops agent tool calls"
  ON public.cadenza_ops_agent_tool_calls;
CREATE POLICY "Office staff can insert ops agent tool calls"
  ON public.cadenza_ops_agent_tool_calls FOR INSERT
  TO authenticated
  WITH CHECK (
    company_id = public.get_my_company_id()
    AND user_id = auth.uid()
    AND public.get_my_role() IN ('owner', 'admin', 'operations')
    AND EXISTS (
      SELECT 1
      FROM public.cadenza_ops_agent_conversations c
      WHERE c.id = cadenza_ops_agent_tool_calls.conversation_id
        AND c.company_id = cadenza_ops_agent_tool_calls.company_id
    )
  );

REVOKE ALL ON TABLE public.cadenza_ops_agent_tool_calls FROM PUBLIC;
REVOKE ALL ON TABLE public.cadenza_ops_agent_tool_calls FROM anon;
REVOKE ALL ON TABLE public.cadenza_ops_agent_tool_calls FROM authenticated;
GRANT SELECT, INSERT ON TABLE public.cadenza_ops_agent_tool_calls TO authenticated;
GRANT ALL ON TABLE public.cadenza_ops_agent_tool_calls TO service_role;
