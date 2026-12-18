import { NextRequest, NextResponse } from 'next/server';
import { createRouteClient } from '@/lib/supabase-server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit';
import {
  canAddTechnician,
  ensureSeatForNewTechnician,
} from '@/lib/seat-management';
import { logError } from '@/lib/observability/log-error';

function getAppOrigin(request: NextRequest): string {
  const origin = request.headers.get('origin');
  if (origin) return origin;

  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  const proto = request.headers.get('x-forwarded-proto') ?? 'https';

  if (!host) {
    throw new Error('Cannot resolve host for auth redirect');
  }

  return `${proto}://${host}`;
}

export async function POST(request: NextRequest) {
  try {
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
    const rl = checkRateLimit(`auth:register:${ip}`, RATE_LIMITS.auth.limit, RATE_LIMITS.auth.windowMs);
    if (!rl.allowed) return rateLimitResponse(rl.retryAfterSec);

    let body: Record<string, unknown>;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: 'Invalid request body. Send JSON with email, password, and optionally fullName, locale, invite, companyName.' },
        { status: 400 }
      );
    }
    const { email, password, fullName, locale, invite: inviteCode, companyName } = body;

    if (!email || !password) {
      return NextResponse.json(
        { error: 'Email and password are required' },
        { status: 400 }
      );
    }

    const safeLocale = typeof locale === 'string' && locale ? locale : 'en';
    const origin = getAppOrigin(request);

    const userMetadata: Record<string, string> = {
      full_name: typeof fullName === 'string' ? fullName : '',
    };

    const hasInviteCode = inviteCode && typeof inviteCode === 'string' && inviteCode.trim();
    // Company signup → plan picker; invite join → locale home (not onboarding).
    // PKCE confirm uses `next` when `type` is absent (KAN-280).
    const postConfirmPath = hasInviteCode
      ? `/${safeLocale}`
      : `/${safeLocale}/onboarding`;
    const emailRedirectTo = `${origin}/api/auth/callback?next=${encodeURIComponent(postConfirmPath)}`;

    if (hasInviteCode) {
      const code = inviteCode.trim();
      const { data: invite, error: inviteError } = await supabaseAdmin
        .from('cadenza_invite_codes')
        .select('company_id, role')
        .eq('code', code)
        .is('used_at', null)
        .gt('expires_at', new Date().toISOString())
        .single();

      if (inviteError || !invite) {
        if (inviteError) {
          logError('Invite code lookup failed:', inviteError.code, inviteError.message);
        }
        return NextResponse.json(
          { error: 'Invalid or expired invite code. Ask your admin for a new link.' },
          { status: 400 }
        );
      }

      const companyId = invite.company_id != null ? String(invite.company_id) : '';
      const role = (invite.role === 'admin' || invite.role === 'operations') ? invite.role : 'technician';
      if (!companyId || !/^[0-9a-f-]{36}$/i.test(companyId)) {
        logError('Invite code has invalid company_id:', invite.company_id);
        return NextResponse.json(
          { error: 'Invalid invite configuration. Ask your admin for a new link.' },
          { status: 400 }
        );
      }

      userMetadata.company_id = companyId;
      userMetadata.role = role;

      // Free/flat hard cap before creating the auth user (technician invites only)
      if (role === 'technician') {
        const { data: owner } = await supabaseAdmin
          .from('cadenza_profiles')
          .select('id')
          .eq('company_id', companyId)
          .eq('role', 'owner')
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle();

        if (owner?.id) {
          const gate = await canAddTechnician(supabaseAdmin as never, owner.id as string);
          if (!gate.canAdd && !gate.willIncreaseSeat) {
            return NextResponse.json(
              {
                error: gate.reason ?? 'Technician limit reached for your plan.',
                code: gate.code ?? 'TECHNICIAN_LIMIT_REACHED',
                max: gate.max,
              },
              { status: 403 }
            );
          }
        }
      }
    } else if (typeof companyName === 'string' && companyName.trim()) {
      userMetadata.company_name = companyName.trim();
    } else {
      return NextResponse.json(
        { error: 'Provide a company name to create a new company, or an invite code to join an existing one.' },
        { status: 400 }
      );
    }

    const supabase = await createRouteClient();
    const { error } = await supabase.auth.signUp({
      email: String(email),
      password: String(password),
      options: {
        data: userMetadata,
        emailRedirectTo,
      },
    });

    if (error) {
      logError('Supabase signUp error:', error.message);
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    if (inviteCode && typeof inviteCode === 'string' && inviteCode.trim()) {
      await supabaseAdmin
        .from('cadenza_invite_codes')
        .update({ used_at: new Date().toISOString() })
        .eq('code', inviteCode.trim());

      // Paid per-seat: bump Stripe quantity if the new active tech exceeds seats
      if (userMetadata.role === 'technician' && userMetadata.company_id) {
        const { data: owner } = await supabaseAdmin
          .from('cadenza_profiles')
          .select('id')
          .eq('company_id', userMetadata.company_id)
          .eq('role', 'owner')
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle();

        if (owner?.id) {
          try {
            await ensureSeatForNewTechnician(supabaseAdmin as never, owner.id as string);
          } catch (seatErr) {
            logError('ensureSeatForNewTechnician after register failed:', seatErr);
          }
        }
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    logError('Register error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
