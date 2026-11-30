/** KAN-217 token parser shared by composer, transcript, Markdown and the chat route (AC-4, AC-8). */
import {
  cleanMentionName,
  formatMentionToken,
  isMentionUserId,
  mentionInitials,
  parseMentionTokens,
  rewriteMentionTokens,
  splitMentionSegments,
} from '../mention-tokens';

const ID = '11111111-1111-4111-8111-111111111111';
const ID2 = '22222222-2222-4222-8222-222222222222';

describe('mention tokens', () => {
  it('parses @[Name](user:<uuid>) in order, lower-casing the id', () => {
    const text = `a @[Juan Pérez](user:${ID.toUpperCase()}) b @[Ana](user:${ID2})`;
    const tokens = parseMentionTokens(text);
    expect(tokens.map((t) => [t.displayName, t.userId])).toEqual([
      ['Juan Pérez', ID],
      ['Ana', ID2],
    ]);
    expect(text.slice(tokens[0].start, tokens[0].end)).toBe(tokens[0].raw);
  });

  it('AC-8: a bare @Name, a malformed id, or a non-user scheme is not a token', () => {
    expect(parseMentionTokens('hola @Juan Pérez')).toEqual([]);
    expect(parseMentionTokens('@[Juan](user:not-a-uuid)')).toEqual([]);
    expect(parseMentionTokens(`@[Juan](https://example.com/${ID})`)).toEqual([]);
    expect(parseMentionTokens(`[Juan](user:${ID})`)).toEqual([]);
  });

  it('formats a token with a cleaned name and a lower-case id', () => {
    expect(formatMentionToken('Juan [x]\nPérez', ID.toUpperCase())).toBe(`@[Juan x Pérez](user:${ID})`);
    expect(parseMentionTokens(formatMentionToken('Juan [x] Pérez', ID))).toHaveLength(1);
    expect(cleanMentionName('a'.repeat(200))).toHaveLength(80);
  });

  it('splits text into text and mention segments (user bubbles)', () => {
    expect(splitMentionSegments(`go @[Juan](user:${ID}) now`)).toEqual([
      { type: 'text', text: 'go ' },
      { type: 'mention', displayName: 'Juan', userId: ID, raw: `@[Juan](user:${ID})` },
      { type: 'text', text: ' now' },
    ]);
    expect(splitMentionSegments('plain')).toEqual([{ type: 'text', text: 'plain' }]);
  });

  it('rewrites tokens with a callback and leaves other text alone', () => {
    expect(rewriteMentionTokens(`x @[Juan](user:${ID}) y`, (t) => `@${t.displayName}`)).toBe('x @Juan y');
    expect(rewriteMentionTokens('nothing here', () => 'X')).toBe('nothing here');
  });

  it('validates ids and builds initials', () => {
    expect(isMentionUserId(ID)).toBe(true);
    expect(isMentionUserId('office-a')).toBe(false);
    expect(isMentionUserId(undefined)).toBe(false);
    expect(mentionInitials('Juan Pérez')).toBe('JP');
    expect(mentionInitials('ana')).toBe('A');
    expect(mentionInitials('  ')).toBe('?');
  });
});
