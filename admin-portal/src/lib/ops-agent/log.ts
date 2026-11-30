/**
 * Append-only log for the ops agent (KAN-202): conversations, messages (token / cost
 * estimates) and tool calls. All writes go through the caller's user-scoped client; RLS lets
 * office roles of the same company insert and read these tables.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { isOpsAgentSchemaPending, OpsAgentSchemaPendingError } from '@/lib/ops-agent/cap';
import type { LoggedMention } from '@/lib/ops-agent/mentions';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

export type LogActor = { companyId: string; userId: string };

type DbError = { code?: string; message?: string } | null | undefined;

function fail(error: NonNullable<DbError>, label: string): never {
  if (isOpsAgentSchemaPending(error)) throw new OpsAgentSchemaPendingError();
  throw new Error(`${label}: ${error.message ?? 'insert failed'}`);
}

/**
 * Reuse the caller's own conversation when `requestedId` matches one; otherwise start a new one
 * (honouring the client-generated id when it is free).
 */
export async function ensureConversation(
  client: SupabaseClient,
  actor: LogActor,
  requestedId?: string | null,
): Promise<string> {
  if (isUuid(requestedId)) {
    const { data: existing, error } = await client
      .from('cadenza_ops_agent_conversations')
      .select('id, user_id, company_id')
      .eq('id', requestedId)
      .maybeSingle();
    if (error) fail(error, 'ops-agent conversation lookup');
    const row = existing as { id: string; user_id: string; company_id: string } | null;
    if (row && row.user_id === actor.userId && row.company_id === actor.companyId) return row.id;
    if (!row) {
      const { data, error: insertErr } = await client
        .from('cadenza_ops_agent_conversations')
        .insert({ id: requestedId, company_id: actor.companyId, user_id: actor.userId })
        .select('id')
        .single();
      if (!insertErr && data) return (data as { id: string }).id;
      if (insertErr && isOpsAgentSchemaPending(insertErr)) throw new OpsAgentSchemaPendingError();
      // Id collided with a row we cannot see: fall through and start a fresh conversation.
    }
  }

  const { data, error } = await client
    .from('cadenza_ops_agent_conversations')
    .insert({ company_id: actor.companyId, user_id: actor.userId })
    .select('id')
    .single();
  if (error || !data) fail(error ?? { message: 'no row returned' }, 'ops-agent conversation insert');
  return (data as { id: string }).id;
}

export type MessageLogInput = {
  conversationId: string;
  role: 'user' | 'assistant' | 'system';
  content: string | null;
  modelId?: string | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  costUsd?: number | null;
  /** KAN-217: server-validated mentions of a user message (never client-supplied). */
  mentions?: LoggedMention[] | null;
};

/** Insert one message; returns its id. */
export async function logMessage(
  client: SupabaseClient,
  actor: LogActor,
  input: MessageLogInput,
): Promise<string> {
  const { data, error } = await client
    .from('cadenza_ops_agent_messages')
    .insert({
      conversation_id: input.conversationId,
      company_id: actor.companyId,
      user_id: actor.userId,
      role: input.role,
      content: input.content,
      model_id: input.modelId ?? null,
      input_tokens: input.inputTokens ?? null,
      output_tokens: input.outputTokens ?? null,
      cost_usd: input.costUsd ?? null,
      // Only sent when there is something to store, so rows without mentions stay NULL.
      ...(input.mentions && input.mentions.length > 0 ? { mentions: input.mentions } : {}),
    })
    .select('id')
    .single();
  if (error || !data) fail(error ?? { message: 'no row returned' }, 'ops-agent message insert');
  return (data as { id: string }).id;
}

export type ToolCallLogInput = {
  conversationId: string;
  messageId?: string | null;
  toolName: string;
  args: unknown;
  resultSummary: unknown;
  status: 'ok' | 'error';
};

/** Insert one tool call (high-level result only: counts and flags, never full rows). */
export async function logToolCall(
  client: SupabaseClient,
  actor: LogActor,
  input: ToolCallLogInput,
): Promise<void> {
  const { error } = await client.from('cadenza_ops_agent_tool_calls').insert({
    conversation_id: input.conversationId,
    message_id: input.messageId ?? null,
    company_id: actor.companyId,
    user_id: actor.userId,
    tool_name: input.toolName,
    arguments: input.args ?? null,
    result_summary: input.resultSummary ?? null,
    status: input.status,
  });
  if (error) fail(error, 'ops-agent tool-call insert');
}
