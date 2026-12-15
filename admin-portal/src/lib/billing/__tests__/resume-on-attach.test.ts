/**
 * @jest-environment node
 */
import { BillingService } from '../billing.service';

describe('attachPaymentMethod resumes paused subscription', () => {
  it('calls resumeSubscriptionIfPaused after attach', async () => {
    const resumeSubscription = jest.fn().mockResolvedValue({
      providerSubscriptionId: 'sub_1',
      status: 'active',
      currentPeriodStart: new Date(),
      currentPeriodEnd: new Date(),
    });

    const supabase = {
      from: jest.fn((table: string) => {
        if (table === 'cadenza_billing_payment_methods') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  eq: () => ({
                    maybeSingle: async () => ({ data: null }),
                  }),
                  maybeSingle: async () => ({ data: null }),
                  single: async () => ({ data: null }),
                }),
                limit: () => ({
                  maybeSingle: async () => ({ data: null }),
                }),
                maybeSingle: async () => ({ data: null }),
              }),
            }),
            update: () => ({
              eq: () => ({
                eq: () => Promise.resolve({ error: null }),
              }),
            }),
            insert: () => ({
              select: () => ({
                single: async () => ({
                  data: {
                    id: 'pm_db_1',
                    brand: 'visa',
                    last4: '4242',
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'cadenza_billing_subscriptions') {
          return {
            select: () => ({
              eq: () => ({
                in: () => ({
                  neq: () => ({
                    limit: () => ({
                      maybeSingle: async () => ({ data: { id: 'sub-row' } }),
                    }),
                  }),
                  order: () => ({
                    limit: () => ({
                      maybeSingle: async () => ({
                        data: {
                          id: 'sub-row',
                          provider_subscription_id: 'sub_1',
                          status: 'paused',
                        },
                      }),
                    }),
                  }),
                }),
                eq: () => ({
                  neq: () => ({
                    eq: () => ({
                      order: () => ({
                        limit: () => ({
                          maybeSingle: async () => ({
                            data: {
                              id: 'sub-row',
                              provider_subscription_id: 'sub_1',
                              status: 'paused',
                            },
                          }),
                        }),
                      }),
                    }),
                  }),
                }),
                neq: () => ({
                  eq: () => ({
                    order: () => ({
                      limit: () => ({
                        maybeSingle: async () => ({
                          data: {
                            id: 'sub-row',
                            provider_subscription_id: 'sub_1',
                            status: 'paused',
                          },
                        }),
                      }),
                    }),
                  }),
                  // findStripeSubscriptionIdForDefault: eq → neq → in → not → order → limit
                  in: () => ({
                    not: () => ({
                      order: () => ({
                        limit: () => ({
                          maybeSingle: async () => ({
                            data: {
                              id: 'sub-row',
                              provider_subscription_id: 'sub_1',
                              status: 'paused',
                            },
                          }),
                        }),
                      }),
                    }),
                  }),
                }),
              }),
            }),
            update: () => ({
              eq: () => Promise.resolve({ error: null }),
            }),
          };
        }
        if (table === 'cadenza_profiles') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: { company_id: null } }),
                eq: () => ({
                  order: () => ({
                    limit: () => ({
                      maybeSingle: async () => ({ data: { id: 'user-1' } }),
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({ maybeSingle: async () => ({ data: null }), single: async () => ({ data: null }) }),
          }),
        };
      }),
      auth: {
        admin: {
          getUserById: async () => ({
            data: {
              user: { email: 'a@b.com', user_metadata: { full_name: 'A' } },
            },
          }),
        },
      },
    };

    const gateway = {
      getName: () => 'stripe' as const,
      attachPaymentMethod: jest.fn().mockResolvedValue({
        provider: 'stripe',
        token: 'pm_1',
        brand: 'visa',
        last4: '4242',
      }),
      setDefaultPaymentMethod: jest.fn(),
      resumeSubscription,
      getOrCreateCustomer: jest.fn().mockResolvedValue({
        provider: 'stripe',
        providerCustomerId: 'cus_1',
      }),
    };

    const service = new BillingService(supabase as never, gateway as never);
    jest.spyOn(service, 'getOrCreateCustomer').mockResolvedValue({
      provider: 'stripe',
      providerCustomerId: 'cus_1',
    });
    jest.spyOn(service, 'getUserEmailAndName' as never).mockResolvedValue({
      email: 'a@b.com',
      full_name: 'A',
    } as never);

    await service.attachPaymentMethod({
      userId: 'user-1',
      paymentMethodToken: 'pm_1',
      setAsDefault: true,
    });

    expect(resumeSubscription).toHaveBeenCalledWith('sub_1');
  });
});
