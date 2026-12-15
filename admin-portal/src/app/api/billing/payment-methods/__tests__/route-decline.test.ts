/**
 * @jest-environment node
 */
/**
 * KAN-283 AC-1..4: POST payment-methods maps card declines to 422, unexpected to 500.
 * Mocked gateway errors only — Stripe test PM names in comments, never raw PANs.
 */

import { POST } from '../route';
import { getAuthenticatedUserId, getBillingService } from '@/lib/billing/server';
import { BillingError, PaymentGatewayError } from '@/lib/billing/types';
import { CARD_DECLINED_CODE } from '@/lib/billing/stripe-card-errors';

jest.mock('@/lib/billing/server', () => ({
  getAuthenticatedUserId: jest.fn(),
  getBillingService: jest.fn(),
  errorResponse: (
    message: string,
    status = 400,
    extra?: { code?: string; declineCode?: string },
  ) =>
    Response.json(
      {
        error: message,
        ...(extra?.code ? { code: extra.code } : {}),
        ...(extra?.declineCode ? { declineCode: extra.declineCode } : {}),
      },
      { status },
    ),
  successResponse: (data: unknown, status = 200) => Response.json(data, { status }),
}));

const mockAttach = jest.fn();

function postRequest(body: unknown) {
  return {
    json: async () => body,
  } as unknown as import('next/server').NextRequest;
}

describe('POST /api/billing/payment-methods declines (KAN-283)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getAuthenticatedUserId as jest.Mock).mockResolvedValue('user-qa');
    (getBillingService as jest.Mock).mockResolvedValue({
      attachPaymentMethod: mockAttach,
      getPaymentMethods: jest.fn(),
      setDefaultPaymentMethod: jest.fn(),
      detachPaymentMethod: jest.fn(),
    });
  });

  it('AC-1: card_declined → HTTP 422 not 500 (pm_card_visa_chargeDeclined)', async () => {
    mockAttach.mockRejectedValue(
      new PaymentGatewayError(
        'Your card was declined.',
        'stripe',
        CARD_DECLINED_CODE,
        'generic_decline',
      ),
    );

    const res = await POST(postRequest({ paymentMethodId: 'pm_card_visa_chargeDeclined' }));
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.code).toBe('CARD_DECLINED');
    expect(body.declineCode).toBe('generic_decline');
    expect(body.error).toBeTruthy();
  });

  it('AC-2: insufficient_funds declineCode preserved', async () => {
    mockAttach.mockRejectedValue(
      new PaymentGatewayError(
        'Insufficient funds.',
        'stripe',
        CARD_DECLINED_CODE,
        'insufficient_funds',
      ),
    );

    const res = await POST(
      postRequest({ paymentMethodId: 'pm_card_visa_chargeDeclinedInsufficientFunds' }),
    );
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.declineCode).toBe('insufficient_funds');
  });

  it('AC-3: unexpected Error still 500', async () => {
    mockAttach.mockRejectedValue(new Error('DB connection lost'));
    const res = await POST(postRequest({ paymentMethodId: 'pm_card_visa' }));
    expect(res.status).toBe(500);
  });

  it('AC-3: non-card BillingError stays 500', async () => {
    mockAttach.mockRejectedValue(
      new BillingError('Failed to save payment method', 'SAVE_PAYMENT_METHOD_FAILED'),
    );
    const res = await POST(postRequest({ paymentMethodId: 'pm_card_visa' }));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.code).toBe('SAVE_PAYMENT_METHOD_FAILED');
  });

  it('missing paymentMethodId → 400', async () => {
    const res = await POST(postRequest({}));
    expect(res.status).toBe(400);
  });
});
