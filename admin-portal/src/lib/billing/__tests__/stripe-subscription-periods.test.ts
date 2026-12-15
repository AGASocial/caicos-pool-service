/**
 * @jest-environment node
 */
/** KAN-280: period bounds from both Stripe API shapes + trial_* while trialing. */
import {
  extractPeriodEndUnix,
  extractPeriodStartUnix,
  extractSubscriptionPeriodBounds,
  unixToIso,
} from '../stripe-subscription-periods';

const TRIAL_START = 1_765_728_000; // 2025-12-14T12:00:00Z
const TRIAL_END = 1_768_320_000; // 2026-01-13T12:00:00Z
const ITEM_PERIOD_START = TRIAL_END;
const ITEM_PERIOD_END = 1_770_998_400; // ~2026-02-13 (wrong if used as trial end)

describe('stripe-subscription-periods (KAN-280)', () => {
  describe('legacy top-level current_period_* (old API)', () => {
    const legacyActive = {
      status: 'active' as const,
      current_period_start: ITEM_PERIOD_START,
      current_period_end: ITEM_PERIOD_END,
      items: { data: [{ plan: { interval: 'month', interval_count: 1 } }] },
    };

    it('reads start/end from the subscription root', () => {
      expect(extractPeriodStartUnix(legacyActive)).toBe(ITEM_PERIOD_START);
      expect(extractPeriodEndUnix(legacyActive)).toBe(ITEM_PERIOD_END);
    });

    it('active bounds ignore trial_* even if present', () => {
      const bounds = extractSubscriptionPeriodBounds({
        ...legacyActive,
        trial_start: TRIAL_START,
        trial_end: TRIAL_END,
      });
      expect(bounds.periodStart).toBe(ITEM_PERIOD_START);
      expect(bounds.periodEnd).toBe(ITEM_PERIOD_END);
    });
  });

  describe('item-level current_period_* (new API)', () => {
    const itemOnlyActive = {
      status: 'active' as const,
      // no top-level period fields
      billing_cycle_anchor: TRIAL_END,
      items: {
        data: [
          {
            current_period_start: ITEM_PERIOD_START,
            current_period_end: ITEM_PERIOD_END,
            plan: { interval: 'month', interval_count: 1 },
          },
        ],
      },
    };

    it('reads start/end from items.data[0]', () => {
      expect(extractPeriodStartUnix(itemOnlyActive)).toBe(ITEM_PERIOD_START);
      expect(extractPeriodEndUnix(itemOnlyActive)).toBe(ITEM_PERIOD_END);
    });

    it('prefers item over a stale top-level value', () => {
      const mixed = {
        ...itemOnlyActive,
        current_period_start: 1,
        current_period_end: 2,
      };
      expect(extractPeriodStartUnix(mixed)).toBe(ITEM_PERIOD_START);
      expect(extractPeriodEndUnix(mixed)).toBe(ITEM_PERIOD_END);
    });
  });

  describe('trialing: prefer trial_start / trial_end', () => {
    const trialingNewShape = {
      status: 'trialing' as const,
      trial_start: TRIAL_START,
      trial_end: TRIAL_END,
      billing_cycle_anchor: TRIAL_END,
      items: {
        data: [
          {
            // Billing period after trial — must NOT become trialEndsAt
            current_period_start: ITEM_PERIOD_START,
            current_period_end: ITEM_PERIOD_END,
            plan: { interval: 'month', interval_count: 1 },
          },
        ],
      },
    };

    it('uses trial_* for stored period bounds', () => {
      const bounds = extractSubscriptionPeriodBounds(trialingNewShape);
      expect(bounds.periodStart).toBe(TRIAL_START);
      expect(bounds.periodEnd).toBe(TRIAL_END);
      expect(unixToIso(bounds.periodEnd)).toBe(new Date(TRIAL_END * 1000).toISOString());
    });

    it('paused with trial_* still uses the trial window', () => {
      const bounds = extractSubscriptionPeriodBounds({
        ...trialingNewShape,
        status: 'paused',
      });
      expect(bounds.periodStart).toBe(TRIAL_START);
      expect(bounds.periodEnd).toBe(TRIAL_END);
    });
  });

  describe('anchor fallback (last resort)', () => {
    it('derives end from billing_cycle_anchor + month when periods are missing', () => {
      const end = extractPeriodEndUnix({
        status: 'active',
        billing_cycle_anchor: TRIAL_END,
        items: {
          data: [{ plan: { interval: 'month', interval_count: 1 } }],
        },
      });
      const expected = new Date(TRIAL_END * 1000);
      expected.setMonth(expected.getMonth() + 1);
      expect(end).toBe(Math.floor(expected.getTime() / 1000));
    });
  });
});
