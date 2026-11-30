/** KAN-217 composer logic: trigger rules, chip ranges, serialization (AC-3, AC-4, AC-7, AC-8). */
import {
  findMentionTrigger,
  insertMention,
  parseMentionOptions,
  reconcileMentions,
  removeMentionAt,
  serializeComposer,
  type ComposerMention,
  type MentionOption,
} from '../mention-composer';

const juan: MentionOption = { userId: '11111111-1111-4111-8111-111111111111', displayName: 'Juan Pérez', role: 'technician', isActive: true, avatarUrl: null };
const juan2: MentionOption = { ...juan, userId: '22222222-2222-4222-8222-222222222222', role: 'operations' };

function pick(text: string, option: MentionOption, mentions: ComposerMention[] = []) {
  const caret = text.length;
  const trigger = findMentionTrigger(text, caret, mentions)!;
  return insertMention(text, trigger, caret, option, mentions);
}

describe('findMentionTrigger', () => {
  it('opens at start-of-input and after whitespace, with the query typed so far', () => {
    expect(findMentionTrigger('@', 1, [])).toEqual({ start: 0, query: '' });
    expect(findMentionTrigger('@ju', 3, [])).toEqual({ start: 0, query: 'ju' });
    expect(findMentionTrigger('hola @ju', 8, [])).toEqual({ start: 5, query: 'ju' });
    expect(findMentionTrigger('hola\n@ju', 8, [])).toEqual({ start: 5, query: 'ju' });
  });

  it('does not open mid-word (emails) or once the word has ended', () => {
    expect(findMentionTrigger('mail me@example.com', 19, [])).toBeNull();
    expect(findMentionTrigger('a@b', 3, [])).toBeNull();
    expect(findMentionTrigger('@ju ', 4, [])).toBeNull();
    expect(findMentionTrigger('plain text', 10, [])).toBeNull();
    expect(findMentionTrigger('@a@b', 4, [])).toBeNull();
  });

  it('does not reopen inside an inserted chip', () => {
    const { text, mentions, caret } = pick('@ju', juan);
    expect(findMentionTrigger(text, caret - 1, mentions)).toBeNull();
    expect(findMentionTrigger(text.slice(0, 5), 5, mentions)).toBeNull();
  });
});

describe('insertMention / serializeComposer', () => {
  it('replaces @query with the chip text, tracks the range, and serializes a token in place', () => {
    const { text, mentions, caret } = pick('reasigna a @ju', juan);
    expect(text).toBe('reasigna a @Juan Pérez ');
    expect(caret).toBe(text.length);
    expect(mentions).toHaveLength(1);
    expect(text.slice(mentions[0].start, mentions[0].end)).toBe('@Juan Pérez');

    const sent = serializeComposer(`${text}mañana`, mentions);
    expect(sent.text).toBe(`reasigna a @[Juan Pérez](user:${juan.userId}) mañana`);
    expect(sent.mentions).toEqual([{ userId: juan.userId, displayName: 'Juan Pérez', role: 'technician' }]);
  });

  it('AC-7: two same-name people keep their own ids', () => {
    const first = pick('@ju', juan);
    const second = pick(`${first.text}y @ju`, juan2, first.mentions);
    const sent = serializeComposer(second.text, second.mentions);
    expect(sent.mentions.map((m) => [m.userId, m.role])).toEqual([
      [juan.userId, 'technician'],
      [juan2.userId, 'operations'],
    ]);
    expect(sent.text).toContain(`user:${juan.userId}`);
    expect(sent.text).toContain(`user:${juan2.userId}`);
  });

  it('AC-8: a typed @Name that was never picked serializes as plain text with no mentions', () => {
    expect(serializeComposer('hola @Juan Pérez', [])).toEqual({ text: 'hola @Juan Pérez', mentions: [] });
  });

  it('de-duplicates the structured array when the same person is picked twice', () => {
    const first = pick('@a', juan);
    const second = pick(`${first.text}@b`, juan, first.mentions);
    const sent = serializeComposer(second.text, second.mentions);
    expect(sent.mentions).toHaveLength(1);
    expect((sent.text.match(/user:/g) ?? []).length).toBe(2);
  });
});

describe('reconcileMentions / removeMentionAt', () => {
  it('keeps and shifts chips for edits outside them, and drops a chip that is edited', () => {
    const { text, mentions } = pick('@ju', juan);
    const prepended = reconcileMentions(text, `hey ${text}`, mentions);
    expect(`hey ${text}`.slice(prepended[0].start, prepended[0].end)).toBe('@Juan Pérez');

    const appended = reconcileMentions(text, `${text}ok`, mentions);
    expect(appended).toEqual(mentions);

    const edited = text.replace('Juan', 'Jon');
    expect(reconcileMentions(text, edited, mentions)).toEqual([]);
  });

  it('Backspace at the end (or Delete at the start) removes the whole chip as one unit', () => {
    const { text, mentions } = pick('hi @ju', juan);
    const chipEnd = mentions[0].end;
    const back = removeMentionAt(text, mentions, chipEnd, 'Backspace')!;
    expect(back.text).toBe('hi  ');
    expect(back.mentions).toEqual([]);
    expect(back.caret).toBe(3);

    const del = removeMentionAt(text, mentions, mentions[0].start, 'Delete')!;
    expect(del.text).toBe('hi  ');
    expect(removeMentionAt(text, mentions, chipEnd + 1, 'Backspace')).toBeNull();
    expect(removeMentionAt(text, mentions, 0, 'Delete')).toBeNull();
  });
});

describe('parseMentionOptions', () => {
  it('keeps well-formed rows and ignores junk', () => {
    expect(
      parseMentionOptions({ data: [{ ...juan }, { userId: 1 }, null, { userId: 'x', displayName: 'Z', isActive: false }] }),
    ).toEqual([juan, { userId: 'x', displayName: 'Z', role: '', isActive: false, avatarUrl: null }]);
    expect(parseMentionOptions({})).toEqual([]);
    expect(parseMentionOptions(null)).toEqual([]);
  });
});
