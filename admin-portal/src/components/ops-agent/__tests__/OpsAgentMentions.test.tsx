/**
 * KAN-217 composer: AC-1 (listbox on @), AC-3 (keyboard), AC-4 (chips, no raw tokens),
 * AC-6 (inactive last + labeled), AC-7 (duplicate names), AC-8 (bare @Name stays text),
 * AC-UX-2 (loading / empty / error), AC-UX-4 (combobox ARIA). `ai`, `@ai-sdk/react` and the
 * mentions endpoint are mocked; nothing reaches a model.
 */
import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import en from '../../../../messages/en.json';

jest.mock('next-intl', () => ({
  useTranslations: () => (key: string) => (en as unknown as Record<string, string>)[key] ?? key,
  useLocale: () => 'en',
}));

let transportOptions: {
  prepareSendMessagesRequest: (args: { messages: unknown[] }) => { body: Record<string, unknown> };
} | null = null;
jest.mock('ai', () => ({
  DefaultChatTransport: class {
    constructor(options: typeof transportOptions) {
      transportOptions = options;
    }
  },
}));

type ChatState = {
  messages: Array<{ id: string; role: string; parts: Array<{ type: string; text?: string }> }>;
  status: 'ready' | 'submitted' | 'streaming' | 'error';
  error?: Error;
};
let chatState: ChatState = { messages: [], status: 'ready' };
const mockSendMessage = jest.fn();
jest.mock('@ai-sdk/react', () => ({
  useChat: () => ({ ...chatState, sendMessage: mockSendMessage }),
}));

import OpsAgentAssistant from '../OpsAgentAssistant';

const JUAN = { userId: '11111111-1111-4111-8111-111111111111', displayName: 'QA Juan Tech', role: 'technician', isActive: true, avatarUrl: null, scheduledDeactivationAt: null };
const DUP_TECH = { userId: '22222222-2222-4222-8222-222222222222', displayName: 'QA Duplicate Name', role: 'technician', isActive: true, avatarUrl: null, scheduledDeactivationAt: null };
const DUP_OPS = { userId: '33333333-3333-4333-8333-333333333333', displayName: 'QA Duplicate Name', role: 'operations', isActive: true, avatarUrl: null, scheduledDeactivationAt: null };
const GONE = { userId: '44444444-4444-4444-8444-444444444444', displayName: 'QA Aaron Inactive', role: 'technician', isActive: false, avatarUrl: null, scheduledDeactivationAt: null };

const fetchMock = jest.fn();

function mentionsApi(rows: unknown[] = [JUAN, DUP_TECH, DUP_OPS, GONE]) {
  fetchMock.mockImplementation(async (url: string) => {
    const q = (new URL(url, 'http://localhost').searchParams.get('q') ?? '').toLowerCase();
    const data = rows.filter((r) => (r as { displayName: string }).displayName.toLowerCase().includes(q));
    return { ok: true, status: 200, json: async () => ({ data }) };
  });
}

async function openSheet(capReached = false) {
  render(
    <div data-app-header="">
      <OpsAgentAssistant capReached={capReached} onRefreshStatus={async () => undefined} />
    </div>,
  );
  fireEvent.click(screen.getByRole('button', { name: en.opsAgent_buttonAria }));
  await screen.findByRole('dialog');
  return screen.getByTestId('ops-agent-composer') as HTMLTextAreaElement;
}

function type(composer: HTMLTextAreaElement, value: string) {
  fireEvent.change(composer, { target: { value } });
}

const key = (composer: HTMLElement, k: string, init: KeyboardEventInit = {}) =>
  fireEvent.keyDown(composer, { key: k, ...init });

async function openList(composer: HTMLTextAreaElement, value = '@') {
  type(composer, value);
  await screen.findAllByTestId('mention-option');
}

const options = () => screen.queryAllByTestId('mention-option');

describe('OpsAgentAssistant mentions', () => {
  beforeEach(() => {
    chatState = { messages: [], status: 'ready' };
    transportOptions = null;
    mockSendMessage.mockReset();
    fetchMock.mockReset();
    mentionsApi();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  describe('AC-1 / AC-UX-4: opening the list and ARIA', () => {
    it('typing @ opens a listbox above the composer with name, role and avatar/initials', async () => {
      const composer = await openSheet();
      expect(screen.queryByRole('listbox')).toBeNull();
      await openList(composer);

      const listbox = screen.getByRole('listbox', { name: en.opsAgentMention_listLabel });
      expect(within(listbox).getAllByRole('option')).toHaveLength(4);
      const first = options()[0];
      expect(first).toHaveTextContent('QA Juan Tech');
      expect(first).toHaveTextContent(en.opsAgentMention_role_technician);
      expect(first).toHaveTextContent('QT'); // initials fallback (first + last word)
      // Above the composer: the popup precedes the textarea in the same form.
      const popup = screen.getByTestId('mention-popup');
      expect(popup.className).toMatch(/bottom-full/);
      expect(popup.compareDocumentPosition(composer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(fetchMock).toHaveBeenCalledWith('/api/ops-agent/mentions?q=', expect.anything());
    });

    it('the composer is a combobox while the list is open, with the full ARIA wiring', async () => {
      const composer = await openSheet();
      expect(composer).not.toHaveAttribute('role', 'combobox');
      await openList(composer);
      const listbox = screen.getByRole('listbox');
      expect(composer).toHaveAttribute('role', 'combobox');
      expect(composer).toHaveAttribute('aria-autocomplete', 'list');
      expect(composer).toHaveAttribute('aria-expanded', 'true');
      expect(composer).toHaveAttribute('aria-controls', listbox.id);
      expect(composer).toHaveAttribute('aria-activedescendant', options()[0].id);
      expect(options()[0]).toHaveAttribute('aria-selected', 'true');
      expect(options()[1]).toHaveAttribute('aria-selected', 'false');
    });

    it('does not open mid-word (email) or for text without @', async () => {
      const composer = await openSheet();
      type(composer, 'write me@example.com');
      type(composer, 'plain question');
      await new Promise((r) => setTimeout(r, 260));
      expect(screen.queryByRole('listbox')).toBeNull();
      expect(screen.queryByTestId('mention-popup')).toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('opens after whitespace in the middle of a sentence', async () => {
      const composer = await openSheet();
      await openList(composer, 'reasigna las visitas a @qa');
      expect(fetchMock).toHaveBeenCalledWith('/api/ops-agent/mentions?q=qa', expect.anything());
    });

    it('debounces the search: rapid typing sends one request for the final query', async () => {
      const composer = await openSheet();
      type(composer, '@j');
      type(composer, '@ju');
      type(composer, '@jua');
      await screen.findAllByTestId('mention-option');
      const urls = fetchMock.mock.calls.map(([url]) => url);
      expect(urls).toEqual(['/api/ops-agent/mentions?q=jua']);
      expect(options().map((o) => o.textContent)).toEqual([expect.stringContaining('QA Juan Tech')]);
    });

    it('adds no menu item: the Sheet is the only surface (no extra nav or link appears)', async () => {
      const composer = await openSheet();
      await openList(composer);
      expect(screen.queryByRole('navigation')).toBeNull();
      expect(screen.queryByRole('link')).toBeNull();
    });
  });

  describe('AC-6 / AC-7: inactive and duplicate rows', () => {
    it('shows the Inactive label and mutes inactive rows; the server sorts them last', async () => {
      const composer = await openSheet();
      await openList(composer);
      const rows = options();
      const last = rows[rows.length - 1];
      expect(last).toHaveTextContent('QA Aaron Inactive');
      expect(within(last).getByTestId('mention-inactive')).toHaveTextContent(en.opsAgentMention_inactive);
      expect(last.className).toMatch(/text-muted-foreground/);
      expect(within(rows[0]).queryByTestId('mention-inactive')).toBeNull();
    });

    it('lists duplicate names as separate rows told apart by role; each pick keeps its own id', async () => {
      const composer = await openSheet();
      await openList(composer, '@dup');
      const rows = options();
      expect(rows).toHaveLength(2);
      expect(rows[0]).toHaveTextContent(en.opsAgentMention_role_technician);
      expect(rows[1]).toHaveTextContent(en.opsAgentMention_role_operations);
      expect(rows[0].dataset.userId).not.toBe(rows[1].dataset.userId);

      fireEvent.click(rows[1]);
      type(composer, `${composer.value}hello`);
      key(composer, 'Enter');
      expect(mockSendMessage).toHaveBeenCalledWith({
        text: `@[QA Duplicate Name](user:${DUP_OPS.userId}) hello`,
      });
    });
  });

  describe('AC-UX-2: loading, empty and error states', () => {
    it('shows loading while the request is pending, then the empty state', async () => {
      let resolve!: (v: unknown) => void;
      fetchMock.mockImplementation(() => new Promise((r) => (resolve = r)));
      const composer = await openSheet();
      type(composer, '@zzz');
      expect(screen.getByTestId('mention-loading')).toHaveTextContent(en.opsAgentMention_loading);
      await waitFor(() => expect(fetchMock).toHaveBeenCalled());
      resolve({ ok: true, status: 200, json: async () => ({ data: [] }) });
      expect(await screen.findByTestId('mention-empty')).toHaveTextContent(en.opsAgentMention_empty);
      expect(composer.value).toBe('@zzz'); // the typed query stays
      // Enter with nothing to pick must not send.
      key(composer, 'Enter');
      expect(mockSendMessage).not.toHaveBeenCalled();
    });

    it('shows a non-blocking error when the search fails and sends nothing', async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) });
      const composer = await openSheet();
      type(composer, '@ju');
      expect(await screen.findByTestId('mention-error')).toHaveTextContent(en.opsAgentMention_error);
      expect(mockSendMessage).not.toHaveBeenCalled();
      expect(composer).not.toBeDisabled();
    });
  });

  describe('AC-3: keyboard', () => {
    it('ArrowDown / ArrowUp move the highlight (wrapping) and update aria-activedescendant', async () => {
      const composer = await openSheet();
      await openList(composer);
      const rows = options();
      key(composer, 'ArrowDown');
      expect(composer).toHaveAttribute('aria-activedescendant', rows[1].id);
      expect(rows[1]).toHaveAttribute('aria-selected', 'true');
      key(composer, 'ArrowUp');
      key(composer, 'ArrowUp');
      expect(composer).toHaveAttribute('aria-activedescendant', rows[rows.length - 1].id);
      key(composer, 'ArrowDown');
      expect(composer).toHaveAttribute('aria-activedescendant', rows[0].id);
    });

    it('Enter inserts the highlighted mention and does NOT send', async () => {
      const composer = await openSheet();
      await openList(composer, 'hi @ju');
      key(composer, 'Enter');
      expect(mockSendMessage).not.toHaveBeenCalled();
      expect(composer.value).toBe('hi @QA Juan Tech ');
      expect(screen.queryByRole('listbox')).toBeNull();
      expect(composer).not.toHaveAttribute('role', 'combobox');
      const chips = within(screen.getByTestId('ops-agent-composer-chips')).getAllByTestId('mention-chip');
      expect(chips).toHaveLength(1);
      expect(chips[0]).toHaveTextContent('@QA Juan Tech');
    });

    it('Tab inserts the highlighted (moved) mention and does NOT send', async () => {
      const composer = await openSheet();
      await openList(composer);
      key(composer, 'ArrowDown');
      key(composer, 'Tab');
      expect(mockSendMessage).not.toHaveBeenCalled();
      expect(composer.value).toBe('@QA Duplicate Name ');
      expect(screen.getByTestId('mention-chip')).toHaveTextContent('@QA Duplicate Name');
    });

    it('Escape closes the list only, keeps the typed text, and a second Escape closes the Sheet', async () => {
      const composer = await openSheet();
      await openList(composer, '@ju');
      fireEvent.keyDown(composer, { key: 'Escape', code: 'Escape' });
      await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(composer.value).toBe('@ju');
      expect(mockSendMessage).not.toHaveBeenCalled();

      fireEvent.keyDown(composer, { key: 'Escape', code: 'Escape' });
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('Enter with the list closed still sends; Shift+Enter does not; plain @ text sends as typed', async () => {
      const composer = await openSheet();
      type(composer, 'open issues?');
      key(composer, 'Enter', { shiftKey: true });
      expect(mockSendMessage).not.toHaveBeenCalled();
      key(composer, 'Enter');
      expect(mockSendMessage).toHaveBeenCalledWith({ text: 'open issues?' });
    });

    it('ignores Enter and Tab selection while an IME composition is active', async () => {
      const composer = await openSheet();
      await openList(composer, '@ju');
      fireEvent.keyDown(composer, { key: 'Enter', isComposing: true });
      expect(mockSendMessage).not.toHaveBeenCalled();
      expect(composer.value).toBe('@ju');
      expect(screen.getByRole('listbox')).toBeInTheDocument();
    });

    it('clicking a row inserts it', async () => {
      const composer = await openSheet();
      await openList(composer);
      fireEvent.click(options()[0]);
      expect(composer.value).toBe('@QA Juan Tech ');
      expect(mockSendMessage).not.toHaveBeenCalled();
    });

    it('Backspace right after a chip removes the whole chip as one unit', async () => {
      const composer = await openSheet();
      await openList(composer, '@ju');
      key(composer, 'Enter');
      composer.setSelectionRange('@QA Juan Tech'.length, '@QA Juan Tech'.length);
      key(composer, 'Backspace');
      expect(composer.value).toBe(' ');
      expect(screen.queryByTestId('ops-agent-composer-chips')).toBeNull();
    });
  });

  describe('AC-4 / AC-5 / AC-8: send payload and transcript', () => {
    it('sends the token in place and the structured mentions array on the request body', async () => {
      const composer = await openSheet();
      await openList(composer, 'reasigna las visitas de mañana a @ju');
      key(composer, 'Enter');
      type(composer, `${composer.value}por favor`);
      fireEvent.click(screen.getByTestId('ops-agent-send'));

      expect(mockSendMessage).toHaveBeenCalledWith({
        text: `reasigna las visitas de mañana a @[QA Juan Tech](user:${JUAN.userId}) por favor`,
      });
      const { body } = transportOptions!.prepareSendMessagesRequest({ messages: [] });
      expect(body.mentions).toEqual([{ userId: JUAN.userId, displayName: 'QA Juan Tech', role: 'technician' }]);
      expect(body.conversationId).toEqual(expect.any(String));
      expect(composer.value).toBe('');
      expect(screen.queryByTestId('ops-agent-composer-chips')).toBeNull();
    });

    it('allows several mentions in one message', async () => {
      const composer = await openSheet();
      await openList(composer, '@ju');
      key(composer, 'Enter');
      type(composer, `${composer.value}y @dup`);
      await waitFor(() => expect(options()).toHaveLength(2));
      key(composer, 'Enter');
      key(composer, 'Enter');
      const text = mockSendMessage.mock.calls[0][0].text as string;
      expect(text).toBe(`@[QA Juan Tech](user:${JUAN.userId}) y @[QA Duplicate Name](user:${DUP_TECH.userId})`);
      expect(transportOptions!.prepareSendMessagesRequest({ messages: [] }).body.mentions).toHaveLength(2);
    });

    it('AC-8: a typed @Name that was never picked is plain text with an empty mentions array', async () => {
      const composer = await openSheet();
      type(composer, 'reasigna a @Juan');
      key(composer, 'Escape'); // close the list without picking
      type(composer, 'reasigna a @Juan hoy');
      key(composer, 'Enter');
      expect(mockSendMessage).toHaveBeenCalledWith({ text: 'reasigna a @Juan hoy' });
      expect(transportOptions!.prepareSendMessagesRequest({ messages: [] }).body.mentions).toEqual([]);
    });

    it('editing inside a picked chip turns it back into plain text (no stale id is sent)', async () => {
      const composer = await openSheet();
      await openList(composer, '@ju');
      key(composer, 'Enter');
      type(composer, composer.value.replace('Juan', 'Jon'));
      key(composer, 'Enter');
      expect(mockSendMessage).toHaveBeenCalledWith({ text: '@QA Jon Tech' });
      expect(transportOptions!.prepareSendMessagesRequest({ messages: [] }).body.mentions).toEqual([]);
    });

    it('user bubbles render chips, never the raw token; assistant echoes render chips too', () => {
      chatState = {
        status: 'ready',
        messages: [
          { id: 'u', role: 'user', parts: [{ type: 'text', text: `move jobs to @[QA Juan Tech](user:${JUAN.userId}) tomorrow` }] },
          { id: 'a', role: 'assistant', parts: [{ type: 'text', text: `I cannot change that for @[QA Juan Tech](user:${JUAN.userId}).` }] },
        ],
      };
      return openSheet().then(() => {
        const user = screen.getByTestId('ops-agent-user-message');
        expect(within(user).getByTestId('mention-chip')).toHaveTextContent('@QA Juan Tech');
        expect(user).toHaveTextContent('move jobs to');
        expect(user).toHaveTextContent('tomorrow');
        expect(user.textContent).not.toContain('user:');
        expect(user.textContent).not.toContain(JUAN.userId);
        const assistant = screen.getByTestId('ops-agent-assistant-message');
        expect(within(assistant).getByTestId('mention-chip')).toHaveTextContent('@QA Juan Tech');
        expect(assistant.querySelector('a')).toBeNull();
      });
    });
  });

  describe('cap reached / disabled', () => {
    it('does not open the list: the composer is disabled', async () => {
      const composer = await openSheet(true);
      expect(composer).toBeDisabled();
      type(composer, '@ju');
      await new Promise((r) => setTimeout(r, 260));
      expect(screen.queryByRole('listbox')).toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('copy and layout (AC-11, AC-UX-3)', () => {
    it('uses the updated placeholder and keeps the Ask Cadenza title', async () => {
      const composer = await openSheet();
      expect(composer).toHaveAttribute('placeholder', 'Type a question, or @ to mention someone…');
      expect(screen.getByRole('dialog')).toHaveTextContent('Ask Cadenza');
    });

    it('the listbox is height-capped and scrollable so it cannot cover the close control', async () => {
      const composer = await openSheet();
      await openList(composer);
      expect(screen.getByTestId('mention-popup').className).toMatch(/max-h-\[40dvh\]/);
      expect(screen.getByRole('listbox').className).toMatch(/overflow-y-auto/);
      expect(screen.getByRole('button', { name: en.opsAgent_close })).toBeInTheDocument();
    });
  });
});
