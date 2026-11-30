'use client';

import { Loader2 } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';
import { mentionInitials } from '@/lib/ops-agent/mention-tokens';
import type { MentionOption } from '@/components/ops-agent/mention-composer';

export type MentionLookupStatus = 'loading' | 'ready' | 'error';

type Translate = (key: string) => string;

const KNOWN_ROLES = new Set(['owner', 'admin', 'operations', 'technician']);

export function mentionRoleLabel(t: Translate, role: string): string {
  return KNOWN_ROLES.has(role) ? t(`opsAgentMention_role_${role}`) : role;
}

export function mentionOptionId(listboxId: string, index: number): string {
  return `${listboxId}-option-${index}`;
}

/** Only http(s) avatars are used as an image; storage paths fall back to initials. */
function imageSrc(avatarUrl: string | null): string | undefined {
  return avatarUrl && /^https?:\/\//i.test(avatarUrl) ? avatarUrl : undefined;
}

/**
 * Inline mention listbox shown ABOVE the composer (KAN-217). Not the Command dialog: it is the
 * popup of a combobox that lives on the composer textarea. Rows are `role="option"`; the
 * textarea keeps DOM focus and points at the active row with `aria-activedescendant`.
 */
export function MentionListbox({
  id,
  options,
  status,
  activeIndex,
  t,
  onSelect,
  onHover,
}: {
  id: string;
  options: MentionOption[];
  status: MentionLookupStatus;
  activeIndex: number;
  t: Translate;
  onSelect: (option: MentionOption) => void;
  onHover: (index: number) => void;
}) {
  const showEmpty = status === 'ready' && options.length === 0;
  return (
    <div
      data-testid="mention-popup"
      className="absolute inset-x-3 bottom-full z-10 mb-1 flex max-h-[40dvh] flex-col overflow-hidden rounded-md border border-border bg-popover text-popover-foreground shadow-md"
    >
      {status === 'loading' && (
        <p
          role="status"
          data-testid="mention-loading"
          className="flex items-center gap-2 px-3 py-2 text-sm text-muted-foreground"
        >
          <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          <span>{t('opsAgentMention_loading')}</span>
        </p>
      )}
      {status === 'error' && (
        <p role="status" data-testid="mention-error" className="px-3 py-2 text-sm text-destructive">
          {t('opsAgentMention_error')}
        </p>
      )}
      {showEmpty && (
        <p role="status" data-testid="mention-empty" className="px-3 py-2 text-sm text-muted-foreground">
          {t('opsAgentMention_empty')}
        </p>
      )}
      <ul
        id={id}
        role="listbox"
        aria-label={t('opsAgentMention_listLabel')}
        hidden={options.length === 0}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-1"
      >
        {options.map((option, index) => {
          const active = index === activeIndex;
          return (
            <li
              key={option.userId}
              id={mentionOptionId(id, index)}
              role="option"
              aria-selected={active}
              data-testid="mention-option"
              data-user-id={option.userId}
              // Keep focus in the textarea while picking with the pointer.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onSelect(option)}
              onMouseMove={() => {
                if (!active) onHover(index);
              }}
              className={cn(
                'flex min-h-11 cursor-pointer touch-manipulation items-center gap-2 px-3 py-1.5 text-sm',
                active && 'bg-accent text-accent-foreground ring-2 ring-inset ring-ring/60',
                !option.isActive && 'text-muted-foreground',
              )}
            >
              <Avatar className={cn('size-8', !option.isActive && 'opacity-60')}>
                <AvatarImage src={imageSrc(option.avatarUrl)} alt="" />
                <AvatarFallback className="text-xs font-medium">{mentionInitials(option.displayName)}</AvatarFallback>
              </Avatar>
              <span className="min-w-0 flex-1">
                <span className={cn('block truncate font-medium', option.isActive && 'text-foreground')}>
                  {option.displayName}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {mentionRoleLabel(t, option.role)}
                  {!option.isActive && (
                    <>
                      {' · '}
                      <span data-testid="mention-inactive">{t('opsAgentMention_inactive')}</span>
                    </>
                  )}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
