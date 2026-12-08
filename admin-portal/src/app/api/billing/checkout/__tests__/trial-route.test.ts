/**
 * @jest-environment node
 */
/**
 * Checkout trialDays / TRIAL_PAUSED (KAN-272)
 */

import { POST } from '../route';
import { NextRequest } from 'next/server';
import { getAuthenticatedUserId, getBillingService } from '@/lib/billing/server';
import { isTrialEligible } from '@/lib/billing/trial';

jest.mock('@/lib/supabase-server', () => ({
  createAuthenticatedRouteClient: jest.fn().mockResolvedValue({
    user: { email: 'owner@example.com', user_metadata: { full_name: 'Owner' } },
  }),
}));

jest.mock('@/lib/billing/server', () => ({
  getAuthenticatedUserId: jest.fn(),
  getBillingService: jest.fn(),
  errorResponse: (message: string, status = 400) =>
    Response.json({ error: message }, { status }),
  successResponse: (data: unknown, status = 200) => Response.json(data, { status }),
}));

jest.mock('@/lib/billing/trial', () => {
  const actual = jest.requireActual('@/lib/billing/trial');
  return {
    ...actual,
    isTrialEligible: jest.fn(),
  };
});

jest.mock('@/lib/app-url', () => ({
  resolveAppUrl: () => 'https://app.example.com',
}));

const createCheckoutSession = jest.fn();

jest.mock('@/lib/billing/adapters', () => ({
  StripeAdapter: jest.fn().mockImplementation(() => ({
    createCheckoutSession,
  })),
}));

jest.mock('@supabase/supabase-js', () => ({
  createClient: jest.fn(() => ({})),
}));

const mockGetAuthenticatedUserId = getAuthenticatedUserId as jest.MockedFunction<
  typeof getAuthenticatedUserId
>;
const mockGetBillingService = getBillingService as jest.MockedFunction<typeof getBillingService>;
const mockIsTrialEligible = isTrialEligible as jest.MockedFunction<typeof isTrialEligible>;

describe('POST /api/billing/checkout trial', () => {
  const plan = {
    id: 'plan_necessary_month',
    name: 'Standard',
    amountCents: 1499,
    currency: 'USD',
    interval: 'month',
    features: { trial_days: 30 },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role';
    process.env.STRIPE_SECRET_KEY = 'sk_test_xxx';
    mockGetAuthenticatedUserId.mockResolvedValue('user-1');
    createCheckoutSession.mockResolvedValue({ sessionId: 'cs_1', url: 'https://checkout' });
  });

  function req(body: Record<string, unknown>) {
    return {
      json: async () => body,
      headers: { get: (k: string) => (k === 'x-locale' ? 'en' : k === 'origin' ? null : null) },
    } as unknown as NextRequest;
  }

  it('passes trialDays 30 when eligible', async () => {
    mockIsTrialEligible.mockResolvedValue(true);
    mockGetBillingService.mockResolvedValue({
      getProviderName: () => 'stripe',
      getPlan: async () => plan,
      getUserSubscription: async () => null,
      getOrCreateCustomer: async () => ({
        provider: 'stripe',
        providerCustomerId: 'cus_1',
      }),
    } as never);

    const res = await POST(req({ planId: 'plan_necessary_month', quantity: 1, mode: 'onboarding' }));
    expect(res.status).toBe(200);
    expect(createCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({ trialDays: 30 }),
    );
  });

  it('omits trial when not eligible (prior paid)', async () => {
    mockIsTrialEligible.mockResolvedValue(false);
    mockGetBillingService.mockResolvedValue({
      getProviderName: () => 'stripe',
      getPlan: async () => plan,
      getUserSubscription: async () => null,
      getOrCreateCustomer: async () => ({
        provider: 'stripe',
        providerCustomerId: 'cus_1',
      }),
    } as never);

    await POST(req({ planId: 'plan_necessary_month', quantity: 1 }));
    expect(createCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({ trialDays: undefined }),
    );
  });

  it('returns 409 TRIAL_PAUSED when subscription is paused', async () => {
    mockGetBillingService.mockResolvedValue({
      getProviderName: () => 'stripe',
      getPlan: async () => plan,
      getUserSubscription: async () => ({
        planId: 'plan_necessary_month',
        status: 'paused',
      }),
      getOrCreateCustomer: jest.fn(),
    } as never);

    const res = await POST(req({ planId: 'plan_necessary_month', quantity: 1 }));
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('TRIAL_PAUSED');
    expect(createCheckoutSession).not.toHaveBeenCalled();
  });
});
