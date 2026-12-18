import { logError } from '@/lib/observability/log-error';
/**
 * GET /api/billing/trial-status
 * Trial eligibility + banner state for the company billing user.
 */

import { createClient } from '@supabase/supabase-js';
import {
  getAuthenticatedUserId,
  getBillingService,
  errorResponse,
  successResponse,
} from '@/lib/billing/server';
import {
  computeTrialBanner,
  getPlanTrialDays,
  isTrialEligible,
} from '@/lib/billing/trial';
import { resolveCompanyBillingUserId } from '@/lib/company-billing-user';

export async function GET() {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
      return errorResponse('Unauthorized', 401);
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceKey) {
      return errorResponse('Server configuration error', 500);
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: profile } = await admin
      .from('cadenza_profiles')
      .select('role')
      .eq('id', userId)
      .maybeSingle();

    const role = (profile?.role as string | undefined) ?? null;
    const canManageBilling = role === 'owner' || role === 'admin';

    const billingUserId = await resolveCompanyBillingUserId(admin, userId);
    const trialEligible = await isTrialEligible(admin, userId);

    const billingService = await getBillingService();
    let trialDays = 30;
    try {
      const standard = await billingService.getPlan('plan_necessary_month');
      trialDays = getPlanTrialDays(standard) || 30;
    } catch {
      trialDays = 30;
    }

    const { data: sub } = await admin
      .from('cadenza_billing_subscriptions')
      .select(
        'status, current_period_start, current_period_end, provider_customer_id, plan_id',
      )
      .eq('user_id', billingUserId)
      .neq('plan_id', 'plan_free')
      .in('status', ['active', 'trialing', 'past_due', 'paused'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const status = (sub?.status as string | undefined) ?? null;
    const trialStartedAt =
      status === 'trialing' || status === 'paused'
        ? ((sub?.current_period_start as string | null) ?? null)
        : null;
    const trialEndsAt =
      status === 'trialing' || status === 'paused'
        ? ((sub?.current_period_end as string | null) ?? null)
        : null;

    const hasPaymentMethod = await billingService.userHasPaymentMethod(
      billingUserId,
      (sub?.provider_customer_id as string | null) ?? undefined,
    );

    const banner = computeTrialBanner({
      status,
      trialStart: trialStartedAt,
      trialEnd: trialEndsAt,
      hasPaymentMethod,
    });

    return successResponse({
      role,
      canManageBilling,
      trialEligible,
      trialDays,
      status,
      trialStartedAt,
      trialEndsAt,
      hasPaymentMethod,
      banner,
    });
  } catch (error) {
    logError('Error fetching trial status:', error);
    return errorResponse(
      error instanceof Error ? error.message : 'Failed to fetch trial status',
      500,
    );
  }
}
