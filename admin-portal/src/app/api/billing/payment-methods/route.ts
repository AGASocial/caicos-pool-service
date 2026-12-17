import { logError } from '@/lib/observability/log-error';
/**
 * Payment Methods API Routes
 * GET /api/billing/payment-methods - Get user's payment methods
 * POST /api/billing/payment-methods - Add a payment method
 * PATCH /api/billing/payment-methods - Set default payment method
 * DELETE /api/billing/payment-methods?paymentMethodId=xxx - Remove a payment method
 */

import { NextRequest } from 'next/server';
import {
  getBillingService,
  getAuthenticatedUserId,
  errorResponse,
  successResponse,
} from '@/lib/billing/server';
import { BillingError, type AttachPaymentMethodRequest } from '@/lib/billing';
import { CARD_DECLINED_CODE } from '@/lib/billing/stripe-card-errors';

function mapAttachError(error: unknown, fallback: string) {
  if (error instanceof BillingError && error.code === CARD_DECLINED_CODE) {
    return errorResponse(error.message, 422, {
      code: CARD_DECLINED_CODE,
      ...(error.declineCode ? { declineCode: error.declineCode } : {}),
    });
  }
  if (error instanceof BillingError) {
    const status =
      error.code === 'PAYMENT_METHOD_NOT_FOUND'
        ? 404
        : error.code === 'PAYMENT_METHOD_UNSUPPORTED'
          ? 400
          : 500;
    return errorResponse(error.message, status, { code: error.code });
  }
  return errorResponse(
    error instanceof Error ? error.message : fallback,
    500,
  );
}

export async function GET() {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
      return errorResponse('Unauthorized', 401);
    }

    const billingService = await getBillingService();
    const paymentMethods = await billingService.getPaymentMethods(userId);

    return successResponse({ paymentMethods });
  } catch (error) {
    logError('Error fetching payment methods:', error);
    return errorResponse(
      error instanceof Error ? error.message : 'Failed to fetch payment methods',
      500
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
      return errorResponse('Unauthorized', 401);
    }

    const body = await request.json();
    const { paymentMethodId, setAsDefault = true } = body;

    if (!paymentMethodId) {
      return errorResponse('Payment method ID is required', 400);
    }

    const billingService = await getBillingService();

    const attachRequest: AttachPaymentMethodRequest = {
      userId,
      paymentMethodToken: paymentMethodId,
      setAsDefault,
    };

    const result = await billingService.attachPaymentMethod(attachRequest);

    return successResponse(result, 201);
  } catch (error) {
    logError('Error attaching payment method:', error);
    return mapAttachError(error, 'Failed to attach payment method');
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
      return errorResponse('Unauthorized', 401);
    }

    const body = await request.json();
    const { paymentMethodId } = body;

    if (!paymentMethodId) {
      return errorResponse('Payment method ID is required', 400);
    }

    const billingService = await getBillingService();
    await billingService.setDefaultPaymentMethod(userId, paymentMethodId);

    return successResponse({ success: true });
  } catch (error) {
    logError('Error setting default payment method:', error);
    return mapAttachError(error, 'Failed to set default payment method');
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
      return errorResponse('Unauthorized', 401);
    }

    const { searchParams } = new URL(request.url);
    const paymentMethodId = searchParams.get('paymentMethodId');

    if (!paymentMethodId) {
      return errorResponse('Payment method ID is required', 400);
    }

    const billingService = await getBillingService();

    // Check if the payment method is the default one
    const paymentMethods = await billingService.getPaymentMethods(userId);
    const paymentMethod = paymentMethods.find(pm => pm.id === paymentMethodId);

    if (!paymentMethod) {
      return errorResponse('Payment method not found', 404);
    }

    if (paymentMethod.isDefault) {
      return errorResponse('Cannot delete the default payment method. Please set another payment method as default first.', 400);
    }

    await billingService.detachPaymentMethod(userId, paymentMethodId);

    return successResponse({ success: true });
  } catch (error) {
    logError('Error deleting payment method:', error);
    return errorResponse(
      error instanceof Error ? error.message : 'Failed to delete payment method',
      500
    );
  }
}
