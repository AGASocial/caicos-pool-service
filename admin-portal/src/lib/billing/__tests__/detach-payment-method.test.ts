/**
 * KAN-282 AC-7: detachPaymentMethod default-PM guard uses paid-effective statuses.
 */

import { BillingService } from '../billing.service';
import { BillingError } from '../types';
import type { PaymentGateway } from '../gateway.interface';

function mockGateway(): PaymentGateway {
  return {
    getName: () => 'stripe',
    createCustomer: jest.fn(),
    attachPaymentMethod: jest.fn(),
    setDefaultPaymentMethod: jest.fn(),
    detachPaymentMethod: jest.fn(),
    createSubscription: jest.fn(),
    updateSubscription: jest.fn(),
    cancelSubscription: jest.fn(),
    createCheckoutSession: jest.fn(),
    createPortalSession: jest.fn(),
    getInvoices: jest.fn(),
    constructWebhookEvent: jest.fn(),
  } as unknown as PaymentGateway;
}

const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

function pmRow(over: Record<string, unknown> = {}) {
  return {
    id: 'pm-1',
    user_id: 'user-1',
    token: 'pm_card_visa',
    is_default: true,
    provider: 'stripe',
    provider_customer_id: 'cus_qa',
    ...over,
  };
}

describe('BillingService.detachPaymentMethod (KAN-282)', () => {
  it('blocks deleting default PM when subscription is trialing Standard', async () => {
    const gateway = mockGateway();
    const supabase = {
      from: jest.fn((table: string) => {
        if (table === 'cadenza_billing_payment_methods') {
          return {
            select: jest.fn(() => ({
              eq: jest.fn(() => ({
                eq: jest.fn(() => ({
                  single: jest.fn(async () => ({ data: pmRow(), error: null })),
                })),
              })),
            })),
            delete: jest.fn(),
          };
        }
        if (table === 'cadenza_billing_subscriptions') {
          return {
            select: jest.fn(() => ({
              eq: jest.fn(() => ({
                in: jest.fn(async () => ({
                  data: [
                    {
                      id: 'sub-1',
                      plan_id: 'plan_necessary_month',
                      status: 'trialing',
                      current_period_end: future,
                    },
                  ],
                  error: null,
                })),
              })),
            })),
          };
        }
        return {};
      }),
    };

    const service = new BillingService(supabase as never, gateway);
    await expect(service.detachPaymentMethod('user-1', 'pm-1')).rejects.toMatchObject({
      code: 'CANNOT_REMOVE_DEFAULT',
    } as Partial<BillingError>);
    expect(gateway.detachPaymentMethod).not.toHaveBeenCalled();
  });

  it('blocks deleting default PM when subscription is past_due', async () => {
    const gateway = mockGateway();
    const supabase = {
      from: jest.fn((table: string) => {
        if (table === 'cadenza_billing_payment_methods') {
          return {
            select: jest.fn(() => ({
              eq: jest.fn(() => ({
                eq: jest.fn(() => ({
                  single: jest.fn(async () => ({ data: pmRow(), error: null })),
                })),
              })),
            })),
            delete: jest.fn(),
          };
        }
        if (table === 'cadenza_billing_subscriptions') {
          return {
            select: jest.fn(() => ({
              eq: jest.fn(() => ({
                in: jest.fn(async () => ({
                  data: [
                    {
                      id: 'sub-1',
                      plan_id: 'plan_pro_month',
                      status: 'past_due',
                      current_period_end: future,
                    },
                  ],
                  error: null,
                })),
              })),
            })),
          };
        }
        return {};
      }),
    };

    const service = new BillingService(supabase as never, gateway);
    await expect(service.detachPaymentMethod('user-1', 'pm-1')).rejects.toBeInstanceOf(BillingError);
    expect(gateway.detachPaymentMethod).not.toHaveBeenCalled();
  });

  it('allows deleting default PM when only paused (not paid-effective)', async () => {
    const gateway = mockGateway();
    const deleteFn = jest.fn(() => ({
      eq: jest.fn(async () => ({ error: null })),
    }));
    const supabase = {
      from: jest.fn((table: string) => {
        if (table === 'cadenza_billing_payment_methods') {
          return {
            select: jest.fn(() => ({
              eq: jest.fn(() => ({
                eq: jest.fn(() => ({
                  single: jest.fn(async () => ({ data: pmRow(), error: null })),
                })),
              })),
            })),
            delete: deleteFn,
          };
        }
        if (table === 'cadenza_billing_subscriptions') {
          return {
            select: jest.fn(() => ({
              eq: jest.fn(() => ({
                // .in() returns empty — paused is not in paid-effective filter
                in: jest.fn(async () => ({ data: [], error: null })),
              })),
            })),
          };
        }
        return {};
      }),
    };

    const service = new BillingService(supabase as never, gateway);
    await service.detachPaymentMethod('user-1', 'pm-1');
    expect(gateway.detachPaymentMethod).toHaveBeenCalledWith('pm_card_visa');
    expect(deleteFn).toHaveBeenCalled();
  });
});
