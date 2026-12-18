/**
 * Append-only MCP audit log. Silent no-op when cadenza_mcp_tool_calls is missing (pre-migration).
 */
import type { SupabaseClient } from '@supabase/supabase-js';

export type McpAuditStatus = 'ok' | 'error' | 'denied' | 'rate_limited';

export type McpAuditInput = {
  companyId: string;
  userId: string;
  oauthClientId?: string | null;
  toolName: string;
  argsSummary?: Record<string, unknown>;
  resultSummary?: Record<string, unknown>;
  status: McpAuditStatus;
};

function isMissingTable(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  if (error.code === '42P01' || error.code === 'PGRST205') return true;
  const msg = (error.message ?? '').toLowerCase();
  return msg.includes('cadenza_mcp_tool_calls') && (msg.includes('does not exist') || msg.includes('schema cache'));
}

/** Insert audit row; never throws — schema may not be applied yet (G.8). */
export async function logMcpToolCall(
  client: SupabaseClient,
  input: McpAuditInput,
): Promise<void> {
  try {
    const { error } = await client.from('cadenza_mcp_tool_calls').insert({
      company_id: input.companyId,
      user_id: input.userId,
      oauth_client_id: input.oauthClientId ?? null,
      tool_name: input.toolName,
      args_summary: input.argsSummary ?? {},
      result_summary: input.resultSummary ?? {},
      status: input.status,
    });
    if (error && !isMissingTable(error)) {
      console.error('mcp audit insert failed:', error.message);
    }
  } catch (err) {
    console.error('mcp audit insert failed:', err instanceof Error ? err.message : err);
  }
}
