/**
 * Shared subscription period / effectiveness helpers.
 */

export interface SubscriptionPeriodLike {
  planId?: string;
  status?: string;
  currentPeriodEnd?: Date | string | null;
  cancelAtPeriodEnd?: boolean;
}

export function isSubscriptionPeriodExpired(
  sub: SubscriptionPeriodLike | null | undefined,
): boolean {
  if (!sub?.currentPeriodEnd) return false;
  return new Date(sub.currentPeriodEnd) < new Date();
}

/** True when the user should receive paid-plan limits and billing UI (not downgraded to Free). */
export function isPaidSubscriptionEffective(
  sub: SubscriptionPeriodLike | null | undefined,
): boolean {
  if (!sub || sub.planId === 'plan_free') return false;
  if (!sub.status || !['active', 'trialing', 'past_due'].includes(sub.status)) {
    return false;
  }
  return !isSubscriptionPeriodExpired(sub);
}

/**
 * Plan id used for feature gates (e.g. live status board).
 * Paid-effective statuses keep the subscription planId; otherwise Free.
 * Excludes paused / canceled / incomplete so trials without a card stay on Free features.
 */
export function getEffectivePlanId(
  sub: SubscriptionPeriodLike | null | undefined,
): string {
  if (isPaidSubscriptionEffective(sub) && sub?.planId) {
    return sub.planId;
  }
  return 'plan_free';
}

/**
 * Determine live_status_board access based on plan and features.
 * Default: true for Standard/Pro, false for Free (unless explicitly set in features).
 */
export function getLiveStatusBoardAccess(
  planId: string,
  features: Record<string, unknown>,
): boolean {
  if ('live_status_board' in features) {
    return features.live_status_board as boolean;
  }

  if (planId === 'plan_free') {
    return false;
  }

  if (planId === 'plan_necessary_month' || planId === 'plan_pro_month') {
    return true;
  }

  return true;
}
