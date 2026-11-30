import { cn } from '@/lib/utils';
import { cleanMentionName, mentionInitials, splitMentionSegments } from '@/lib/ops-agent/mention-tokens';

/**
 * Compact `@Name` chip (KAN-217). Display only: not a link and not clickable in this phase
 * (there is no profile page to open), so a mention can never navigate or notify anyone.
 */
export function MentionChip({
  displayName,
  userId,
  className,
}: {
  displayName: string;
  userId?: string;
  className?: string;
}) {
  const name = cleanMentionName(displayName);
  return (
    <span
      data-testid="mention-chip"
      data-user-id={userId}
      className={cn(
        'inline-flex max-w-full items-center gap-1 rounded-full border border-border bg-background px-1.5 py-0.5 align-baseline text-xs font-medium leading-none text-foreground',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-muted text-[9px] font-semibold text-muted-foreground"
      >
        {mentionInitials(name)}
      </span>
      <span className="min-w-0 truncate">@{name}</span>
    </span>
  );
}

/** Plain text with mention tokens rendered as chips (user bubbles). Raw tokens are never shown. */
export function MentionText({ text }: { text: string }) {
  return (
    <>
      {splitMentionSegments(text).map((segment, index) =>
        segment.type === 'text' ? (
          <span key={index}>{segment.text}</span>
        ) : (
          <MentionChip key={index} displayName={segment.displayName} userId={segment.userId} />
        ),
      )}
    </>
  );
}
