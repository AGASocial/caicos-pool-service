import { NextRequest, NextResponse } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { createRouteClient } from '@/lib/supabase-server';
import {
  destinationForType,
  expiredDestinationForType,
  resolveAuthLocale,
} from '@/lib/auth-callback';
import { logError } from '@/lib/observability/log-error';

/**
 * Server side of the shared auth callback (KAN-278).
 * Handles `?code=` (OAuth / PKCE) and `?token_hash=&type=` (email links),
 * then routes by link type. Fragments (`#access_token`) are handled by the
 * client page `/[locale]/auth/callback`, because browsers never send them here.
 */
export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get('code');
  const tokenHash = requestUrl.searchParams.get('token_hash');
  const otpType = requestUrl.searchParams.get('type');
  const locale = resolveAuthLocale(
    requestUrl.searchParams.get('locale'),
    request.cookies.get('NEXT_LOCALE')?.value,
  );
  const nextParam = requestUrl.searchParams.get('next');
  const redirectTo = (path: string) => NextResponse.redirect(new URL(path, request.url));

  // Supabase sends errors in the query when verification failed on its side.
  if (requestUrl.searchParams.get('error') || requestUrl.searchParams.get('error_code')) {
    return redirectTo(expiredDestinationForType(otpType, locale));
  }

  const supabase = await createRouteClient();

  let failed = false;
  if (code) {
    const result = await supabase.auth.exchangeCodeForSession(code);
    failed = Boolean(result.error);
  } else if (tokenHash && otpType) {
    const result = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: otpType as EmailOtpType,
    });
    failed = Boolean(result.error);
  } else {
    return redirectTo(`/${locale}/auth/login?error=missing_code`);
  }

  if (failed) {
    // Do not log the error object: it can echo the token in its message.
    logError('Auth callback: verification failed', { type: otpType ?? (code ? 'code' : 'unknown') });
    if (otpType) return redirectTo(expiredDestinationForType(otpType, locale));
    return redirectTo(`/${locale}/auth/login?error=auth_callback_failed`);
  }

  return redirectTo(destinationForType(otpType, locale, nextParam));
}
