/**
 * Tests for plan features helpers (KAN-282)
 */

import { describe, it, expect } from '@jest/globals';
import {
  getEffectivePlanId,
  getLiveStatusBoardAccess,
} from '@/lib/billing/subscription-utils';

describe('/api/billing/plan-features', () => {
  describe('getLiveStatusBoardAccess', () => {
    it('should return false for Free plan by default', () => {
      expect(getLiveStatusBoardAccess('plan_free', {})).toBe(false);
    });

    it('should return true for Standard plan', () => {
      expect(getLiveStatusBoardAccess('plan_necessary_month', {})).toBe(true);
    });

    it('should return true for Pro plan', () => {
      expect(getLiveStatusBoardAccess('plan_pro_month', {})).toBe(true);
    });

    it('should respect explicit feature flag when present', () => {
      expect(getLiveStatusBoardAccess('plan_free', { live_status_board: true })).toBe(true);
      expect(getLiveStatusBoardAccess('plan_pro_month', { live_status_board: false })).toBe(false);
    });

    it('should default to true for unknown plan IDs', () => {
      expect(getLiveStatusBoardAccess('plan_unknown', {})).toBe(true);
    });
  });

  describe('getEffectivePlanId status matrix (KAN-282 AC-1..5)', () => {
    const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const past = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

    it('AC-1: trialing Standard → Standard planId + live_status_board true', () => {
      const planId = getEffectivePlanId({
        planId: 'plan_necessary_month',
        status: 'trialing',
        currentPeriodEnd: future,
      });
      expect(planId).toBe('plan_necessary_month');
      expect(getLiveStatusBoardAccess(planId, {})).toBe(true);
    });

    it('AC-2: trialing Pro → Pro planId + live_status_board true', () => {
      const planId = getEffectivePlanId({
        planId: 'plan_pro_month',
        status: 'trialing',
        currentPeriodEnd: future,
      });
      expect(planId).toBe('plan_pro_month');
      expect(getLiveStatusBoardAccess(planId, {})).toBe(true);
    });

    it('AC-3: Free active → Free + board false', () => {
      const planId = getEffectivePlanId({
        planId: 'plan_free',
        status: 'active',
        currentPeriodEnd: future,
      });
      expect(planId).toBe('plan_free');
      expect(getLiveStatusBoardAccess(planId, {})).toBe(false);
    });

    it('AC-4: paused paid → Free features (not entitled)', () => {
      const planId = getEffectivePlanId({
        planId: 'plan_necessary_month',
        status: 'paused',
        currentPeriodEnd: future,
      });
      expect(planId).toBe('plan_free');
      expect(getLiveStatusBoardAccess(planId, {})).toBe(false);
    });

    it('AC-5: past_due paid → paid planId + board true (grace)', () => {
      const planId = getEffectivePlanId({
        planId: 'plan_necessary_month',
        status: 'past_due',
        currentPeriodEnd: future,
      });
      expect(planId).toBe('plan_necessary_month');
      expect(getLiveStatusBoardAccess(planId, {})).toBe(true);
    });

    it('active Standard keeps Standard', () => {
      expect(
        getEffectivePlanId({
          planId: 'plan_necessary_month',
          status: 'active',
          currentPeriodEnd: future,
        }),
      ).toBe('plan_necessary_month');
    });

    it('null subscription → Free', () => {
      expect(getEffectivePlanId(null)).toBe('plan_free');
    });

    it('expired paid period → Free', () => {
      expect(
        getEffectivePlanId({
          planId: 'plan_pro_month',
          status: 'trialing',
          currentPeriodEnd: past,
        }),
      ).toBe('plan_free');
    });

    it('canceled / incomplete → Free', () => {
      expect(
        getEffectivePlanId({
          planId: 'plan_necessary_month',
          status: 'canceled',
          currentPeriodEnd: future,
        }),
      ).toBe('plan_free');
      expect(
        getEffectivePlanId({
          planId: 'plan_necessary_month',
          status: 'incomplete',
          currentPeriodEnd: future,
        }),
      ).toBe('plan_free');
    });
  });
});
