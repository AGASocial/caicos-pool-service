/**
 * AC-UX-1..4 (header button only, click + Cmd/Ctrl-K, Sheet states) at component level.
 * `ai` and `@ai-sdk/react` are mocked; nothing here reaches a model.
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import en from '../../../../messages/en.json';

jest.mock('next-intl', () => ({
  useTranslations: () => (key: string) => (en as unknown as Record<string, string>)[key] ?? key,
  useLocale: () => 'en',
}));

jest.mock('ai', () => ({
  DefaultChatTransport: class {
    constructor(public options: unknown) {}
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

import OpsAgentLauncher from '../OpsAgentLauncher';

const fetchMock = jest.fn();

function status(body: unknown, ok = true) {
  fetchMock.mockResolvedValue({ ok, status: ok ? 200 : 401, json: async () => body });
}

async function renderEnabled(body: unknown = { enabled: true, capReached: false }) {
  status(body);
  const view = render(
    <div data-app-header="">
      <OpsAgentLauncher />
    </div>,
  );
  if ((body as { enabled?: boolean }).enabled) {
    await screen.findByRole('button', { name: en.opsAgent_buttonAria });
  } else {
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await act(async () => undefined);
  }
  return view;
}

const dialog = () => screen.queryByRole('dialog');
const pressK = (init: KeyboardEventInit = {}, target: Element | Window = window) =>
  fireEvent.keyDown(target, { key: 'k', code: 'KeyK', ...init });

describe('OpsAgentLauncher', () => {
  beforeEach(() => {
    chatState = { messages: [], status: 'ready' };
    mockSendMessage.mockReset();
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  describe('visibility (AC-1, AC-3, AC-UX-2)', () => {
    it('renders no button when the assistant is not enabled (flag off or non-office role)', async () => {
      await renderEnabled({ enabled: false });
      expect(screen.queryByRole('button')).toBeNull();
      expect(screen.queryByText(en.opsAgent_button)).toBeNull();
    });

    it('renders no button when the status call fails or the user is signed out', async () => {
      status({ error: 'Unauthorized' }, false);
      render(<OpsAgentLauncher />);
      await waitFor(() => expect(fetchMock).toHaveBeenCalled());
      await act(async () => undefined);
      expect(screen.queryByRole('button')).toBeNull();
    });

    it('the shortcut is inert and opens no panel when disabled', async () => {
      await renderEnabled({ enabled: false });
      const notPrevented = pressK({ ctrlKey: true });
      pressK({ metaKey: true });
      expect(notPrevented).toBe(true); // default not prevented: nothing is listening
      expect(dialog()).toBeNull();
    });

    it('shows the Ask Cadenza label with the ⌘K hint and the Cadenza aria name when enabled', async () => {
      await renderEnabled();
      const button = screen.getByRole('button', { name: 'Open the Cadenza assistant (Control or Command K)' });
      expect(button).toHaveTextContent('Ask Cadenza');
      expect(button).toHaveTextContent('⌘K');
      expect(button).toHaveAttribute('aria-expanded', 'false');
      expect(dialog()).toBeNull();
    });
  });

  describe('open / close (AC-UX-2, AC-UX-3)', () => {
    it('opens the Sheet from the header button and shows title, empty helper text and composer', async () => {
      await renderEnabled();
      fireEvent.click(screen.getByRole('button', { name: en.opsAgent_buttonAria }));
      const sheet = await screen.findByRole('dialog');
      expect(sheet).toHaveTextContent(en.opsAgent_title);
      expect(screen.getByTestId('ops-agent-empty')).toHaveTextContent(en.opsAgent_emptyBody);
      expect(screen.getByRole('button', { name: en.opsAgent_close })).toBeInTheDocument();
      expect(screen.getByTestId('ops-agent-composer')).toHaveAttribute('placeholder', en.opsAgent_placeholder);
    });

    it('focuses the composer on open', async () => {
      await renderEnabled();
      fireEvent.click(screen.getByRole('button', { name: en.opsAgent_buttonAria }));
      await screen.findByRole('dialog');
      await waitFor(() => expect(screen.getByTestId('ops-agent-composer')).toHaveFocus());
    });

    it('toggles with Ctrl+K on non-Mac platforms, even from inside an input', async () => {
      render(<input data-testid="outside-input" />);
      await renderEnabled();
      const input = screen.getByTestId('outside-input');
      input.focus();
      pressK({ ctrlKey: true }, input);
      expect(await screen.findByRole('dialog')).toBeInTheDocument();
      pressK({ ctrlKey: true });
      await waitFor(() => expect(dialog()).toBeNull());
    });

    it('uses Cmd+K on macOS and ignores Ctrl+K there', async () => {
      const original = Object.getOwnPropertyDescriptor(window.navigator, 'platform');
      Object.defineProperty(window.navigator, 'platform', { value: 'MacIntel', configurable: true });
      try {
        await renderEnabled();
        pressK({ ctrlKey: true });
        expect(dialog()).toBeNull();
        pressK({ metaKey: true });
        expect(await screen.findByRole('dialog')).toBeInTheDocument();
        pressK({ metaKey: true });
        await waitFor(() => expect(dialog()).toBeNull());
      } finally {
        if (original) Object.defineProperty(window.navigator, 'platform', original);
        else delete (window.navigator as unknown as Record<string, unknown>).platform;
      }
    });

    it('does not react to plain K or K with extra modifiers', async () => {
      await renderEnabled();
      pressK({});
      pressK({ ctrlKey: true, shiftKey: true });
      pressK({ ctrlKey: true, altKey: true });
      expect(dialog()).toBeNull();
    });

    it('closes with the X control, Escape, the header button, and the shortcut', async () => {
      await renderEnabled();
      const trigger = () => screen.getByRole('button', { name: en.opsAgent_buttonAria });

      fireEvent.click(trigger());
      await screen.findByRole('dialog');
      fireEvent.click(screen.getByRole('button', { name: en.opsAgent_close }));
      await waitFor(() => expect(dialog()).toBeNull());

      fireEvent.click(trigger());
      await screen.findByRole('dialog');
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape', code: 'Escape' });
      await waitFor(() => expect(dialog()).toBeNull());

      fireEvent.click(trigger());
      await screen.findByRole('dialog');
      expect(trigger()).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(trigger());
      await waitFor(() => expect(dialog()).toBeNull());

      fireEvent.click(trigger());
      await screen.findByRole('dialog');
      pressK({ ctrlKey: true });
      await waitFor(() => expect(dialog()).toBeNull());
    });

    it('restores the current conversation when reopened', async () => {
      chatState = {
        status: 'ready',
        messages: [
          { id: 'u', role: 'user', parts: [{ type: 'text', text: 'How many jobs today?' }] },
          { id: 'a', role: 'assistant', parts: [{ type: 'text', text: 'You have 4 jobs.' }] },
        ],
      };
      await renderEnabled();
      const trigger = () => screen.getByRole('button', { name: en.opsAgent_buttonAria });
      fireEvent.click(trigger());
      expect(await screen.findByText('You have 4 jobs.')).toBeInTheDocument();
      fireEvent.click(trigger());
      await waitFor(() => expect(dialog()).toBeNull());
      fireEvent.click(trigger());
      expect(await screen.findByText('How many jobs today?')).toBeInTheDocument();
      expect(screen.queryByTestId('ops-agent-empty')).toBeNull();
    });
  });

  describe('composer and states (AC-UX-4)', () => {
    async function open() {
      await renderEnabled();
      fireEvent.click(screen.getByRole('button', { name: en.opsAgent_buttonAria }));
      await screen.findByRole('dialog');
    }

    it('empty: Send is disabled until the field has text; Enter sends, Shift+Enter does not', async () => {
      await open();
      const send = screen.getByTestId('ops-agent-send');
      const composer = screen.getByTestId('ops-agent-composer');
      expect(send).toBeDisabled();

      fireEvent.change(composer, { target: { value: '   ' } });
      expect(send).toBeDisabled();

      fireEvent.change(composer, { target: { value: 'open issues?' } });
      expect(send).toBeEnabled();

      fireEvent.keyDown(composer, { key: 'Enter', shiftKey: true });
      expect(mockSendMessage).not.toHaveBeenCalled();

      fireEvent.keyDown(composer, { key: 'Enter' });
      expect(mockSendMessage).toHaveBeenCalledWith({ text: 'open issues?' });
      expect(composer).toHaveValue('');
    });

    it('Send button submits the question', async () => {
      await open();
      fireEvent.change(screen.getByTestId('ops-agent-composer'), { target: { value: 'dashboard' } });
      fireEvent.click(screen.getByTestId('ops-agent-send'));
      expect(mockSendMessage).toHaveBeenCalledWith({ text: 'dashboard' });
    });

    it('loading: the user bubble stays, a pending row shows, and Send is disabled', async () => {
      chatState = {
        status: 'submitted',
        messages: [{ id: 'u', role: 'user', parts: [{ type: 'text', text: 'How many?' }] }],
      };
      await open();
      expect(screen.getByText('How many?')).toBeInTheDocument();
      expect(screen.getByTestId('ops-agent-pending')).toHaveTextContent(en.opsAgent_loading);
      fireEvent.change(screen.getByTestId('ops-agent-composer'), { target: { value: 'next' } });
      expect(screen.getByTestId('ops-agent-send')).toBeDisabled();
      fireEvent.keyDown(screen.getByTestId('ops-agent-composer'), { key: 'Enter' });
      expect(mockSendMessage).not.toHaveBeenCalled();
    });

    it('streaming: tokens show in the assistant row and the pending row is replaced', async () => {
      chatState = {
        status: 'streaming',
        messages: [
          { id: 'u', role: 'user', parts: [{ type: 'text', text: 'Q' }] },
          { id: 'a', role: 'assistant', parts: [{ type: 'text', text: 'Partial answ' }] },
        ],
      };
      await open();
      expect(screen.getByText('Partial answ')).toBeInTheDocument();
      expect(screen.queryByTestId('ops-agent-pending')).toBeNull();
    });

    it('error: shows the inline error copy and keeps the composer usable for a retry', async () => {
      chatState = {
        status: 'error',
        error: new Error('Internal Server Error'),
        messages: [{ id: 'u', role: 'user', parts: [{ type: 'text', text: 'Q' }] }],
      };
      await open();
      expect(screen.getByTestId('ops-agent-error')).toHaveTextContent(en.opsAgent_error);
      expect(en.opsAgent_error).toMatch(/Nothing in your data was changed/);
      const composer = screen.getByTestId('ops-agent-composer');
      expect(composer).toBeEnabled();
      fireEvent.change(composer, { target: { value: 'retry' } });
      expect(screen.getByTestId('ops-agent-send')).toBeEnabled();
    });

    it('signed out mid-session: shows the sign-in copy', async () => {
      chatState = {
        status: 'error',
        error: new Error(JSON.stringify({ code: 'UNAUTHORIZED', error: 'Unauthorized' })),
        messages: [{ id: 'u', role: 'user', parts: [{ type: 'text', text: 'Q' }] }],
      };
      await open();
      expect(screen.getByTestId('ops-agent-error')).toHaveTextContent(en.opsAgent_signedOut);
    });

    it('cap reached from status: shows the cap copy, composer and Send disabled, nothing is sent', async () => {
      status({ enabled: true, capReached: true });
      render(
        <div data-app-header="">
          <OpsAgentLauncher />
        </div>,
      );
      fireEvent.click(await screen.findByRole('button', { name: en.opsAgent_buttonAria }));
      await screen.findByRole('dialog');
      expect(screen.getByTestId('ops-agent-cap-reached')).toHaveTextContent(en.opsAgent_capReached);
      expect(screen.getByTestId('ops-agent-composer')).toBeDisabled();
      expect(screen.getByTestId('ops-agent-send')).toBeDisabled();
      expect(screen.queryByTestId('ops-agent-empty')).toBeNull();
      expect(mockSendMessage).not.toHaveBeenCalled();
    });

    it('cap reached from a chat response (429 OPS_AGENT_CAP_REACHED): composer disabled', async () => {
      chatState = {
        status: 'error',
        error: new Error(JSON.stringify({ code: 'OPS_AGENT_CAP_REACHED', error: 'cap' })),
        messages: [{ id: 'u', role: 'user', parts: [{ type: 'text', text: 'Q' }] }],
      };
      await open();
      expect(screen.getByTestId('ops-agent-cap-reached')).toBeInTheDocument();
      expect(screen.getByTestId('ops-agent-composer')).toBeDisabled();
      expect(screen.getByTestId('ops-agent-send')).toBeDisabled();
    });
  });
});
