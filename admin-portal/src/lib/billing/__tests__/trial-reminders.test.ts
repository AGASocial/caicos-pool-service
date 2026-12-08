/**
 * @jest-environment node
 */
import { BillingService } from '../billing.service';
import { sendTrialReminderEmail, sendTrialEndingEmail } from '@/lib/email/billing-mailer';

jest.mock('@/lib/email/billing-mailer', () => ({
  sendPaymentFailedEmail: jest.fn(),
  sendSubscriptionCanceledEmail: jest.fn(),
  sendTrialEndingEmail: jest.fn().mockResolvedValue(true),
  sendTrialReminderEmail: jest.fn().mockResolvedValue(true),
}));

describe('BillingService trial emails', () => {
  const prev = process.env.BILLING_TRIAL_EMAILS_ENABLED;

  afterEach(() => {
    process.env.BILLING_TRIAL_EMAILS_ENABLED = prev;
    jest.clearAllMocks();
  });

  function makeService(rows: Record<string, unknown>[]) {
    const supabase = {
      from: jest.fn(() => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              neq: () => Promise.resolve({ data: rows, error: null }),
            }),
          }),
        }),
      })),
      auth: { admin: { getUserById: jest.fn() } },
    };
    const gateway = {
      getName: () => 'stripe',
      hasDefaultPaymentMethod: jest.fn().mockResolvedValue(false),
    };
    return new BillingService(supabase as never, gateway as never);
  }

  it('handleTrialWillEnd does not send when flag off', async () => {
    delete process.env.BILLING_TRIAL_EMAILS_ENABLED;
    const service = makeService([]);
    const handle = (
      service as unknown as {
        handleTrialWillEnd: (
          data: Record<string, unknown>,
          eventId?: string,
        ) => Promise<void>;
      }
    ).handleTrialWillEnd.bind(service);
    await handle(
      {
        subscriptionId: 'sub_1',
        customerId: 'cus_1',
        userId: 'user-1',
        status: 'trialing',
        currentPeriodEnd: '2026-02-01T00:00:00.000Z',
      },
      'evt_1',
    );
    expect(sendTrialEndingEmail).not.toHaveBeenCalled();
  });

  it('handleTrialWillEnd sends when flag on', async () => {
    process.env.BILLING_TRIAL_EMAILS_ENABLED = 'true';
    const supabase = {
      from: jest.fn((table: string) => {
        if (table === 'cadenza_profiles') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { company_id: null, email: 'owner@example.com' },
                }),
                eq: () => ({
                  order: () => ({
                    limit: () => ({
                      maybeSingle: async () => ({ data: null }),
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) };
      }),
      auth: {
        admin: {
          getUserById: async () => ({ data: { user: { user_metadata: { locale: 'en' } } } }),
        },
      },
    };
    const service = new BillingService(supabase as never, { getName: () => 'stripe' } as never);
    const handle = (
      service as unknown as {
        handleTrialWillEnd: (
          data: Record<string, unknown>,
          eventId?: string,
        ) => Promise<void>;
      }
    ).handleTrialWillEnd.bind(service);
    await handle(
      {
        subscriptionId: 'sub_1',
        customerId: 'cus_1',
        userId: 'user-1',
        status: 'trialing',
        currentPeriodEnd: '2026-02-01T00:00:00.000Z',
      },
      'evt_1',
    );
    expect(sendTrialEndingEmail).toHaveBeenCalled();
  });

  it('processTrialReminders sends only on days 23 and 28 without payment method', async () => {
    process.env.BILLING_TRIAL_EMAILS_ENABLED = 'true';
    const start = new Date('2026-01-01T00:00:00.000Z');
    const end = new Date('2026-01-31T00:00:00.000Z');
    const day23 = new Date(start.getTime() + 22 * 86400000 + 3600000);
    const day24 = new Date(start.getTime() + 23 * 86400000 + 3600000);

    const rows = [
      {
        id: '1',
        user_id: 'u1',
        provider_subscription_id: 'sub_a',
        provider_customer_id: 'cus_a',
        current_period_start: start.toISOString(),
        current_period_end: end.toISOString(),
      },
    ];

    const supabase = {
      from: jest.fn((table: string) => {
        if (table === 'cadenza_billing_subscriptions') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  neq: () => Promise.resolve({ data: rows, error: null }),
                }),
              }),
            }),
          };
        }
        if (table === 'cadenza_billing_payment_methods') {
          return {
            select: () => ({
              eq: () => ({
                limit: () => ({
                  maybeSingle: async () => ({ data: null }),
                }),
              }),
            }),
          };
        }
        if (table === 'cadenza_profiles') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { company_id: null, email: 'owner@example.com' },
                }),
              }),
            }),
          };
        }
        return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) };
      }),
      auth: {
        admin: {
          getUserById: async () => ({ data: { user: { user_metadata: {} } } }),
        },
      },
    };

    const gateway = {
      getName: () => 'stripe',
      hasDefaultPaymentMethod: jest.fn().mockResolvedValue(false),
    };
    const service = new BillingService(supabase as never, gateway as never);

    const on23 = await service.processTrialReminders(day23);
    expect(on23.processed).toBe(1);
    expect(sendTrialReminderEmail).toHaveBeenCalledTimes(1);

    jest.clearAllMocks();
    (sendTrialReminderEmail as jest.Mock).mockResolvedValue(true);
    const on24 = await service.processTrialReminders(day24);
    expect(on24.processed).toBe(0);
    expect(sendTrialReminderEmail).not.toHaveBeenCalled();
  });
});
