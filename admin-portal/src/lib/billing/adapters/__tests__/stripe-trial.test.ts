/**
 * StripeAdapter trial / resume params (KAN-272)
 */

import { StripeAdapter } from '../stripe.adapter';

const createCheckoutMock = jest.fn();
const createSubscriptionMock = jest.fn();
const resumeMock = jest.fn();
const retrieveSubMock = jest.fn();
const retrieveInvoiceMock = jest.fn();
const payInvoiceMock = jest.fn();
const resolvePriceMock = jest.fn();

jest.mock('stripe', () => {
  return jest.fn().mockImplementation(() => ({
    prices: { list: jest.fn(), retrieve: jest.fn() },
    customers: { create: jest.fn(), list: jest.fn(), update: jest.fn(), retrieve: jest.fn() },
    subscriptions: {
      create: (...args: unknown[]) => createSubscriptionMock(...args),
      update: jest.fn(),
      retrieve: (...args: unknown[]) => retrieveSubMock(...args),
      cancel: jest.fn(),
      resume: (...args: unknown[]) => resumeMock(...args),
    },
    checkout: { sessions: { create: (...args: unknown[]) => createCheckoutMock(...args) } },
    billingPortal: { sessions: { create: jest.fn() } },
    invoices: {
      list: jest.fn(),
      retrieve: (...args: unknown[]) => retrieveInvoiceMock(...args),
      pay: (...args: unknown[]) => payInvoiceMock(...args),
      finalizeInvoice: jest.fn(),
    },
    paymentMethods: { attach: jest.fn(), detach: jest.fn() },
  }));
});

describe('StripeAdapter trial + resume', () => {
  let adapter: StripeAdapter;

  beforeEach(() => {
    createCheckoutMock.mockReset();
    createSubscriptionMock.mockReset();
    resumeMock.mockReset();
    adapter = new StripeAdapter('sk_test_xxx');
    jest.spyOn(adapter, 'resolveStripePriceId').mockResolvedValue('price_test');
    createCheckoutMock.mockResolvedValue({ id: 'cs_1', url: 'https://checkout.stripe.com/x' });
    createSubscriptionMock.mockResolvedValue({
      id: 'sub_1',
      status: 'trialing',
      current_period_start: 1_700_000_000,
      current_period_end: 1_700_000_000 + 30 * 86400,
      items: { data: [] },
      latest_invoice: null,
    });
    resumeMock.mockResolvedValue({
      id: 'sub_1',
      status: 'active',
      current_period_start: 1_700_000_000,
      current_period_end: 1_700_000_000 + 30 * 86400,
      items: { data: [{ plan: { interval: 'month', interval_count: 1 } }] },
      billing_cycle_anchor: 1_700_000_000,
    });
  });

  it('createCheckoutSession with trial sets pause + if_required', async () => {
    await adapter.createCheckoutSession({
      plan: { id: 'plan_necessary_month' },
      successUrl: 'https://app/success',
      cancelUrl: 'https://app/cancel',
      trialDays: 30,
    });

    expect(createCheckoutMock).toHaveBeenCalledWith(
      expect.objectContaining({
        payment_method_collection: 'if_required',
        subscription_data: expect.objectContaining({
          trial_period_days: 30,
          trial_settings: {
            end_behavior: { missing_payment_method: 'pause' },
          },
        }),
      }),
    );
  });

  it('createCheckoutSession without trial omits trial fields', async () => {
    await adapter.createCheckoutSession({
      plan: { id: 'plan_necessary_month' },
      successUrl: 'https://app/success',
      cancelUrl: 'https://app/cancel',
    });

    const args = createCheckoutMock.mock.calls[0][0];
    expect(args.payment_method_collection).toBeUndefined();
    expect(args.subscription_data.trial_period_days).toBeUndefined();
    expect(args.subscription_data.trial_settings).toBeUndefined();
  });

  it('createSubscription with trial sets trial_settings pause', async () => {
    await adapter.createSubscription({
      customer: { provider: 'stripe', providerCustomerId: 'cus_1' },
      plan: {
        id: 'plan_necessary_month',
        name: 'Standard',
        currency: 'USD',
        amountCents: 1499,
        interval: 'month',
        features: { max_file_size_mb: 10, max_storage_mb: 100, priority_support: false, advanced_security: false },
      },
      trialDays: 30,
    });

    expect(createSubscriptionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        trial_period_days: 30,
        trial_settings: {
          end_behavior: { missing_payment_method: 'pause' },
        },
      }),
    );
  });

  it('resumeSubscription calls stripe.subscriptions.resume with billing_cycle_anchor now', async () => {
    const result = await adapter.resumeSubscription('sub_1');
    expect(resumeMock).toHaveBeenCalledWith('sub_1', { billing_cycle_anchor: 'now' });
    expect(result.status).toBe('active');
    expect(resolvePriceMock).not.toHaveBeenCalled();
  });

  it('resumeSubscription pays the open resume invoice when Stripe leaves it paused', async () => {
    resumeMock.mockResolvedValueOnce({
      id: 'sub_1',
      status: 'paused',
      latest_invoice: 'in_1',
      items: { data: [{ plan: { interval: 'month', interval_count: 1 } }] },
      billing_cycle_anchor: 1_700_000_000,
    });
    retrieveInvoiceMock.mockResolvedValueOnce({ id: 'in_1', status: 'open' });
    payInvoiceMock.mockResolvedValueOnce({ id: 'in_1', status: 'paid' });
    retrieveSubMock.mockResolvedValueOnce({
      id: 'sub_1',
      status: 'active',
      current_period_start: 1_700_000_000,
      current_period_end: 1_700_000_000 + 30 * 86400,
      items: { data: [{ plan: { interval: 'month', interval_count: 1 } }] },
      billing_cycle_anchor: 1_700_000_000,
    });

    const result = await adapter.resumeSubscription('sub_1');
    expect(payInvoiceMock).toHaveBeenCalledWith('in_1');
    expect(result.status).toBe('active');
  });
});
