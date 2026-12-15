/**
 * Tests for Stripe webhook normalizer
 */

import { StripeWebhookNormalizer } from '../stripe-webhook.normalizer';
import Stripe from 'stripe';

describe('StripeWebhookNormalizer', () => {
  let normalizer: StripeWebhookNormalizer;

  beforeEach(() => {
    normalizer = new StripeWebhookNormalizer('sk_test_xxx');
  });

  describe('checkout session handling', () => {
    it('should extract quantity from checkout session', () => {
      const checkoutSession: Partial<Stripe.Checkout.Session> = {
        id: 'cs_test_xxx',
        mode: 'subscription',
        subscription: 'sub_xxx',
        customer: 'cus_xxx',
        payment_status: 'paid',
        metadata: {
          user_id: 'user-123',
          plan_id: 'plan_pro_month',
          quantity: '5',
        },
      };

      const event: Partial<Stripe.Event> = {
        id: 'evt_xxx',
        type: 'checkout.session.completed',
        created: Date.now() / 1000,
        data: {
          object: checkoutSession as Stripe.Checkout.Session,
        },
      };

      const normalized = normalizer.normalize(event as Stripe.Event);

      expect(normalized).not.toBeNull();
      expect(normalized?.data).toHaveProperty('quantity', 5);
      expect(normalized?.data).toHaveProperty('subscriptionId', 'sub_xxx');
      expect(normalized?.data).toHaveProperty('planId', 'plan_pro_month');
    });

    it('should set status to active when payment_status is paid', () => {
      const checkoutSession: Partial<Stripe.Checkout.Session> = {
        id: 'cs_test_xxx',
        mode: 'subscription',
        subscription: 'sub_xxx',
        customer: 'cus_xxx',
        payment_status: 'paid',
        metadata: {
          user_id: 'user-123',
          plan_id: 'plan_pro_month',
        },
      };

      const event: Partial<Stripe.Event> = {
        id: 'evt_xxx',
        type: 'checkout.session.completed',
        created: Date.now() / 1000,
        data: {
          object: checkoutSession as Stripe.Checkout.Session,
        },
      };

      const normalized = normalizer.normalize(event as Stripe.Event);

      expect(normalized?.data).toHaveProperty('status', 'active');
    });

    it('should set status to incomplete when payment_status is not paid', () => {
      const checkoutSession: Partial<Stripe.Checkout.Session> = {
        id: 'cs_test_xxx',
        mode: 'subscription',
        subscription: 'sub_xxx',
        customer: 'cus_xxx',
        payment_status: 'unpaid',
        metadata: {
          user_id: 'user-123',
          plan_id: 'plan_pro_month',
        },
      };

      const event: Partial<Stripe.Event> = {
        id: 'evt_xxx',
        type: 'checkout.session.completed',
        created: Date.now() / 1000,
        data: {
          object: checkoutSession as Stripe.Checkout.Session,
        },
      };

      const normalized = normalizer.normalize(event as Stripe.Event);

      expect(normalized?.data).toHaveProperty('status', 'incomplete');
    });

    it('KAN-272: $0 trial session reported as paid (older API) maps to trialing', () => {
      const checkoutSession: Partial<Stripe.Checkout.Session> = {
        id: 'cs_test_zero',
        mode: 'subscription',
        subscription: 'sub_zero',
        customer: 'cus_xxx',
        payment_status: 'paid',
        amount_total: 0,
        metadata: { user_id: 'user-123', plan_id: 'plan_necessary_month' },
      };
      const event: Partial<Stripe.Event> = {
        id: 'evt_zero',
        type: 'checkout.session.completed',
        created: Date.now() / 1000,
        data: { object: checkoutSession as Stripe.Checkout.Session },
      };
      expect(normalizer.normalize(event as Stripe.Event)?.data).toHaveProperty('status', 'trialing');
    });

    it('should set status to trialing when payment_status is no_payment_required', () => {
      const checkoutSession: Partial<Stripe.Checkout.Session> = {
        id: 'cs_test_xxx',
        mode: 'subscription',
        subscription: 'sub_xxx',
        customer: 'cus_xxx',
        payment_status: 'no_payment_required',
        metadata: {
          user_id: 'user-123',
          plan_id: 'plan_necessary_month',
        },
      };

      const event: Partial<Stripe.Event> = {
        id: 'evt_xxx',
        type: 'checkout.session.completed',
        created: Date.now() / 1000,
        data: {
          object: checkoutSession as Stripe.Checkout.Session,
        },
      };

      const normalized = normalizer.normalize(event as Stripe.Event);
      expect(normalized?.data).toHaveProperty('status', 'trialing');
    });
  });

  describe('subscription events', () => {
    it('should extract quantity from subscription', () => {
      const subscription: Partial<Stripe.Subscription> = {
        id: 'sub_xxx',
        customer: 'cus_xxx',
        status: 'active',
        items: {
          data: [
            {
              id: 'si_xxx',
              quantity: 10,
              price: {
                id: 'price_xxx',
              } as Stripe.Price,
            } as Stripe.SubscriptionItem,
          ],
        } as Stripe.ApiList<Stripe.SubscriptionItem>,
        // @ts-expect-error - Stripe SDK type doesn't include current_period_start but it exists at runtime
        current_period_start: Date.now() / 1000,
        current_period_end: Date.now() / 1000 + 2592000,
        metadata: {
          user_id: 'user-123',
          plan_id: 'plan_pro_month',
        },
      };

      const event: Partial<Stripe.Event> = {
        id: 'evt_xxx',
        type: 'customer.subscription.updated',
        created: Date.now() / 1000,
        data: {
          object: subscription as Stripe.Subscription,
        },
      };

      const normalized = normalizer.normalize(event as Stripe.Event);

      expect(normalized).not.toBeNull();
      expect(normalized?.data).toHaveProperty('quantity', 10);
      expect(normalized?.data).toHaveProperty('status', 'active');
    });

    it('maps Stripe paused → paused (not active)', () => {
      const subscription: Partial<Stripe.Subscription> = {
        id: 'sub_xxx',
        customer: 'cus_xxx',
        status: 'paused',
        items: {
          data: [
            {
              id: 'si_xxx',
              quantity: 1,
              price: { id: 'price_xxx' } as Stripe.Price,
            } as Stripe.SubscriptionItem,
          ],
        } as Stripe.ApiList<Stripe.SubscriptionItem>,
        // @ts-expect-error runtime field
        current_period_start: Date.now() / 1000,
        current_period_end: Date.now() / 1000 + 2592000,
        metadata: { user_id: 'user-123', plan_id: 'plan_pro_month' },
      };

      const event: Partial<Stripe.Event> = {
        id: 'evt_paused',
        type: 'customer.subscription.paused',
        created: Date.now() / 1000,
        data: { object: subscription as Stripe.Subscription },
      };

      const normalized = normalizer.normalize(event as Stripe.Event);
      expect(normalized?.type).toBe('subscription.updated');
      expect(normalized?.data).toHaveProperty('status', 'paused');
    });

    it('KAN-280: trialing new API shape uses trial_* not item current_period_*', () => {
      const trialStart = 1_765_728_000;
      const trialEnd = 1_768_320_000;
      const itemEnd = 1_770_998_400;
      const subscription: Partial<Stripe.Subscription> = {
        id: 'sub_xxx',
        customer: 'cus_xxx',
        status: 'trialing',
        trial_start: trialStart,
        trial_end: trialEnd,
        items: {
          data: [
            {
              id: 'si_xxx',
              quantity: 1,
              price: { id: 'price_xxx' } as Stripe.Price,
              // @ts-expect-error runtime field on item (new API)
              current_period_start: trialEnd,
              current_period_end: itemEnd,
            } as Stripe.SubscriptionItem,
          ],
        } as Stripe.ApiList<Stripe.SubscriptionItem>,
        metadata: { user_id: 'user-123', plan_id: 'plan_necessary_month' },
      };

      const event: Partial<Stripe.Event> = {
        id: 'evt_trial',
        type: 'customer.subscription.updated',
        created: Date.now() / 1000,
        data: { object: subscription as Stripe.Subscription },
      };

      const normalized = normalizer.normalize(event as Stripe.Event);
      const data = normalized?.data as {
        status: string;
        currentPeriodStart?: string;
        currentPeriodEnd?: string;
      };
      expect(data.status).toBe('trialing');
      expect(data.currentPeriodStart).toBe(new Date(trialStart * 1000).toISOString());
      expect(data.currentPeriodEnd).toBe(new Date(trialEnd * 1000).toISOString());
    });

    it('KAN-280: active new API shape reads current_period_* from items.data[0]', () => {
      const periodStart = 1_768_320_000;
      const periodEnd = 1_770_998_400;
      const subscription: Partial<Stripe.Subscription> = {
        id: 'sub_xxx',
        customer: 'cus_xxx',
        status: 'active',
        items: {
          data: [
            {
              id: 'si_xxx',
              quantity: 1,
              price: { id: 'price_xxx' } as Stripe.Price,
              // @ts-expect-error runtime field on item (new API)
              current_period_start: periodStart,
              current_period_end: periodEnd,
            } as Stripe.SubscriptionItem,
          ],
        } as Stripe.ApiList<Stripe.SubscriptionItem>,
        metadata: { user_id: 'user-123', plan_id: 'plan_necessary_month' },
      };

      const event: Partial<Stripe.Event> = {
        id: 'evt_active_item',
        type: 'customer.subscription.updated',
        created: Date.now() / 1000,
        data: { object: subscription as Stripe.Subscription },
      };

      const normalized = normalizer.normalize(event as Stripe.Event);
      const data = normalized?.data as {
        currentPeriodStart?: string;
        currentPeriodEnd?: string;
      };
      expect(data.currentPeriodStart).toBe(new Date(periodStart * 1000).toISOString());
      expect(data.currentPeriodEnd).toBe(new Date(periodEnd * 1000).toISOString());
    });

    it('maps customer.subscription.resumed → subscription.updated', () => {
      const subscription: Partial<Stripe.Subscription> = {
        id: 'sub_xxx',
        customer: 'cus_xxx',
        status: 'active',
        items: {
          data: [
            {
              id: 'si_xxx',
              quantity: 1,
              price: { id: 'price_xxx' } as Stripe.Price,
            } as Stripe.SubscriptionItem,
          ],
        } as Stripe.ApiList<Stripe.SubscriptionItem>,
        // @ts-expect-error runtime field
        current_period_start: Date.now() / 1000,
        current_period_end: Date.now() / 1000 + 2592000,
        metadata: { user_id: 'user-123', plan_id: 'plan_pro_month' },
      };

      const event: Partial<Stripe.Event> = {
        id: 'evt_resumed',
        type: 'customer.subscription.resumed',
        created: Date.now() / 1000,
        data: { object: subscription as Stripe.Subscription },
      };

      const normalized = normalizer.normalize(event as Stripe.Event);
      expect(normalized?.type).toBe('subscription.updated');
      expect(normalized?.data).toHaveProperty('status', 'active');
    });
  });
});
