/**
 * Shared MCP tool execution: rate limit → resolve context → run → audit → sanitize.
 */
import type { AuthInfo } from '@modelcontextprotocol/server';
import { checkRateLimit } from '@/lib/rate-limit';
import { logMcpToolCall, type McpAuditStatus } from '@/lib/mcp/audit';
import { resolveMcpToolContext, type McpToolContext } from '@/lib/mcp/context';
import {
  MCP_RATE_LIMIT_PER_MINUTE,
  MCP_RATE_WINDOW_MS,
} from '@/lib/mcp/config';
import { stripSecrets } from '@/lib/mcp/sanitize';

export type ToolTextResult = {
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
};

function textResult(payload: unknown, isError = false): ToolTextResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(stripSecrets(payload)) }],
    ...(isError ? { isError: true } : {}),
  };
}

export async function runMcpTool(
  authInfo: AuthInfo | undefined,
  toolName: string,
  args: Record<string, unknown>,
  load: (
    ctx: McpToolContext,
    args: Record<string, unknown>,
  ) => Promise<{ result: Record<string, unknown>; summary: Record<string, unknown> }>,
): Promise<ToolTextResult> {
  const userKey =
    (authInfo?.extra as { userId?: string } | undefined)?.userId ??
    authInfo?.clientId ??
    'anonymous';

  const rate = checkRateLimit(
    `mcp:${userKey}`,
    Number.isFinite(MCP_RATE_LIMIT_PER_MINUTE) ? MCP_RATE_LIMIT_PER_MINUTE : 60,
    MCP_RATE_WINDOW_MS,
  );
  if (!rate.allowed) {
    const ctxEarly = await resolveMcpToolContext(authInfo);
    if (!('error' in ctxEarly)) {
      await logMcpToolCall(ctxEarly.client, {
        companyId: ctxEarly.companyId,
        userId: ctxEarly.userId,
        oauthClientId: ctxEarly.oauthClientId,
        toolName,
        argsSummary: { keys: Object.keys(args) },
        resultSummary: { retryAfterSec: rate.retryAfterSec },
        status: 'rate_limited',
      });
    }
    return textResult(
      {
        error: 'rate_limited',
        message: 'Too many MCP tool calls. Try again shortly.',
        retry_after_sec: rate.retryAfterSec,
      },
      true,
    );
  }

  const resolved = await resolveMcpToolContext(authInfo);
  if ('error' in resolved) {
    return textResult({ error: resolved.code, message: resolved.error }, true);
  }

  let status: McpAuditStatus = 'ok';
  let summary: Record<string, unknown> = {};
  let result: Record<string, unknown>;

  try {
    const loaded = await load(resolved, args);
    result = loaded.result;
    summary = loaded.summary;
    if (result.error === 'denied' || result.status === 'denied') {
      status = 'denied';
    }
  } catch (err) {
    status = 'error';
    summary = { error: err instanceof Error ? err.message.slice(0, 200) : 'tool failed' };
    result = {
      error: 'tool_error',
      message: 'The data could not be loaded. Tell the user; do not guess.',
    };
  }

  await logMcpToolCall(resolved.client, {
    companyId: resolved.companyId,
    userId: resolved.userId,
    oauthClientId: resolved.oauthClientId,
    toolName,
    argsSummary: { keys: Object.keys(args) },
    resultSummary: summary,
    status,
  });

  return textResult(result, status === 'error' || status === 'denied');
}
