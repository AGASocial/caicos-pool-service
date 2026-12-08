/**
 * Paid-plan trial helpers (KAN-272): length from plan features, one trial per company,
 * banner levels, and the trial-email feature flag.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { resolveCompanyBillingUserId } from '@/lib/company-billing-user';
import type { PlanDefinition } from './types';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export type TrialBannerLevel = 'none' | 'info' | 'prominent' | 'urgent' | 'paused';

export interface TrialBannerResult {
  level: TrialBannerLevel;
  day: number | null;
  daysLeft: number | null;
  trialEndsAt: string | null;
}

export function trialEmailsEnabled(): boolean {
  return process.env.BILLING_TRIAL_EMAILS_ENABLED === 'true';
}

/**
 * Trial length from plan data. Paid plans only; missing/invalid → 0.
 */
export function getPlanTrialDays(
  plan: Pick<PlanDefinition, 'amountCents' | 'features'> | {
    amountCents: number;
    features?: Record<string, unknown> | null;
  },
): number {
  if (!plan.amountCents || plan.amountCents <= 0) return 0;
  const features = (plan.features ?? {}) as Record<string, unknown>;
  const days = features.trial_days;
  return typeof days === 'number' && Number.isFinite(days) && days > 0 ? days : 0;
}

/**
 * One trial per company: any prior non-free subscription for owner/admin profiles
 * of the company (any status) disqualifies a new trial.
 */
export async function isTrialEligible(
  supabase: SupabaseClient,
  userId: string,
): Promise<boolean> {
  const billingUserId = await resolveCompanyBillingUserId(supabase, userId);

  const { data: profile } = await supabase
    .from('cadenza_profiles')
    .select('company_id')
    .eq('id', billingUserId)
    .maybeSingle();

  const companyId = profile?.company_id as string | undefined;
  let profileIds: string[] = [billingUserId];

  if (companyId) {
    const { data: members } = await supabase
      .from('cadenza_profiles')
      .select('id')
      .eq('company_id', companyId)
      .in('role', ['owner', 'admin']);

    const ids = (members ?? [])
      .map((m) => m.id as string | undefined)
      .filter((id): id is string => !!id);
    if (ids.length > 0) profileIds = ids;
  }

  const { data: prior } = await supabase
    .from('cadenza_billing_subscriptions')
    .select('id')
    .in('user_id', profileIds)
    .neq('plan_id', 'plan_free')
    .limit(1)
    .maybeSingle();

  return !prior;
}

export function computeTrialBanner(params: {
  status: string | null | undefined;
  trialStart: Date | string | null | undefined;
  trialEnd: Date | string | null | undefined;
  hasPaymentMethod: boolean;
  now?: Date;
}): TrialBannerResult {
  const now = params.now ?? new Date();
  const trialEndsAt =
    params.trialEnd != null
      ? (typeof params.trialEnd === 'string'
          ? params.trialEnd
          : params.trialEnd.toISOString())
      : null;

  if (params.status === 'paused') {
    return {
      level: 'paused',
      day: null,
      daysLeft: null,
      trialEndsAt,
    };
  }

  if (params.status !== 'trialing' || params.hasPaymentMethod) {
    return { level: 'none', day: null, daysLeft: null, trialEndsAt: null };
  }

  if (!params.trialStart || !params.trialEnd) {
    return { level: 'none', day: null, daysLeft: null, trialEndsAt: null };
  }

  const start =
    typeof params.trialStart === 'string'
      ? new Date(params.trialStart)
      : params.trialStart;
  const end =
    typeof params.trialEnd === 'string' ? new Date(params.trialEnd) : params.trialEnd;

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return { level: 'none', day: null, daysLeft: null, trialEndsAt: null };
  }

  const day = Math.floor((now.getTime() - start.getTime()) / MS_PER_DAY) + 1;
  const daysLeft = Math.max(0, Math.ceil((end.getTime() - now.getTime()) / MS_PER_DAY));

  let level: TrialBannerLevel = 'info';
  if (daysLeft <= 3) {
    level = 'urgent';
  } else if (day >= 23) {
    level = 'prominent';
  }

  return {
    level,
    day,
    daysLeft,
    trialEndsAt,
  };
}

/** Elapsed trial day number (1-based) from period start, for cron reminders. */
export function trialDayFromStart(
  trialStart: Date | string,
  now: Date = new Date(),
): number {
  const start =
    typeof trialStart === 'string' ? new Date(trialStart) : trialStart;
  return Math.floor((now.getTime() - start.getTime()) / MS_PER_DAY) + 1;
}
