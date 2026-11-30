'use client';

import { useMemo } from 'react';
import type { Components, Options } from 'react-markdown';
import Markdown from 'react-markdown';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { MentionChip } from '@/components/ops-agent/MentionChip';
import { parseMentionTokens, type MentionToken } from '@/lib/ops-agent/mention-tokens';

const UNSAFE_SCHEME = /^(javascript|data|vbscript|file|blob):/i;

export function isInternalHref(href: string): boolean {
  return href.startsWith('/') && !href.startsWith('//');
}

/** Allow only same-origin paths and http(s) URLs. Everything else is dropped. */
export function sanitizeHref(href: string | undefined): string | undefined {
  if (!href) return undefined;
  const trimmed = href.trim();
  if (!trimmed || UNSAFE_SCHEME.test(trimmed)) return undefined;
  if (isInternalHref(trimmed)) {
    if (trimmed.includes('://') || trimmed.includes('\\')) return undefined;
    return trimmed;
  }
  try {
    const url = new URL(trimmed);
    if (url.protocol === 'http:' || url.protocol === 'https:') return trimmed;
  } catch {
    return undefined;
  }
  return undefined;
}

function MarkdownLink({ href, children }: { href?: string; children?: React.ReactNode }) {
  const safe = sanitizeHref(href);
  if (!safe) return <span>{children}</span>;
  const className = 'rounded-sm font-medium text-foreground underline underline-offset-2 hover:text-primary outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40';
  if (isInternalHref(safe)) {
    return (
      <Link href={safe} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <a href={safe} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
    </a>
  );
}

// KAN-217: mention tokens are swapped for private-use placeholders BEFORE Markdown parsing, so
// `@[Name](user:<uuid>)` is never parsed as a link and `user:` never reaches `sanitizeHref`.
const PLACEHOLDER_OPEN = '\uE000';
const PLACEHOLDER_CLOSE = '\uE001';
const PLACEHOLDER_RE = /\uE000(\d+)\uE001/g;

function withMentionPlaceholders(text: string): { source: string; mentions: MentionToken[] } {
  const mentions = parseMentionTokens(text);
  if (mentions.length === 0) return { source: text, mentions };
  let source = '';
  let cursor = 0;
  mentions.forEach((token, index) => {
    source += text.slice(cursor, token.start) + PLACEHOLDER_OPEN + index + PLACEHOLDER_CLOSE;
    cursor = token.end;
  });
  return { source: source + text.slice(cursor), mentions };
}

type MdastNode = {
  type: string;
  value?: string;
  url?: string;
  title?: string | null;
  alt?: string | null;
  children?: MdastNode[];
  data?: Record<string, unknown>;
};

/** Remark plugin: placeholders in text become chip nodes; elsewhere (code, urls) they are restored. */
function remarkMentionChips({ mentions }: { mentions: MentionToken[] }) {
  const restore = (value: string) =>
    value.replace(PLACEHOLDER_RE, (_, index: string) => mentions[Number(index)]?.raw ?? '');

  const visit = (node: MdastNode) => {
    for (const key of ['url', 'title', 'alt'] as const) {
      const current = node[key];
      if (typeof current === 'string') node[key] = restore(current);
    }
    if (node.type !== 'text' && typeof node.value === 'string') node.value = restore(node.value);
    if (!node.children) return;

    const next: MdastNode[] = [];
    for (const child of node.children) {
      if (child.type !== 'text' || typeof child.value !== 'string' || !child.value.includes(PLACEHOLDER_OPEN)) {
        visit(child);
        next.push(child);
        continue;
      }
      let cursor = 0;
      for (const match of child.value.matchAll(PLACEHOLDER_RE)) {
        const token = mentions[Number(match[1])];
        const at = match.index ?? 0;
        if (at > cursor) next.push({ type: 'text', value: child.value.slice(cursor, at) });
        if (token) {
          next.push({
            type: 'mention',
            data: {
              hName: 'span',
              hProperties: { dataOpsMentionId: token.userId, dataOpsMentionName: token.displayName },
            },
          });
        }
        cursor = at + match[0].length;
      }
      if (cursor < child.value.length) next.push({ type: 'text', value: child.value.slice(cursor) });
    }
    node.children = next;
  };

  return (tree: MdastNode) => visit(tree);
}

const components: Components = {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- `node` must not reach the DOM
  span: ({ node: _node, children, ...props }) => {
    const rest = props as Record<string, unknown>;
    const userId = rest['data-ops-mention-id'];
    const name = rest['data-ops-mention-name'];
    if (typeof userId === 'string' && typeof name === 'string') {
      return <MentionChip displayName={name} userId={userId} />;
    }
    return <span {...props}>{children}</span>;
  },
  p: ({ children }) => <p className="mb-2 last:mb-0 leading-snug">{children}</p>,
  strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  ul: ({ children }) => <ul className="my-1 ml-4 list-disc space-y-0.5">{children}</ul>,
  ol: ({ children }) => <ol className="my-1 ml-4 list-decimal space-y-0.5">{children}</ol>,
  li: ({ children }) => <li className="leading-snug">{children}</li>,
  a: ({ href, children }) => <MarkdownLink href={href}>{children}</MarkdownLink>,
  h1: ({ children }) => <p className="mb-2 font-semibold leading-snug">{children}</p>,
  h2: ({ children }) => <p className="mb-2 font-semibold leading-snug">{children}</p>,
  h3: ({ children }) => <p className="mb-1 font-semibold leading-snug">{children}</p>,
  code: ({ children }) => (
    <code className="rounded bg-background/80 px-1 py-0.5 text-[0.9em]">{children}</code>
  ),
  pre: ({ children }) => (
    <pre className="my-2 overflow-x-auto rounded bg-background/80 p-2 text-[0.9em]">{children}</pre>
  ),
  blockquote: ({ children }) => (
    <blockquote className="my-2 border-l-2 border-border pl-2 text-muted-foreground">{children}</blockquote>
  ),
  // The assistant should not render images from model output.
  img: () => null,
};

/**
 * Safe Markdown for assistant replies. No raw HTML (`rehype-raw` is not used).
 * Links are limited to internal paths and http(s); external links open in a new tab with rel=noopener.
 * Mention tokens (`@[Name](user:<uuid>)`) render as non-clickable chips; `user:` is never an href.
 */
export function OpsAgentMarkdown({ text, className }: { text: string; className?: string }) {
  const { source, mentions } = useMemo(() => withMentionPlaceholders(text), [text]);
  const remarkPlugins = useMemo(
    () => [[remarkMentionChips, { mentions }]] as unknown as NonNullable<Options['remarkPlugins']>,
    [mentions],
  );
  return (
    <div className={cn('text-sm text-foreground break-words', className)} data-testid="ops-agent-markdown">
      <Markdown
        skipHtml
        remarkPlugins={remarkPlugins}
        urlTransform={(url) => sanitizeHref(url) ?? ''}
        components={components}
      >
        {source}
      </Markdown>
    </div>
  );
}
