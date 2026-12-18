import { logError } from '@/lib/observability/log-error';
/**
 * Server-side @mention handling for the ops agent (KAN-217).
 *
 * Every id is re-loaded with the CALLER's user-scoped client and filtered by `company_id`
 * (defense in depth on top of RLS). Client display names / roles are never trusted. Nothing here
 * writes, notifies, or imports a notification helper.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { UIMessage } from 'ai';
import {
  cleanMentionName,
  formatMentionToken,
  isMentionUserId,
  parseMentionTokens,
  rewriteMentionTokens,
} from '@/lib/ops-agent/mention-tokens';

/** Hard cap on distinct ids validated per request. */
export const MAX_MENTION_IDS = 50;
/** Search endpoint: row limit and query length cap. */
export const MENTION_SEARCH_LIMIT = 8;
export const MENTION_QUERY_MAX_CHARS = 80;

export type VerifiedMention = {
  userId: string;
  displayName: string;
  role: string;
  isActive: boolean;
};

export type LoggedMention = {
  user_id: string;
  display_name: string;
  role: string;
  is_active: boolean;
};

/** Ids from the optional `mentions` array of the chat body (malformed entries are ignored). */
export function bodyMentionIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const ids: string[] = [];
  for (const entry of raw.slice(0, MAX_MENTION_IDS)) {
    const userId = (entry as { userId?: unknown } | null)?.userId;
    if (isMentionUserId(userId)) ids.push(userId.toLowerCase());
  }
  return ids;
}

export function textOfParts(message: UIMessage): string {
  return message.parts.map((part) => (part.type === 'text' ? part.text : '')).join('');
}

function unique(ids: string[]): string[] {
  return Array.from(new Set(ids));
}

/**
 * Re-load candidate ids for the caller's company. Unknown, malformed, or cross-company ids are
 * absent from the result. A lookup failure fails closed (nothing verified).
 */
export async function loadVerifiedMentions(
  client: SupabaseClient,
  companyId: string,
  candidateIds: string[],
): Promise<Map<string, VerifiedMention>> {
  const verified = new Map<string, VerifiedMention>();
  const ids = unique(candidateIds.filter(isMentionUserId).map((id) => id.toLowerCase())).slice(0, MAX_MENTION_IDS);
  if (ids.length === 0) return verified;

  const { data, error } = await client
    .from('cadenza_profiles')
    .select('id, full_name, role, is_active')
    .eq('company_id', companyId)
    .in('id', ids);
  if (error) {
    logError('ops-agent mention validation failed:', error.message ?? 'lookup failed');
    return verified;
  }

  for (const row of (data ?? []) as Array<{
    id: string;
    full_name: string | null;
    role: string | null;
    is_active: boolean | null;
  }>) {
    const name = cleanMentionName(row.full_name ?? '');
    if (!name) continue;
    verified.set(String(row.id).toLowerCase(), {
      userId: String(row.id).toLowerCase(),
      displayName: name,
      role: String(row.role ?? ''),
      isActive: row.is_active !== false,
    });
  }
  return verified;
}

/**
 * Ordered, de-duplicated verified mentions for the latest user turn: tokens in the text first,
 * then ids that only came in the `mentions` array.
 */
export function resolveLatestMentions(
  latestText: string,
  arrayIds: string[],
  verified: Map<string, VerifiedMention>,
): VerifiedMention[] {
  const ordered = unique([...parseMentionTokens(latestText).map((t) => t.userId), ...arrayIds]);
  const out: VerifiedMention[] = [];
  for (const id of ordered) {
    const mention = verified.get(id);
    if (mention) out.push(mention);
  }
  return out;
}

/**
 * Rewrite tokens so only verified ids stay tokens (with the database name). Unverified tokens
 * become plain `@Name` text, so a forged id is never forwarded to the model.
 */
export function neutralizeUnverifiedTokens(text: string, verified: Map<string, VerifiedMention>): string {
  return rewriteMentionTokens(text, (token) => {
    const mention = verified.get(token.userId);
    return mention
      ? formatMentionToken(mention.displayName, mention.userId)
      : `@${cleanMentionName(token.displayName)}`;
  });
}

/** Same rewrite applied to every text part of a message (history sent to the model). */
export function neutralizeMessageTokens(message: UIMessage, verified: Map<string, VerifiedMention>): UIMessage {
  let changed = false;
  const parts = message.parts.map((part) => {
    if (part.type !== 'text') return part;
    const text = neutralizeUnverifiedTokens(part.text, verified);
    if (text === part.text) return part;
    changed = true;
    return { ...part, text };
  });
  return changed ? ({ ...message, parts } as UIMessage) : message;
}

/** Candidate ids found in the text of any message (history is client-supplied too). */
export function tokenIdsOfMessages(messages: UIMessage[]): string[] {
  return messages.flatMap((message) => parseMentionTokens(textOfParts(message)).map((t) => t.userId));
}

export function toLoggedMentions(mentions: VerifiedMention[]): LoggedMention[] {
  return mentions.map((m) => ({
    user_id: m.userId,
    display_name: m.displayName,
    role: m.role,
    is_active: m.isActive,
  }));
}

/** Per-turn block appended to the model instructions. Empty when there is nothing verified. */
export function buildMentionsContext(mentions: VerifiedMention[]): string {
  if (mentions.length === 0) return '';
  const list = mentions
    .map((m) => `${m.displayName}, role=${m.role}, user_id=${m.userId}, is_active=${m.isActive}`)
    .join('; ');
  return `Verified mentions in the user's latest message (same company only): ${list}. Prefer these ids when the user talks about these people. You still cannot make changes in Phase A.`;
}

/** Escape LIKE wildcards so the typed query is a literal substring. */
export function toIlikePattern(query: string): string {
  const literal = query.replace(/\*/g, '').replace(/[\\%_]/g, '\\$&');
  return `%${literal}%`;
}
