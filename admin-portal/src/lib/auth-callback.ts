/**
 * Shared helpers for Supabase Auth email links (KAN-278).
 * OpenSpec: openspec/changes/kan-278-reset-password/specs/auth-email-callback/spec.md
 *
 * Pure functions only, so the client page and the server route route the same way.
 * Never log the values these functions read: they include access tokens and token hashes.
 */

export type AuthLocale = 'en' | 'es';

export const AUTH_LOCALES: readonly AuthLocale[] = ['en', 'es'];
export const DEFAULT_AUTH_LOCALE: AuthLocale = 'es';

/** Link types Supabase puts in `type`. */
export type EmailLinkType = 'recovery' | 'signup' | 'email' | 'magiclink' | 'invite' | 'email_change';

const SIGNUP_LIKE = new Set(['signup', 'email', 'magiclink', 'invite']);

export interface FragmentParams {
  accessToken: string | null;
  refreshToken: string | null;
  type: string | null;
  error: string | null;
  errorCode: string | null;
}

/** Parse `#access_token=…&refresh_token=…&type=…` or `#error=…&error_code=…`. */
export function parseAuthFragment(hash: string): FragmentParams {
  const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
  return {
    accessToken: params.get('access_token'),
    refreshToken: params.get('refresh_token'),
    type: params.get('type'),
    error: params.get('error'),
    errorCode: params.get('error_code'),
  };
}

/** True when a fragment carries a session or an auth error that the callback must handle. */
export function fragmentNeedsCallback(hash: string): boolean {
  const f = parseAuthFragment(hash);
  return Boolean(f.accessToken || f.error || f.errorCode);
}

export function isAuthLocale(value: string | null | undefined): value is AuthLocale {
  return value === 'en' || value === 'es';
}

/** Locale from the link, else the NEXT_LOCALE cookie, else the default (`es`). */
export function resolveAuthLocale(
  fromLink: string | null | undefined,
  fromCookie?: string | null,
): AuthLocale {
  if (isAuthLocale(fromLink)) return fromLink;
  if (isAuthLocale(fromCookie)) return fromCookie;
  return DEFAULT_AUTH_LOCALE;
}

/** Same-site path only; anything else falls back to `/{locale}`. */
export function sanitizeNextPath(nextParam: string | null | undefined, locale: AuthLocale): string {
  const fallback = `/${locale}`;
  if (!nextParam) return fallback;
  if (!nextParam.startsWith('/')) return fallback;
  if (nextParam.startsWith('//') || nextParam.startsWith('/\\')) return fallback;
  return nextParam;
}

/** Where to go once a session exists. */
export function destinationForType(
  type: string | null | undefined,
  locale: AuthLocale,
  nextParam?: string | null,
): string {
  if (type === 'recovery') return `/${locale}/auth/reset-password`;
  if (type && SIGNUP_LIKE.has(type)) return `/${locale}/onboarding`;
  return sanitizeNextPath(nextParam, locale);
}

/** Where to go when the link is expired, used or invalid. */
export function expiredDestinationForType(type: string | null | undefined, locale: AuthLocale): string {
  if (type === 'recovery') return `/${locale}/auth/reset-password?error=link_expired`;
  return `/${locale}/auth/login?error=link_expired`;
}

/** Redirect target for the recovery email. */
export function recoveryRedirectTo(origin: string, locale: AuthLocale): string {
  return `${origin}/${locale}/auth/callback?type=recovery&locale=${locale}`;
}
