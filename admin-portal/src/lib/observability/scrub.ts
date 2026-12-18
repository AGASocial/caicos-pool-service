/**
 * PII scrubbing for Sentry events (KAN-293 / ADR-005).
 * Context allowed: user.id, company_id, role only.
 */

const SENSITIVE_HEADER_KEYS = new Set([
  'authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'x-supabase-auth',
  'stripe-signature',
]);

const SENSITIVE_KEY_PATTERN =
  /^(email|e-?mail|name|full_?name|first_?name|last_?name|address|phone|access_?code|password|token|secret|card|cvc|cvv|pan|payment|ssn|iban)$/i;

const EMAIL_PATTERN = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

export type ScrubbableUser = {
  id?: string | number;
  email?: string;
  username?: string;
  ip_address?: string | null;
  [key: string]: unknown;
};

export function scrubUser(user: ScrubbableUser | null | undefined): { id?: string } | undefined {
  if (!user || typeof user !== 'object') return undefined;
  if (user.id != null && String(user.id).length > 0) {
    return { id: String(user.id) };
  }
  return undefined;
}

function scrubString(value: string): string {
  return value.replace(EMAIL_PATTERN, '[filtered]');
}

function scrubValue(value: unknown, depth = 0): unknown {
  if (depth > 6) return '[truncated]';
  if (value == null) return value;
  if (typeof value === 'string') return scrubString(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.map((item) => scrubValue(item, depth + 1));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key) || SENSITIVE_HEADER_KEYS.has(key.toLowerCase())) {
        out[key] = '[filtered]';
        continue;
      }
      out[key] = scrubValue(nested, depth + 1);
    }
    return out;
  }
  return value;
}

function scrubHeaders(
  headers: Record<string, string> | undefined,
): Record<string, string> | undefined {
  if (!headers) return headers;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (SENSITIVE_HEADER_KEYS.has(key.toLowerCase())) {
      out[key] = '[filtered]';
    } else {
      out[key] = scrubString(String(value));
    }
  }
  return out;
}

/** Shape compatible with Sentry Event (partial). */
export type ScrubbableEvent = {
  user?: ScrubbableUser | null;
  request?: {
    headers?: Record<string, string>;
    data?: unknown;
    cookies?: unknown;
    query_string?: unknown;
    [key: string]: unknown;
  };
  extra?: Record<string, unknown>;
  contexts?: Record<string, unknown>;
  breadcrumbs?: Array<{ data?: Record<string, unknown>; message?: string; [key: string]: unknown }>;
  [key: string]: unknown;
};

/**
 * Strip PII / secrets from a Sentry event before send.
 * Returns null to drop the event (unused in v1; always returns scrubbed event).
 */
export function scrubSentryEvent<T extends ScrubbableEvent>(event: T): T {
  const next = { ...event } as T;

  if (next.user) {
    next.user = scrubUser(next.user) as T['user'];
  }

  if (next.request) {
    const req = { ...next.request };
    req.headers = scrubHeaders(req.headers);
    if ('data' in req) req.data = '[filtered]';
    if ('cookies' in req) req.cookies = '[filtered]';
    if ('query_string' in req) {
      req.query_string = scrubValue(req.query_string);
    }
    next.request = req;
  }

  if (next.extra) {
    next.extra = scrubValue(next.extra) as Record<string, unknown>;
  }

  if (next.contexts) {
    next.contexts = scrubValue(next.contexts) as Record<string, unknown>;
  }

  if (Array.isArray(next.breadcrumbs)) {
    next.breadcrumbs = next.breadcrumbs.map((crumb) => ({
      ...crumb,
      message: typeof crumb.message === 'string' ? scrubString(crumb.message) : crumb.message,
      data: crumb.data ? (scrubValue(crumb.data) as Record<string, unknown>) : crumb.data,
    }));
  }

  return next;
}

export function buildSafeUserContext(input: {
  id: string;
  companyId?: string | null;
  role?: string | null;
}): { user: { id: string }; tags: Record<string, string> } {
  const tags: Record<string, string> = {};
  if (input.companyId) tags.company_id = input.companyId;
  if (input.role) tags.role = input.role;
  return { user: { id: input.id }, tags };
}
