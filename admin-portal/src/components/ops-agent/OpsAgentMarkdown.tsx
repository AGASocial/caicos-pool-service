'use client';

import type { Components } from 'react-markdown';
import Markdown from 'react-markdown';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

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

const components: Components = {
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
 */
export function OpsAgentMarkdown({ text, className }: { text: string; className?: string }) {
  return (
    <div className={cn('text-sm text-foreground break-words', className)} data-testid="ops-agent-markdown">
      <Markdown
        skipHtml
        urlTransform={(url) => sanitizeHref(url) ?? ''}
        components={components}
      >
        {text}
      </Markdown>
    </div>
  );
}
