'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import { useTranslations } from 'next-intl';
import { Loader2, Send, Sparkles, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { OpsAgentMarkdown } from '@/components/ops-agent/OpsAgentMarkdown';
import { MentionChip, MentionText } from '@/components/ops-agent/MentionChip';
import {
  MentionListbox,
  mentionOptionId,
  type MentionLookupStatus,
} from '@/components/ops-agent/MentionListbox';
import {
  findMentionTrigger,
  insertMention,
  parseMentionOptions,
  reconcileMentions,
  removeMentionAt,
  serializeComposer,
  type ComposerMention,
  type MentionOption,
  type SentMention,
} from '@/components/ops-agent/mention-composer';
import {
  classifyOpsAgentError,
  OPS_AGENT_ERROR_MESSAGE_KEY,
} from '@/components/ops-agent/ops-agent-errors';

/** Debounce for the mentions search (spec: ~150-200 ms). */
const MENTION_SEARCH_DEBOUNCE_MS = 175;

type MentionLookup = { query: string; status: 'ready' | 'error'; options: MentionOption[] };

/** Local calendar date (YYYY-MM-DD), so "today" is the user's day, not the server's. */
function localDate(): string {
  const d = new Date();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}

function newConversationId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : '00000000-0000-4000-8000-000000000000'.replace(/0/g, () => ((Math.random() * 16) | 0).toString(16));
}

/**
 * Header button + Cmd/Ctrl-K + right-hand Sheet with the chat. Mounted only when the assistant
 * is enabled for this user, so the shortcut is inert otherwise. The chat state lives here (not
 * in the Sheet) so reopening restores the current conversation.
 */
export default function OpsAgentAssistant({
  capReached,
  onRefreshStatus,
}: {
  capReached: boolean;
  onRefreshStatus: () => Promise<void>;
}) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const [topOffset, setTopOffset] = useState(0);
  const [input, setInput] = useState('');
  const [mentions, setMentions] = useState<ComposerMention[]>([]);
  const [caret, setCaret] = useState(0);
  // Start index of a `@query` the user dismissed with Escape; the list stays closed for it.
  const [dismissedStart, setDismissedStart] = useState<number | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [lookup, setLookup] = useState<MentionLookup | null>(null);
  const [conversationId] = useState(newConversationId);
  const listboxId = useId();
  const pendingCaretRef = useRef<number | null>(null);
  // Mentions picked for the message being sent; read by the transport at request time.
  const sentMentionsRef = useRef<SentMention[]>([]);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: '/api/ops-agent/chat',
        prepareSendMessagesRequest: ({ messages }) => ({
          body: { messages, conversationId, localDate: localDate(), mentions: sentMentionsRef.current },
        }),
      }),
    [conversationId],
  );

  const { messages, sendMessage, status, error } = useChat({ id: conversationId, transport });

  const errorKind = classifyOpsAgentError(error);
  const inFlight = status === 'submitted' || status === 'streaming';
  const isCapReached = capReached || errorKind === 'capReached';
  const canSend = !inFlight && !isCapReached && input.trim().length > 0;

  const banner = isCapReached ? 'capReached' : errorKind;

  // Mention combobox state. Never opens while the composer is disabled (cap reached).
  const trigger = useMemo(
    () => (isCapReached ? null : findMentionTrigger(input, caret, mentions)),
    [isCapReached, input, caret, mentions],
  );
  const listOpen = trigger !== null && dismissedStart !== trigger.start;
  const mentionQuery = listOpen ? trigger.query : null;
  const freshLookup = lookup && lookup.query === mentionQuery ? lookup : null;
  const mentionOptions = freshLookup?.status === 'ready' ? freshLookup.options : [];
  const lookupStatus: MentionLookupStatus = freshLookup ? freshLookup.status : 'loading';
  const highlighted = Math.min(activeIndex, Math.max(mentionOptions.length - 1, 0));
  const hasOptions = mentionOptions.length > 0;
  const listOpenRef = useRef(false);
  useEffect(() => {
    listOpenRef.current = listOpen;
  }, [listOpen]);

  useEffect(() => {
    if (mentionQuery === null) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/ops-agent/mentions?q=${encodeURIComponent(mentionQuery)}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(String(response.status));
        const options = parseMentionOptions(await response.json());
        if (!controller.signal.aborted) setLookup({ query: mentionQuery, status: 'ready', options });
      } catch {
        if (!controller.signal.aborted) setLookup({ query: mentionQuery, status: 'error', options: [] });
      }
    }, MENTION_SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [mentionQuery]);

  useEffect(() => {
    const position = pendingCaretRef.current;
    if (position === null) return;
    pendingCaretRef.current = null;
    composerRef.current?.setSelectionRange(position, position);
  }, [input]);

  const lastMessage = messages[messages.length - 1];
  const assistantHasText =
    lastMessage?.role === 'assistant' &&
    lastMessage.parts.some((part) => part.type === 'text' && part.text.length > 0);
  const showPending = inFlight && !assistantHasText;

  const toggle = useCallback(() => {
    setOpen((current) => {
      const next = !current;
      if (next) {
        // Sit below the sticky header so the header button stays reachable to close again.
        const header = triggerRef.current?.closest('[data-app-header]');
        setTopOffset(header ? Math.round(header.getBoundingClientRect().bottom) : 0);
        void onRefreshStatus();
      }
      return next;
    });
  }, [onRefreshStatus]);

  // Cmd+K or Ctrl+K (spec: Cmd on macOS, Ctrl on Windows/Linux). Accept either so the
  // shortcut works when platform detection is wrong (e.g. headless). The modifier means
  // no character is typed, so it also works while an input has focus.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.altKey || event.shiftKey) return;
      const hasModifier = (event.metaKey && !event.ctrlKey) || (event.ctrlKey && !event.metaKey);
      if (!hasModifier) return;
      if (event.key.toLowerCase() !== 'k' && event.code !== 'KeyK') return;
      event.preventDefault();
      toggle();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [toggle]);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [messages, status, error]);

  const submit = useCallback(() => {
    if (!input.trim() || inFlight || isCapReached) return;
    // Tokens go in place in the text; the structured array rides along on the request body.
    const { text, mentions: picked } = serializeComposer(input, mentions);
    if (!text) return;
    sentMentionsRef.current = picked;
    setInput('');
    setMentions([]);
    setCaret(0);
    setDismissedStart(null);
    setActiveIndex(0);
    void sendMessage({ text });
  }, [input, mentions, inFlight, isCapReached, sendMessage]);

  const selectMention = useCallback(
    (option: MentionOption) => {
      if (!trigger) return;
      const result = insertMention(input, trigger, caret, option, mentions);
      pendingCaretRef.current = result.caret;
      setInput(result.text);
      setMentions(result.mentions);
      setCaret(result.caret);
      setDismissedStart(null);
      setActiveIndex(0);
      composerRef.current?.focus();
    },
    [trigger, input, caret, mentions],
  );

  const onComposerChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    const next = event.target.value;
    const nextCaret = event.target.selectionStart ?? next.length;
    const nextMentions = reconcileMentions(input, next, mentions);
    setInput(next);
    setMentions(nextMentions);
    setCaret(nextCaret);
    setActiveIndex(0);
    if (!findMentionTrigger(next, nextCaret, nextMentions)) setDismissedStart(null);
  };

  const onComposerKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const composing = event.nativeEvent.isComposing;

    if (listOpen && !composing) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (hasOptions) {
          const step = event.key === 'ArrowDown' ? 1 : -1;
          setActiveIndex((highlighted + step + mentionOptions.length) % mentionOptions.length);
        }
        return;
      }
      if (event.key === 'Escape') {
        // The Sheet's own Escape handling is suppressed while the list is open (see onEscapeKeyDown).
        event.preventDefault();
        setDismissedStart(trigger.start);
        return;
      }
      if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Tab') {
        if (hasOptions) {
          event.preventDefault();
          selectMention(mentionOptions[highlighted]);
          return;
        }
        // Nothing to pick yet: never send a half-written request with the list open, but let
        // Tab move focus on (no keyboard trap).
        if (event.key === 'Enter') {
          event.preventDefault();
          return;
        }
      }
    }

    if ((event.key === 'Backspace' || event.key === 'Delete') && !composing) {
      const target = event.currentTarget;
      if (target.selectionStart === target.selectionEnd) {
        const removed = removeMentionAt(input, mentions, target.selectionStart ?? 0, event.key);
        if (removed) {
          event.preventDefault();
          pendingCaretRef.current = removed.caret;
          setInput(removed.text);
          setMentions(removed.mentions);
          setCaret(removed.caret);
          setDismissedStart(null);
          return;
        }
      }
    }

    if (event.key === 'Enter' && !event.shiftKey && !composing) {
      event.preventDefault();
      submit();
    }
  };

  const empty = messages.length === 0 && !error;

  return (
    <>
      <div className="py-2">
        <Button
          ref={triggerRef}
          type="button"
          variant="outline"
          size="sm"
          data-ops-agent-trigger=""
          aria-label={t('opsAgent_buttonAria')}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={toggle}
        >
          <Sparkles className="size-4" aria-hidden="true" />
          <span>{t('opsAgent_button')}</span>
          <kbd className="ml-1 hidden rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] font-medium leading-none text-muted-foreground sm:inline">
            {t('opsAgent_shortcutHint')}
          </kbd>
        </Button>
      </div>

      <Sheet open={open} onOpenChange={setOpen} modal={false}>
        <SheetContent
          side="right"
          showCloseButton={false}
          showOverlay={false}
          aria-describedby={undefined}
          style={{ top: topOffset }}
          className="h-auto w-full gap-0 border-border p-0 sm:max-w-md"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            composerRef.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            triggerRef.current?.focus();
          }}
          // The page behind stays usable; the Sheet closes only via X, Escape, the header
          // button, or the shortcut.
          onInteractOutside={(event) => event.preventDefault()}
          // First Escape closes the mention list only; a second one closes the Sheet.
          onEscapeKeyDown={(event) => {
            if (listOpenRef.current) event.preventDefault();
          }}
        >
          <SheetHeader className="flex-row items-center justify-between gap-2 border-b border-border px-4 py-3">
            <SheetTitle className="text-base">{t('opsAgent_title')}</SheetTitle>
            <SheetClose asChild>
              <Button type="button" variant="ghost" size="icon" aria-label={t('opsAgent_close')}>
                <X className="size-4" aria-hidden="true" />
              </Button>
            </SheetClose>
          </SheetHeader>

          <div
            role="log"
            aria-live="polite"
            aria-label={t('opsAgent_title')}
            data-testid="ops-agent-transcript"
            className="flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-4"
          >
            {empty && !isCapReached && (
              <div data-testid="ops-agent-empty" className="space-y-1 pt-2">
                <p className="text-sm font-medium text-foreground">{t('opsAgent_emptyTitle')}</p>
                <p className="text-sm text-muted-foreground break-words">{t('opsAgent_emptyBody')}</p>
              </div>
            )}

            {messages.map((message) => {
              const text = message.parts
                .map((part) => (part.type === 'text' ? part.text : ''))
                .join('');
              if (!text) return null;
              const isUser = message.role === 'user';
              return (
                <div
                  key={message.id}
                  data-testid={isUser ? 'ops-agent-user-message' : 'ops-agent-assistant-message'}
                  className={cn('flex', isUser ? 'justify-end' : 'justify-start')}
                >
                  <div
                    className={cn(
                      'max-w-[85%] break-words rounded-lg px-3 py-2 text-sm',
                      isUser
                        ? 'whitespace-pre-wrap bg-primary text-primary-foreground'
                        : 'bg-muted text-foreground',
                    )}
                  >
                    {isUser ? <MentionText text={text} /> : <OpsAgentMarkdown text={text} />}
                  </div>
                </div>
              );
            })}

            {showPending && (
              <div
                data-testid="ops-agent-pending"
                className="flex items-center gap-2 text-sm text-muted-foreground"
              >
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                <span>{t('opsAgent_loading')}</span>
              </div>
            )}

            {banner && (
              <p
                role={isCapReached ? 'status' : 'alert'}
                data-testid={isCapReached ? 'ops-agent-cap-reached' : 'ops-agent-error'}
                className={cn(
                  'rounded-lg border px-3 py-2 text-sm',
                  isCapReached
                    ? 'border-border bg-muted text-foreground'
                    : 'border-destructive/40 bg-destructive/10 text-destructive',
                )}
              >
                {t(OPS_AGENT_ERROR_MESSAGE_KEY[banner])}
              </p>
            )}
            <div ref={endRef} />
          </div>

          <form
            className="relative border-t border-border bg-background p-3"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            {listOpen && (
              <MentionListbox
                id={listboxId}
                options={mentionOptions}
                status={lookupStatus}
                activeIndex={highlighted}
                t={t}
                onSelect={selectMention}
                onHover={setActiveIndex}
              />
            )}
            {mentions.length > 0 && (
              <div data-testid="ops-agent-composer-chips" className="mb-2 flex flex-wrap gap-1">
                {mentions.map((mention) => (
                  <MentionChip key={`${mention.userId}-${mention.start}`} displayName={mention.displayName} userId={mention.userId} />
                ))}
              </div>
            )}
            <div className="flex items-end gap-2">
              <Textarea
                ref={composerRef}
                data-testid="ops-agent-composer"
                rows={2}
                value={input}
                disabled={isCapReached}
                name="ops-agent-question"
                autoComplete="off"
                placeholder={t('opsAgent_placeholder')}
                aria-label={t('opsAgent_placeholder')}
                {...(listOpen
                  ? {
                      role: 'combobox',
                      'aria-autocomplete': 'list' as const,
                      'aria-haspopup': 'listbox' as const,
                      'aria-expanded': true,
                      'aria-controls': listboxId,
                      'aria-activedescendant': hasOptions ? mentionOptionId(listboxId, highlighted) : undefined,
                    }
                  : {})}
                className="min-h-[44px] flex-1 resize-none"
                onChange={onComposerChange}
                onSelect={(event) => setCaret(event.currentTarget.selectionStart ?? 0)}
                onBlur={() => {
                  if (trigger) setDismissedStart(trigger.start);
                }}
                onKeyDown={onComposerKeyDown}
              />
              <Button type="submit" disabled={!canSend} data-testid="ops-agent-send">
                <Send className="size-4" aria-hidden="true" />
                <span>{t('opsAgent_send')}</span>
              </Button>
            </div>
          </form>
        </SheetContent>
      </Sheet>
    </>
  );
}
