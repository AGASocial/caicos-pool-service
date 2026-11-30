/**
 * Pure composer logic for @mentions (KAN-217). The textarea shows `@Name` for a picked mention;
 * each picked mention is tracked as a range so it can be deleted as one unit and serialized as
 * `@[Name](user:<uuid>)` on send. A typed `@Name` that was never picked has no range, so it is
 * never turned into a `user_id`.
 */
import { cleanMentionName, formatMentionToken } from '@/lib/ops-agent/mention-tokens';

export type MentionOption = {
  userId: string;
  displayName: string;
  role: string;
  isActive: boolean;
  avatarUrl: string | null;
};

export type ComposerMention = MentionOption & {
  /** Range of `@Name` inside the composer text: [start, end). */
  start: number;
  end: number;
};

export type MentionTrigger = { start: number; query: string };

export type SentMention = { userId: string; displayName: string; role: string };

const WHITESPACE = /\s/;

export function mentionLabel(displayName: string): string {
  return `@${cleanMentionName(displayName)}`;
}

/**
 * Open the list only for `@` at the start of the input or right after whitespace, and only
 * while the caret is in that word (so `name@example.com` never triggers). The query is the text
 * between `@` and the caret (a single word). A caret inside a picked chip does not trigger.
 */
export function findMentionTrigger(
  text: string,
  caret: number,
  mentions: ComposerMention[],
): MentionTrigger | null {
  const end = Math.max(0, Math.min(caret, text.length));
  let start = end;
  while (start > 0 && !WHITESPACE.test(text[start - 1])) start -= 1;
  if (text[start] !== '@' || start >= end) return null;
  const query = text.slice(start + 1, end);
  if (query.includes('@')) return null;
  if (mentions.some((m) => start >= m.start && start < m.end)) return null;
  return { start, query };
}

/**
 * Keep mention ranges in step with a text edit. Ranges before the edit stay, ranges after it
 * shift, and a range the edit touches is dropped (it falls back to plain text).
 */
export function reconcileMentions(prev: string, next: string, mentions: ComposerMention[]): ComposerMention[] {
  if (prev === next || mentions.length === 0) return mentions;
  const maxPrefix = Math.min(prev.length, next.length);
  let prefix = 0;
  while (prefix < maxPrefix && prev[prefix] === next[prefix]) prefix += 1;
  let suffix = 0;
  while (
    suffix < maxPrefix - prefix &&
    prev[prev.length - 1 - suffix] === next[next.length - 1 - suffix]
  ) {
    suffix += 1;
  }
  const prevChangedEnd = prev.length - suffix;
  const delta = next.length - prev.length;

  const kept: ComposerMention[] = [];
  for (const m of mentions) {
    if (m.end <= prefix) kept.push(m);
    else if (m.start >= prevChangedEnd) kept.push({ ...m, start: m.start + delta, end: m.end + delta });
  }
  return kept;
}

function shifted(mentions: ComposerMention[], from: number, delta: number): ComposerMention[] {
  return mentions.map((m) => (m.start >= from ? { ...m, start: m.start + delta, end: m.end + delta } : m));
}

/** Replace `@query` with the picked mention (plus a trailing space). */
export function insertMention(
  text: string,
  trigger: MentionTrigger,
  caret: number,
  option: MentionOption,
  mentions: ComposerMention[],
): { text: string; mentions: ComposerMention[]; caret: number } {
  const label = mentionLabel(option.displayName);
  const insertion = `${label} `;
  const nextText = text.slice(0, trigger.start) + insertion + text.slice(caret);
  const delta = insertion.length - (caret - trigger.start);
  const next = [
    ...mentions.filter((m) => m.end <= trigger.start),
    { ...option, displayName: cleanMentionName(option.displayName), start: trigger.start, end: trigger.start + label.length },
    ...shifted(
      mentions.filter((m) => m.start >= caret),
      caret,
      delta,
    ),
  ];
  return { text: nextText, mentions: next, caret: trigger.start + insertion.length };
}

/**
 * Backspace at the end of a chip, or Delete at its start (or anywhere inside), removes the whole
 * chip. Returns null when the key should behave normally.
 */
export function removeMentionAt(
  text: string,
  mentions: ComposerMention[],
  caret: number,
  key: 'Backspace' | 'Delete',
): { text: string; mentions: ComposerMention[]; caret: number } | null {
  const hit = mentions.find((m) =>
    key === 'Backspace' ? caret > m.start && caret <= m.end : caret >= m.start && caret < m.end,
  );
  if (!hit) return null;
  const length = hit.end - hit.start;
  return {
    text: text.slice(0, hit.start) + text.slice(hit.end),
    mentions: shifted(
      mentions.filter((m) => m !== hit),
      hit.end,
      -length,
    ),
    caret: hit.start,
  };
}

/** Message text with `@[Name](user:<uuid>)` tokens in place, plus the structured array. */
export function serializeComposer(
  text: string,
  mentions: ComposerMention[],
): { text: string; mentions: SentMention[] } {
  let out = '';
  let cursor = 0;
  const sent: SentMention[] = [];
  const seen = new Set<string>();
  for (const m of [...mentions].sort((a, b) => a.start - b.start)) {
    if (m.start < cursor || text.slice(m.start, m.end) !== mentionLabel(m.displayName)) continue;
    out += text.slice(cursor, m.start) + formatMentionToken(m.displayName, m.userId);
    cursor = m.end;
    if (!seen.has(m.userId)) {
      seen.add(m.userId);
      sent.push({ userId: m.userId, displayName: m.displayName, role: m.role });
    }
  }
  return { text: (out + text.slice(cursor)).trim(), mentions: sent };
}

/** Defensive parse of `GET /api/ops-agent/mentions`. */
export function parseMentionOptions(body: unknown): MentionOption[] {
  const data = (body as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return [];
  const options: MentionOption[] = [];
  for (const row of data) {
    const r = row as Partial<MentionOption> | null;
    if (!r || typeof r.userId !== 'string' || typeof r.displayName !== 'string') continue;
    options.push({
      userId: r.userId,
      displayName: r.displayName,
      role: typeof r.role === 'string' ? r.role : '',
      isActive: r.isActive !== false,
      avatarUrl: typeof r.avatarUrl === 'string' ? r.avatarUrl : null,
    });
  }
  return options;
}
