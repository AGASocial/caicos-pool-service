import { NextRequest, NextResponse } from 'next/server';
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from 'ai';
import { estimateCostUsd } from '@/lib/ai/gateway';
import { resolveOpsAgentAccess } from '@/lib/ops-agent/access';
import { getOpsAgentCapStatus, OpsAgentSchemaPendingError } from '@/lib/ops-agent/cap';
import { CAP_REACHED_MESSAGE, getOpsAgentModelId, isFakeProviderEnabled } from '@/lib/ops-agent/config';
import { createFakeTurnStream, FAKE_MODEL_ID } from '@/lib/ops-agent/fake-turn';
import { ensureConversation, logMessage } from '@/lib/ops-agent/log';
import {
  bodyMentionIds,
  loadVerifiedMentions,
  neutralizeMessageTokens,
  neutralizeUnverifiedTokens,
  resolveLatestMentions,
  tokenIdsOfMessages,
  toLoggedMentions,
} from '@/lib/ops-agent/mentions';
import { parseMentionTokens } from '@/lib/ops-agent/mention-tokens';
import { buildOpsAgentInstructions } from '@/lib/ops-agent/prompt';
import { createOpsAgentTools } from '@/lib/ops-agent/tools';
import { formatLocalYmd } from '@/lib/date-week';
import { logError } from '@/lib/observability/log-error';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MAX_HISTORY_MESSAGES = 20;
const MAX_STEPS = 6;
const MAX_QUESTION_CHARS = 2000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

type ChatBody = {
  conversationId?: string;
  id?: string;
  messages?: UIMessage[];
  /** The user's local calendar date (YYYY-MM-DD), used as "today". */
  localDate?: string;
  /**
   * KAN-217: mentions the user picked from the list. Untrusted: every id is re-loaded for the
   * caller's company, and names / roles from the client are ignored.
   */
  mentions?: Array<{ userId: string; displayName?: string; role?: string }>;
};

function textOf(message: UIMessage | undefined): string {
  if (!message) return '';
  return message.parts
    .map((part) => (part.type === 'text' ? part.text : ''))
    .join('')
    .trim();
}

function lastUserText(messages: UIMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].role === 'user') return textOf(messages[i]).slice(0, MAX_QUESTION_CHARS);
  }
  return '';
}

/**
 * POST /api/ops-agent/chat — read-only operations copilot (KAN-202).
 *
 * Short-circuits BEFORE any tool or model call: 401 unauthenticated, 403 forbidden role,
 * 403 OPS_AGENT_DISABLED when the flag is off, 503 SCHEMA_PENDING, and the monthly cap
 * (429 OPS_AGENT_CAP_REACHED, attempt logged with zero tokens). All data access uses the
 * caller's JWT + RLS; there is no service role and no write tool.
 */
export async function POST(request: NextRequest) {
  const access = await resolveOpsAgentAccess();
  if (!access.ok) {
    const { status, code, error } = access.denial;
    return NextResponse.json({ error, code }, { status });
  }
  const { client, userId, companyId, role } = access;
  const actor = { companyId, userId };

  let body: ChatBody;
  try {
    body = (await request.json()) as ChatBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body', code: 'BAD_REQUEST' }, { status: 400 });
  }
  const messages = Array.isArray(body.messages) ? body.messages : [];
  const rawQuestion = lastUserText(messages);
  if (!rawQuestion) {
    return NextResponse.json({ error: 'A user message is required', code: 'BAD_REQUEST' }, { status: 400 });
  }

  // KAN-217: validate mentions (tokens in the text and the structured array) against the
  // caller's company. Invalid ids are dropped, never forwarded; a bare `@Name` is never resolved.
  const history = messages.slice(-MAX_HISTORY_MESSAGES);
  const arrayIds = bodyMentionIds(body.mentions);
  const candidateIds = [
    ...parseMentionTokens(rawQuestion).map((token) => token.userId),
    ...arrayIds,
    ...tokenIdsOfMessages(history),
  ];
  const verified = await loadVerifiedMentions(client, companyId, candidateIds);
  const mentions = resolveLatestMentions(rawQuestion, arrayIds, verified);
  const loggedMentions = toLoggedMentions(mentions);
  const question = neutralizeUnverifiedTokens(rawQuestion, verified);

  try {
    const cap = await getOpsAgentCapStatus(client, companyId);
    if (cap.overCap) {
      // Log the attempt with zero model tokens; the model and tools are never reached.
      const conversationId = await ensureConversation(client, actor, body.conversationId);
      await logMessage(client, actor, {
        conversationId,
        role: 'user',
        content: question,
        inputTokens: 0,
        outputTokens: 0,
        costUsd: 0,
        mentions: loggedMentions,
      });
      await logMessage(client, actor, {
        conversationId,
        role: 'system',
        content: 'OPS_AGENT_CAP_REACHED',
        inputTokens: 0,
        outputTokens: 0,
        costUsd: 0,
      });
      return NextResponse.json(
        {
          error: CAP_REACHED_MESSAGE,
          code: 'OPS_AGENT_CAP_REACHED',
          capUsd: cap.capUsd,
          monthToDateUsd: cap.monthToDateUsd,
        },
        { status: 429 },
      );
    }

    const conversationId = await ensureConversation(client, actor, body.conversationId);
    const userMessageId = await logMessage(client, actor, {
      conversationId,
      role: 'user',
      content: question,
      mentions: loggedMentions,
    });

    const today =
      typeof body.localDate === 'string' && DATE_RE.test(body.localDate)
        ? body.localDate
        : formatLocalYmd(new Date());

    const tools = createOpsAgentTools({
      client,
      companyId,
      userId,
      role,
      today,
      conversationId,
      getMessageId: () => userMessageId,
    });

    const logAssistant = async (modelId: string, text: string, inputTokens: number, outputTokens: number) => {
      try {
        await logMessage(client, actor, {
          conversationId,
          role: 'assistant',
          content: text || null,
          modelId,
          inputTokens,
          outputTokens,
          costUsd: estimateCostUsd(modelId, { inputTokens, outputTokens }),
        });
      } catch (error) {
        logError('ops-agent assistant log failed:', error instanceof Error ? error.message : error);
      }
    };

    const headers = { 'x-ops-agent-conversation-id': conversationId };

    if (isFakeProviderEnabled()) {
      const stream = createFakeTurnStream({
        question,
        tools,
        onEnd: ({ text, inputTokens, outputTokens }) =>
          logAssistant(FAKE_MODEL_ID, text, inputTokens, outputTokens),
      });
      return createUIMessageStreamResponse({ stream, headers });
    }

    const modelId = getOpsAgentModelId();
    const result = streamText({
      // A plain `provider/model` string resolves through the Vercel AI Gateway (OIDC auth).
      model: modelId,
      instructions: buildOpsAgentInstructions(today, mentions),
      messages: await convertToModelMessages(history.map((message) => neutralizeMessageTokens(message, verified))),
      tools,
      stopWhen: isStepCount(MAX_STEPS),
      onEnd: async ({ text, totalUsage }) => {
        await logAssistant(modelId, text, totalUsage?.inputTokens ?? 0, totalUsage?.outputTokens ?? 0);
      },
    });

    return createUIMessageStreamResponse({
      stream: toUIMessageStream({
        stream: result.stream,
        onError: () => 'The assistant could not answer that question.',
      }),
      headers,
    });
  } catch (error) {
    if (error instanceof OpsAgentSchemaPendingError) {
      return NextResponse.json({ error: error.message, code: 'SCHEMA_PENDING' }, { status: 503 });
    }
    logError('POST /api/ops-agent/chat failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'The assistant could not answer that question.' }, { status: 500 });
  }
}
