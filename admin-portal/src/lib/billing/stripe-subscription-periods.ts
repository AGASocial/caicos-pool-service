import { logError } from '@/lib/observability/log-error';
/**
 * Stripe subscription period helpers (KAN-280).
 *
 * Newer Stripe API versions (e.g. webhook payloads on 2026-*.endive) place
 * `current_period_start` / `current_period_end` on `items.data[0]`, not the
 * subscription root. Older shapes (and the pinned SDK `2025-09-30.clover`)
 * still expose them at the top level. While `trialing` / `paused`, prefer
 * `trial_start` / `trial_end` so stored periods match the real trial window.
 */

export type StripePeriodSource = {
  status?: string | null;
  trial_start?: number | null;
  trial_end?: number | null;
  trialStart?: number | null;
  trialEnd?: number | null;
  current_period_start?: number | null;
  current_period_end?: number | null;
  currentPeriodStart?: number | null;
  currentPeriodEnd?: number | null;
  billing_cycle_anchor?: number | null;
  items?: {
    data?: Array<{
      current_period_start?: number | null;
      current_period_end?: number | null;
      currentPeriodStart?: number | null;
      currentPeriodEnd?: number | null;
      plan?: {
        interval?: string | null;
        interval_count?: number | null;
      } | null;
    }>;
  };
};

function unixSeconds(
  ...candidates: Array<number | null | undefined>
): number | undefined {
  for (const value of candidates) {
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      return value;
    }
  }
  return undefined;
}

function firstItem(subscription: StripePeriodSource) {
  return subscription.items?.data?.[0];
}

/** Period start: item → top-level (both API shapes). */
export function extractPeriodStartUnix(
  subscription: StripePeriodSource,
): number | undefined {
  const item = firstItem(subscription);
  return unixSeconds(
    item?.current_period_start,
    item?.currentPeriodStart,
    subscription.current_period_start,
    subscription.currentPeriodStart,
  );
}

/**
 * Period end: item → top-level, then billing_cycle_anchor + plan interval.
 * Throws only when nothing can be derived (same contract as the old adapter).
 */
export function extractPeriodEndUnix(subscription: StripePeriodSource): number {
  const item = firstItem(subscription);
  const fromFields = unixSeconds(
    item?.current_period_end,
    item?.currentPeriodEnd,
    subscription.current_period_end,
    subscription.currentPeriodEnd,
  );
  if (fromFields) return fromFields;

  console.warn(
    'current_period_end not found on subscription or items; calculating from billing_cycle_anchor',
  );
  const billingAnchor = subscription.billing_cycle_anchor;
  const interval = item?.plan?.interval;
  const intervalCount = item?.plan?.interval_count || 1;

  if (billingAnchor && interval) {
    const anchorDate = new Date(billingAnchor * 1000);
    switch (interval) {
      case 'month':
        anchorDate.setMonth(anchorDate.getMonth() + intervalCount);
        break;
      case 'year':
        anchorDate.setFullYear(anchorDate.getFullYear() + intervalCount);
        break;
      case 'week':
        anchorDate.setDate(anchorDate.getDate() + 7 * intervalCount);
        break;
      case 'day':
        anchorDate.setDate(anchorDate.getDate() + intervalCount);
        break;
      default:
        break;
    }
    return Math.floor(anchorDate.getTime() / 1000);
  }

  logError('Unable to determine subscription period end:', {
    id: (subscription as { id?: string }).id,
    status: subscription.status,
  });
  throw new Error('Invalid subscription data from Stripe');
}

/**
 * Bounds for DB upsert / adapter results.
 * Trialing or paused: prefer trial_start / trial_end when present.
 */
export function extractSubscriptionPeriodBounds(subscription: StripePeriodSource): {
  periodStart: number | undefined;
  periodEnd: number | undefined;
} {
  const status = subscription.status;
  if (status === 'trialing' || status === 'paused') {
    const trialStart = unixSeconds(subscription.trial_start, subscription.trialStart);
    const trialEnd = unixSeconds(subscription.trial_end, subscription.trialEnd);
    if (trialStart != null || trialEnd != null) {
      return {
        periodStart: trialStart ?? extractPeriodStartUnix(subscription),
        periodEnd: trialEnd,
      };
    }
  }

  return {
    periodStart: extractPeriodStartUnix(subscription),
    periodEnd: (() => {
      try {
        return extractPeriodEndUnix(subscription);
      } catch {
        return undefined;
      }
    })(),
  };
}

export function unixToIso(seconds: number | undefined): string | undefined {
  if (seconds == null) return undefined;
  const date = new Date(seconds * 1000);
  if (Number.isNaN(date.getTime())) return undefined;
  return date.toISOString();
}
