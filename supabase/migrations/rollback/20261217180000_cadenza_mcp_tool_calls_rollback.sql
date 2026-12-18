-- KAN-292 rollback: drop MCP audit table
-- Only run after Gabriel approval if the forward migration was applied.

DROP POLICY IF EXISTS "Users insert own mcp tool calls" ON public.cadenza_mcp_tool_calls;
DROP POLICY IF EXISTS "Office can view mcp tool calls" ON public.cadenza_mcp_tool_calls;
DROP TABLE IF EXISTS public.cadenza_mcp_tool_calls;
