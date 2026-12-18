import type { ErrorEvent } from '@sentry/core';
import { scrubSentryEvent } from './scrub';

/** Shared production-safe Sentry options (KAN-293 / ADR-002). */
export function getSentryDsn(): string | undefined {
  const dsn =
    process.env.NEXT_PUBLIC_SENTRY_DSN?.trim() ||
    process.env.SENTRY_DSN?.trim() ||
    '';
  return dsn.length > 0 ? dsn : undefined;
}

export function isSentryEnabled(): boolean {
  return Boolean(getSentryDsn());
}

export function getSentryEnvironment(): string {
  const vercelEnv = process.env.VERCEL_ENV;
  if (vercelEnv === 'production') return 'production';
  if (vercelEnv === 'preview') return 'preview';
  if (vercelEnv === 'development') return 'develop';
  return process.env.NODE_ENV === 'production' ? 'production' : 'develop';
}

export function getSentryRelease(): string | undefined {
  return (
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.GITHUB_SHA ||
    process.env.SENTRY_RELEASE ||
    undefined
  );
}

export const SENTRY_IGNORE_ERRORS = [
  'ResizeObserver loop limit exceeded',
  'ResizeObserver loop completed with undelivered notifications',
  'AbortError',
  /NetworkError/i,
  /Load failed/i,
];

export function getSharedSentryOptions() {
  const dsn = getSentryDsn();
  return {
    dsn,
    enabled: Boolean(dsn),
    environment: getSentryEnvironment(),
    release: getSentryRelease(),
    tracesSampleRate: 0 as const,
    profilesSampleRate: 0 as const,
    replaysSessionSampleRate: 0 as const,
    replaysOnErrorSampleRate: 0 as const,
    sendDefaultPii: false as const,
    ignoreErrors: SENTRY_IGNORE_ERRORS,
    beforeSend(event: ErrorEvent): ErrorEvent | null {
      if (!dsn) return null;
      return scrubSentryEvent(event as unknown as Parameters<typeof scrubSentryEvent>[0]) as unknown as ErrorEvent;
    },
  };
}
