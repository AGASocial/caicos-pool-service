import { logError } from '@/lib/observability/log-error';
/**
 * Subscription API Routes
 * GET /api/billing/subscriptions - Get user's subscription
 * POST /api/billing/subscriptions - Create a subscription
 * PATCH /api/billing/subscriptions - Update subscription
 * DELETE /api/billing/subscriptions - Cancel subscription
 */

import { NextRequest } from 'next/server';
import {
  getBillingService,
  getAuthenticatedUserId,
  errorResponse,
  successResponse,
} from '@/lib/billing/server';
import type {
  CreateSubscriptionRequest,
  UpdateSubscriptionRequest,
  CancelSubscriptionRequest,
} from '@/lib/billing';
import { supabaseAdmin } from '@/lib/supabase-admin';

export async function GET() {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
      return errorResponse('Unauthorized', 401);
    }

    const billingService = await getBillingService();
    let subscription = await billingService.getUserSubscription(userId);

    // Lazily ensure a real Free row for company owners only (not invitees).
    if (!subscription) {
      const { data: profile } = await supabaseAdmin
        .from('cadenza_profiles')
        .select('role')
        .eq('id', userId)
        .maybeSingle();

      if (profile?.role === 'owner') {
        subscription = await billingService.ensureFreeSubscription(userId);
      } else {
        const freePlan = await billingService.getPlan('plan_free');
        return successResponse({
          subscription: {
            id: 'free',
            userId,
            planId: 'plan_free',
            quantity: 1,
            status: 'active',
            currentPeriodStart: new Date(),
            currentPeriodEnd: null,
            cancelAtPeriodEnd: false,
            createdAt: new Date(),
            updatedAt: new Date(),
            plan: freePlan,
          },
          config: {
            provider: billingService.getProviderName(),
          },
        });
      }
    }

    const plan = await billingService.getPlan(subscription.planId);

    return successResponse({
      subscription: {
        ...subscription,
        plan,
      },
      config: {
        provider: billingService.getProviderName(),
      },
    });
  } catch (error) {
    logError('Error fetching subscription:', error);
    return errorResponse(
      error instanceof Error ? error.message : 'Failed to fetch subscription',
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
    const { planId, paymentMethodToken, quantity } = body;

    if (!planId) {
      return errorResponse('Plan ID is required', 400);
    }

    const billingService = await getBillingService();

    const subscriptionRequest: CreateSubscriptionRequest = {
      userId,
      planId,
      paymentMethodToken,
      quantity: quantity != null ? Number(quantity) : undefined,
    };

    const result = await billingService.createSubscription(subscriptionRequest);

    return successResponse(result, 201);
  } catch (error) {
    logError('Error creating subscription:', error);
    if (
      error &&
      typeof error === 'object' &&
      'code' in error &&
      (error as { code: string }).code === 'TRIAL_PAUSED'
    ) {
      return Response.json(
        {
          error:
            error instanceof Error
              ? error.message
              : 'Your trial ended. Add a card to resume.',
          code: 'TRIAL_PAUSED',
        },
        { status: 409 },
      );
    }
    return errorResponse(
      error instanceof Error ? error.message : 'Failed to create subscription',
      500
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
      return errorResponse('Unauthorized', 401);
    }

    const body = await request.json();
    const { subscriptionId, planId, quantity, cancelAtPeriodEnd } = body;

    if (!subscriptionId) {
      return errorResponse('Subscription ID is required', 400);
    }

    const billingService = await getBillingService();

    // Verify user owns this subscription
    const subscription = await billingService.getUserSubscription(userId);
    if (!subscription || subscription.id !== subscriptionId) {
      return errorResponse('Subscription not found', 404);
    }

    const updateRequest: UpdateSubscriptionRequest = {
      subscriptionId,
      planId,
      quantity: quantity != null ? Number(quantity) : undefined,
      cancelAtPeriodEnd,
    };

    await billingService.updateSubscription(updateRequest);

    return successResponse({ success: true });
  } catch (error) {
    logError('Error updating subscription:', error);
    return errorResponse(
      error instanceof Error ? error.message : 'Failed to update subscription',
      500
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
      return errorResponse('Unauthorized', 401);
    }

    const { searchParams } = new URL(request.url);
    const subscriptionId = searchParams.get('subscriptionId');
    const atPeriodEnd = searchParams.get('atPeriodEnd') === 'true';

    if (!subscriptionId) {
      return errorResponse('Subscription ID is required', 400);
    }

    const billingService = await getBillingService();

    // Verify user owns this subscription
    const subscription = await billingService.getUserSubscription(userId);
    if (!subscription || subscription.id !== subscriptionId) {
      return errorResponse('Subscription not found', 404);
    }

    const cancelRequest: CancelSubscriptionRequest = {
      subscriptionId,
      atPeriodEnd,
    };

    await billingService.cancelSubscription(cancelRequest);

    return successResponse({ success: true });
  } catch (error) {
    logError('Error canceling subscription:', error);
    return errorResponse(
      error instanceof Error ? error.message : 'Failed to cancel subscription',
      500
    );
  }
}
