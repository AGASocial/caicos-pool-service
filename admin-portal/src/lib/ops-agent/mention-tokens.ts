/**
 * Mention token format shared by the composer, the transcript, `OpsAgentMarkdown` and the chat
 * route (KAN-217): `@[Display Name](user:<uuid>)`.
 *
 * Pure string helpers only (no React, no server imports) so client and server stay in sync.
 * A token is never an href: `OpsAgentMarkdown` replaces it with a chip before Markdown parsing.
 */

const UUID_SOURCE = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
const TOKEN_SOURCE = `@\\[([^\\[\\]\\n]{1,80})\\]\\(user:(${UUID_SOURCE})\\)`;

const UUID_RE = new RegExp(`^${UUID_SOURCE}$`);

export function isMentionUserId(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

export type MentionToken = {
  displayName: string;
  /** Lower-cased uuid. */
  userId: string;
  /** The exact `@[Name](user:<uuid>)` source text. */
  raw: string;
  start: number;
  end: number;
};

/** Every well-formed token in `text`, in order. */
export function parseMentionTokens(text: string): MentionToken[] {
  const re = new RegExp(TOKEN_SOURCE, 'g');
  const tokens: MentionToken[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    tokens.push({
      displayName: match[1],
      userId: match[2].toLowerCase(),
      raw: match[0],
      start: match.index,
      end: match.index + match[0].length,
    });
  }
  return tokens;
}

/** Brackets and newlines would break the token; collapse them out of a display name. */
export function cleanMentionName(name: string): string {
  return name.replace(/[[\]\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
}

export function formatMentionToken(displayName: string, userId: string): string {
  return `@[${cleanMentionName(displayName)}](user:${userId.toLowerCase()})`;
}

export type MentionSegment =
  | { type: 'text'; text: string }
  | { type: 'mention'; displayName: string; userId: string; raw: string };

/** Splits `text` into plain text and mention segments (used for user bubbles). */
export function splitMentionSegments(text: string): MentionSegment[] {
  const segments: MentionSegment[] = [];
  let cursor = 0;
  for (const token of parseMentionTokens(text)) {
    if (token.start > cursor) segments.push({ type: 'text', text: text.slice(cursor, token.start) });
    segments.push({ type: 'mention', displayName: token.displayName, userId: token.userId, raw: token.raw });
    cursor = token.end;
  }
  if (cursor < text.length) segments.push({ type: 'text', text: text.slice(cursor) });
  return segments;
}

/** Replace each token with `replace(token)`. Used by the server to rewrite or neutralise tokens. */
export function rewriteMentionTokens(text: string, replace: (token: MentionToken) => string): string {
  const tokens = parseMentionTokens(text);
  if (tokens.length === 0) return text;
  let out = '';
  let cursor = 0;
  for (const token of tokens) {
    out += text.slice(cursor, token.start) + replace(token);
    cursor = token.end;
  }
  return out + text.slice(cursor);
}

/** Up to two initials for the chip / avatar fallback. */
export function mentionInitials(name: string): string {
  const words = cleanMentionName(name).split(' ').filter(Boolean);
  if (words.length === 0) return '?';
  const first = Array.from(words[0])[0] ?? '';
  const second = words.length > 1 ? (Array.from(words[words.length - 1])[0] ?? '') : '';
  return (first + second).toUpperCase();
}
