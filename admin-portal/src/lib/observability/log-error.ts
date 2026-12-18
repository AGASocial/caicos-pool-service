import * as Sentry from '@sentry/nextjs';
import { isSentryEnabled } from './sentry-config';

function findError(args: unknown[]): Error | undefined {
  for (const arg of args) {
    if (arg instanceof Error) return arg;
  }
  return undefined;
}

/**
 * Dual-write logger for critical paths (KAN-293 / ADR-006).
 * Always writes to console; captures to Sentry when DSN is configured.
 * Never throws — Sentry is a no-op when unset.
 */
export function logError(message?: unknown, ...optionalParams: unknown[]): void {
  if (optionalParams.length > 0) {
    console.error(message, ...optionalParams);
  } else if (message !== undefined) {
    console.error(message);
  } else {
    console.error();
  }

  if (!isSentryEnabled()) return;

  try {
    const args = message === undefined ? optionalParams : [message, ...optionalParams];
    const err = findError(args);
    const text =
      typeof message === 'string'
        ? message
        : message instanceof Error
          ? message.message
          : String(message ?? 'error');

    if (err) {
      Sentry.captureException(err, {
        extra: { logMessage: text, args: optionalParams.map(summarizeArg) },
      });
    } else {
      Sentry.captureMessage(text, {
        level: 'error',
        extra: { args: optionalParams.map(summarizeArg) },
      });
    }
  } catch {
    // Never break the request path because of observability.
  }
}

function summarizeArg(value: unknown): unknown {
  if (value instanceof Error) {
    return { name: value.name, message: value.message };
  }
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (value == null) return value;
  try {
    return JSON.stringify(value).slice(0, 500);
  } catch {
    return '[unserializable]';
  }
}

/** Set Sentry user/tags with ids only (ADR-005). */
export function setObservabilityUser(input: {
  id: string;
  companyId?: string | null;
  role?: string | null;
}): void {
  if (!isSentryEnabled()) return;
  try {
    Sentry.setUser({ id: input.id });
    if (input.companyId) Sentry.setTag('company_id', input.companyId);
    if (input.role) Sentry.setTag('role', input.role);
  } catch {
    // no-op
  }
}

export function clearObservabilityUser(): void {
  if (!isSentryEnabled()) return;
  try {
    Sentry.setUser(null);
  } catch {
    // no-op
  }
}
