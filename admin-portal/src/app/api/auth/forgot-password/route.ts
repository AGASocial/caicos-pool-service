import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createRouteClient } from '@/lib/supabase-server';
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit';
import { recoveryRedirectTo, resolveAuthLocale } from '@/lib/auth-callback';
import { logError } from '@/lib/observability/log-error';

const bodySchema = z.object({
  email: z.string().trim().email().max(254),
  locale: z.string().optional(),
});

function getAppOrigin(request: NextRequest): string {
  const origin = request.headers.get('origin');
  if (origin) return origin;
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  const proto = request.headers.get('x-forwarded-proto') ?? 'https';
  if (!host) throw new Error('Cannot resolve host for auth redirect');
  return `${proto}://${host}`;
}

/**
 * POST /api/auth/forgot-password (KAN-278)
 * Always answers with the same neutral body for known, unknown and throttled addresses.
 * Only an invalid email (400) or the portal's own IP limit (429) differ.
 */
export async function POST(request: NextRequest) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  const rl = checkRateLimit(`auth:forgot-password:${ip}`, RATE_LIMITS.auth.limit, RATE_LIMITS.auth.windowMs);
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSec);

  let parsed: z.infer<typeof bodySchema>;
  try {
    parsed = bodySchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: 'invalid_email' }, { status: 400 });
  }

  const locale = resolveAuthLocale(parsed.locale, request.cookies.get('NEXT_LOCALE')?.value);

  try {
    const supabase = await createRouteClient();
    const { error } = await supabase.auth.resetPasswordForEmail(parsed.email, {
      redirectTo: recoveryRedirectTo(getAppOrigin(request), locale),
    });
    if (error) {
      // Rate limits and unknown users stay neutral. Log only the code, never the email.
      console.warn('forgot-password: Supabase declined', { code: error.code ?? error.status ?? 'unknown' });
    }
  } catch (err) {
    logError('forgot-password: unexpected error', err instanceof Error ? err.name : 'unknown');
  }

  return NextResponse.json({ ok: true });
}
