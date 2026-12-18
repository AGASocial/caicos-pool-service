import { logError } from '@/lib/observability/log-error';
/**
 * Billing Service
 * Domain orchestration layer for subscription and payment management
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { PaymentGateway } from './gateway.interface';
import type {
  PlanDefinition,
  Subscription,
  PaymentMethod,
  Invoice,
  CustomerRef,
  PaymentMethodToken,
  CreateSubscriptionRequest,
  CreateSubscriptionResponse,
  UpdateSubscriptionRequest,
  CancelSubscriptionRequest,
  AttachPaymentMethodRequest,
  AttachPaymentMethodResponse,
  NormalizedEvent,
  SubscriptionEventData,
  InvoiceEventData,
  PaymentMethodEventData,
  PaymentProvider,
} from './types';
import {
  BillingError,
  SubscriptionNotFoundError,
  PlanNotFoundError,
  PaymentGatewayError,
} from './types';
import { isPaidSubscriptionEffective } from './subscription-utils';
import { getStripeLookupKey, planIdFromStripeLookupKey } from './stripe-lookup-keys';
import { mapPlanToTier, type SubscriptionTier } from './subscription-tier';
import {
  getPlanTrialDays,
  isTrialEligible,
  trialDayFromStart,
  trialEmailsEnabled,
} from './trial';
import {
  sendPaymentFailedEmail,
  sendSubscriptionCanceledEmail,
  sendTrialEndingEmail,
  sendTrialReminderEmail,
} from '@/lib/email/billing-mailer';

/** Full-access grace after first payment failure (owner decision: 14 days, never extended). */
export const BILLING_GRACE_PERIOD_DAYS = 14;

export class BillingService {
  constructor(
    private supabase: SupabaseClient,
    private gateway: PaymentGateway
  ) { }

  /**
   * Get the name of the current payment provider
   */
  getProviderName(): PaymentProvider {
    return this.gateway.getName();
  }

  /**
   * Get user email and name from profile or auth (so billing works even without a profile row)
   */
  private async getUserEmailAndName(userId: string): Promise<{ email: string; full_name?: string }> {
    const { data: profile } = await this.supabase
      .from('cadenza_profiles')
      .select('email, full_name')
      .eq('id', userId)
      .single();

    if (profile?.email) {
      return { email: profile.email, full_name: profile.full_name ?? undefined };
    }

    const { data: { user: authUser }, error: authError } = await this.supabase.auth.admin.getUserById(userId);
    if (authError || !authUser?.email) {
      throw new BillingError('User not found', 'USER_NOT_FOUND');
    }
    const name = authUser.user_metadata?.full_name ?? authUser.user_metadata?.name ?? undefined;
    return { email: authUser.email, full_name: name };
  }

  /**
   * Get all available billing plans
   */
  async getPlans(): Promise<PlanDefinition[]> {
    const { data, error } = await this.supabase
      .from('cadenza_billing_plans')
      .select('*')
      .order('amount_cents', { ascending: true });

    if (error) {
      throw new BillingError('Failed to fetch plans', 'FETCH_PLANS_FAILED');
    }

    return (data || []).map(this.mapPlanFromDb);
  }

  /**
   * Get a specific plan by ID
   */
  async getPlan(planId: string): Promise<PlanDefinition> {
    const { data, error } = await this.supabase
      .from('cadenza_billing_plans')
      .select('*')
      .eq('id', planId)
      .single();

    if (error || !data) {
      throw new PlanNotFoundError(planId);
    }

    return this.mapPlanFromDb(data);
  }

  /**
   * Get user's active subscription (includes Free plan rows).
   * Expired paid subscriptions are canceled and treated as absent.
   */
  async getUserSubscription(userId: string): Promise<Subscription | null> {
    const { data, error } = await this.supabase
      .from('cadenza_billing_subscriptions')
      .select('*')
      .eq('user_id', userId)
      .in('status', ['active', 'trialing', 'past_due', 'paused'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      throw new BillingError('Failed to fetch subscription', 'FETCH_SUBSCRIPTION_FAILED');
    }

    if (!data) return null;

    const mapped = this.mapSubscriptionFromDb(data);

    // Free plan rows are first-class — do not cancel them when "not paid-effective".
    if (mapped.planId === 'plan_free') {
      return mapped;
    }

    // Paused trials stay visible for the billing page / resume flow (not paid-effective).
    if (mapped.status === 'paused') {
      return mapped;
    }

    if (!isPaidSubscriptionEffective(mapped)) {
      await this.supabase
        .from('cadenza_billing_subscriptions')
        .update({ status: 'canceled', updated_at: new Date().toISOString() })
        .eq('id', mapped.id);
      return null;
    }

    return mapped;
  }

  /**
   * Idempotently create an active Free subscription for onboarding/signup.
   * current_period_end = now + plan_free.features.plan_duration_days.
   * No-ops (returns existing) if a Free or paid-effective subscription already exists.
   */
  async ensureFreeSubscription(userId: string): Promise<Subscription> {
    const existing = await this.getUserSubscription(userId);
    if (existing?.planId === 'plan_free') {
      return existing;
    }
    if (existing && isPaidSubscriptionEffective(existing)) {
      return existing;
    }

    const providerSubscriptionId = `free_${userId}`;
    const { data: byProviderId } = await this.supabase
      .from('cadenza_billing_subscriptions')
      .select('*')
      .eq('provider_subscription_id', providerSubscriptionId)
      .maybeSingle();

    const plan = await this.getPlan('plan_free');
    const features = plan.features as Record<string, unknown>;
    const durationDays =
      typeof features.plan_duration_days === 'number' && features.plan_duration_days > 0
        ? features.plan_duration_days
        : 30;

    const now = new Date();
    const periodEnd = new Date(now);
    periodEnd.setUTCDate(periodEnd.getUTCDate() + durationDays);

    if (byProviderId) {
      const mapped = this.mapSubscriptionFromDb(byProviderId);
      if (mapped.status === 'active' && mapped.planId === 'plan_free') {
        return mapped;
      }
      // Reactivate canceled free_* row with a fresh period (e.g. after paid cancel).
      const { data: reactivated, error: reactivateError } = await this.supabase
        .from('cadenza_billing_subscriptions')
        .update({
          status: 'active',
          plan_id: 'plan_free',
          canceled_at: null,
          current_period_start: now.toISOString(),
          current_period_end: periodEnd.toISOString(),
          updated_at: now.toISOString(),
        })
        .eq('id', mapped.id)
        .select()
        .single();
      if (reactivateError || !reactivated) {
        throw new BillingError('Failed to reactivate free subscription', 'SAVE_SUBSCRIPTION_FAILED');
      }
      await this.syncCompanySubscriptionTier(userId, 'plan_free', 'free');
      return this.mapSubscriptionFromDb(reactivated);
    }

    const { data: inserted, error: insertError } = await this.supabase
      .from('cadenza_billing_subscriptions')
      .insert({
        user_id: userId,
        plan_id: 'plan_free',
        quantity: 1,
        status: 'active',
        provider: 'none',
        provider_subscription_id: providerSubscriptionId,
        current_period_start: now.toISOString(),
        current_period_end: periodEnd.toISOString(),
      })
      .select()
      .single();

    if (insertError) {
      // Race: another request inserted the same free_* id
      if (insertError.code === '23505') {
        const again = await this.getUserSubscription(userId);
        if (again) return again;
      }
      throw new BillingError('Failed to save free subscription', 'SAVE_SUBSCRIPTION_FAILED');
    }

    await this.syncCompanySubscriptionTier(userId, 'plan_free', 'free');
    return this.mapSubscriptionFromDb(inserted);
  }

  /**
   * Get user's payment methods
   */
  async getPaymentMethods(userId: string): Promise<PaymentMethod[]> {
    const { data, error } = await this.supabase
      .from('cadenza_billing_payment_methods')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) {
      throw new BillingError('Failed to fetch payment methods', 'FETCH_PAYMENT_METHODS_FAILED');
    }

    return (data || []).map(this.mapPaymentMethodFromDb);
  }

  /**
   * Get user's invoices
   */
  async getInvoices(userId: string, limit = 10): Promise<Invoice[]> {
    const providerName = this.gateway.getName();

    // For Stripe, fetch directly from Stripe API
    if (providerName === 'stripe') {
      // Get customer ID from payment methods or subscriptions
      const { data: paymentMethod } = await this.supabase
        .from('cadenza_billing_payment_methods')
        .select('provider_customer_id')
        .eq('user_id', userId)
        .eq('provider', 'stripe')
        .limit(1)
        .maybeSingle();

      let customerId = paymentMethod?.provider_customer_id;

      if (!customerId) {
        // Try to get from subscription
        const { data: subscription } = await this.supabase
          .from('cadenza_billing_subscriptions')
          .select('provider_customer_id')
          .eq('user_id', userId)
          .eq('provider', 'stripe')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        customerId = subscription?.provider_customer_id;
      }

      if (!customerId) {
        // No customer ID found, return empty array
        return [];
      }

      const customer: CustomerRef = {
        provider: 'stripe',
        providerCustomerId: customerId,
      };

      const invoicesData = await this.gateway.getInvoices(customer, limit);

      // Map to domain Invoice type
      return invoicesData.map((inv) => ({
        id: inv.id,
        userId,
        subscriptionId: undefined,
        provider: 'stripe' as const,
        providerInvoiceId: inv.id,
        amountCents: inv.amountCents,
        currency: inv.currency,
        status: inv.status,
        issuedAt: new Date(inv.createdAt),
        paidAt: inv.paidAt ? new Date(inv.paidAt) : undefined,
        createdAt: new Date(inv.createdAt),
        updatedAt: new Date(inv.createdAt),
        // Add Stripe-specific fields
        number: inv.number,
        amountDue: inv.amountDue,
        hostedInvoiceUrl: inv.hostedInvoiceUrl,
        invoicePdf: inv.invoicePdf,
      } as Invoice & { number?: string; amountDue?: number; hostedInvoiceUrl?: string; invoicePdf?: string }));
    }

    // For PayU and other providers, fetch from database
    const { data, error } = await this.supabase
      .from('cadenza_billing_invoices')
      .select('*')
      .eq('user_id', userId)
      .order('issued_at', { ascending: false })
      .limit(limit);

    if (error) {
      throw new BillingError('Failed to fetch invoices', 'FETCH_INVOICES_FAILED');
    }

    return (data || []).map(this.mapInvoiceFromDb);
  }

  /**
   * Create or get customer reference for a user
   */
  async getOrCreateCustomer(userId: string, email: string, name?: string): Promise<CustomerRef> {
    // Check if user already has a payment method (which contains customer ID)
    const { data: existingMethod } = await this.supabase
      .from('cadenza_billing_payment_methods')
      .select('provider, provider_customer_id')
      .eq('user_id', userId)
      .eq('provider', this.gateway.getName())
      .limit(1)
      .maybeSingle();

    if (existingMethod) {
      return {
        provider: existingMethod.provider as PaymentProvider,
        providerCustomerId: existingMethod.provider_customer_id,
      };
    }

    // Create new customer with the gateway
    return await this.gateway.getOrCreateCustomer({
      userId,
      email,
      name,
      metadata: { user_id: userId },
    });
  }

  /**
   * Attach a payment method to a user
   */
  async attachPaymentMethod(
    request: AttachPaymentMethodRequest
  ): Promise<AttachPaymentMethodResponse> {
    const { userId, paymentMethodToken, setAsDefault = true } = request;

    const user = await this.getUserEmailAndName(userId);

    if (this.gateway.getName() === 'payu') {
      throw new BillingError('PayU WebCheckout does not support stored payment methods', 'PAYMENT_METHOD_UNSUPPORTED');
    }

    // Get or create customer
    const customer = await this.getOrCreateCustomer(userId, user.email, user.full_name || undefined);

    // Attach payment method via gateway
    const paymentMethod: PaymentMethodToken = {
      provider: this.gateway.getName(),
      token: paymentMethodToken,
    };

    const attachedMethod = await this.gateway.attachPaymentMethod(customer, paymentMethod);

    const { data: existingDefault } = await this.supabase
      .from('cadenza_billing_payment_methods')
      .select('id')
      .eq('user_id', userId)
      .eq('provider', this.gateway.getName())
      .eq('is_default', true)
      .maybeSingle();

    const { data: trialOrPaused } = await this.supabase
      .from('cadenza_billing_subscriptions')
      .select('id')
      .eq('user_id', userId)
      .in('status', ['trialing', 'paused'])
      .neq('plan_id', 'plan_free')
      .limit(1)
      .maybeSingle();

    const shouldSetDefault =
      setAsDefault || !existingDefault || !!trialOrPaused;

    const stripeSubscriptionId = await this.findStripeSubscriptionIdForDefault(userId);

    // If setting as default, update existing default methods
    if (shouldSetDefault) {
      await this.supabase
        .from('cadenza_billing_payment_methods')
        .update({ is_default: false })
        .eq('user_id', userId)
        .eq('provider', this.gateway.getName());

      try {
        // Customer invoice default + optional subscription.default_payment_method (KAN-283)
        await this.gateway.setDefaultPaymentMethod(
          customer,
          attachedMethod.token,
          stripeSubscriptionId ?? undefined,
        );
      } catch (e) {
        // Attach succeeded but set-default declined — best-effort detach orphaned PM
        try {
          await this.gateway.detachPaymentMethod(attachedMethod.token);
        } catch (detachErr) {
          logError(
            'Failed to detach PM after setDefault decline:',
            detachErr instanceof Error ? detachErr.message : detachErr,
          );
        }
        throw e;
      }
    }

    // Store payment method in database
    const { data: savedMethod, error: saveError } = await this.supabase
      .from('cadenza_billing_payment_methods')
      .insert({
        user_id: userId,
        provider: this.gateway.getName(),
        provider_customer_id: customer.providerCustomerId,
        token: attachedMethod.token,
        brand: attachedMethod.brand,
        last4: attachedMethod.last4,
        exp_month: attachedMethod.expMonth,
        exp_year: attachedMethod.expYear,
        is_default: shouldSetDefault,
      })
      .select()
      .single();

    if (saveError || !savedMethod) {
      throw new BillingError('Failed to save payment method', 'SAVE_PAYMENT_METHOD_FAILED');
    }

    try {
      await this.resumeSubscriptionIfPaused(userId);
    } catch (e) {
      // Card is saved; resume can be retried (webhook payment_method.attached or portal).
      logError('resumeSubscriptionIfPaused after attach failed:', e instanceof Error ? e.message : e);
    }

    return {
      paymentMethodId: savedMethod.id,
      brand: savedMethod.brand || undefined,
      last4: savedMethod.last4 || undefined,
    };
  }

  /**
   * Set a payment method as the default for a user
   */
  async setDefaultPaymentMethod(userId: string, paymentMethodId: string): Promise<void> {
    // Get the payment method
    const { data: paymentMethod, error: pmError } = await this.supabase
      .from('cadenza_billing_payment_methods')
      .select('*')
      .eq('id', paymentMethodId)
      .eq('user_id', userId)
      .single();

    if (pmError || !paymentMethod) {
      throw new BillingError('Payment method not found', 'PAYMENT_METHOD_NOT_FOUND');
    }

    // Update all existing payment methods to not be default
    await this.supabase
      .from('cadenza_billing_payment_methods')
      .update({ is_default: false })
      .eq('user_id', userId)
      .eq('provider', paymentMethod.provider);

    // Set the specified payment method as default
    const { error: updateError } = await this.supabase
      .from('cadenza_billing_payment_methods')
      .update({ is_default: true })
      .eq('id', paymentMethodId);

    if (updateError) {
      throw new BillingError('Failed to set default payment method', 'SET_DEFAULT_FAILED');
    }

    // Set as default in payment gateway (+ subscription default when applicable)
    const customer = {
      provider: paymentMethod.provider,
      providerCustomerId: paymentMethod.provider_customer_id,
    };
    const stripeSubscriptionId = await this.findStripeSubscriptionIdForDefault(userId);
    await this.gateway.setDefaultPaymentMethod(
      customer,
      paymentMethod.token,
      stripeSubscriptionId ?? undefined,
    );
  }

  /**
   * Stripe provider_subscription_id for a non-free paid-effective/paused sub (KAN-283).
   */
  private async findStripeSubscriptionIdForDefault(userId: string): Promise<string | null> {
    if (this.gateway.getName() !== 'stripe') return null;
    const { data } = await this.supabase
      .from('cadenza_billing_subscriptions')
      .select('provider_subscription_id')
      .eq('user_id', userId)
      .neq('plan_id', 'plan_free')
      .in('status', ['active', 'trialing', 'past_due', 'paused'])
      .not('provider_subscription_id', 'is', null)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    return data?.provider_subscription_id ?? null;
  }

  /**
   * Remove a payment method
   */
  async detachPaymentMethod(userId: string, paymentMethodId: string): Promise<void> {
    // Get the payment method
    const { data: paymentMethod, error: pmError } = await this.supabase
      .from('cadenza_billing_payment_methods')
      .select('*')
      .eq('id', paymentMethodId)
      .eq('user_id', userId)
      .single();

    if (pmError || !paymentMethod) {
      throw new BillingError('Payment method not found', 'PAYMENT_METHOD_NOT_FOUND');
    }

    // Block removing the default PM while a paid-effective subscription exists
    // (active | trialing | past_due — same rule as isPaidSubscriptionEffective).
    if (paymentMethod.is_default) {
      const { data: paidRows } = await this.supabase
        .from('cadenza_billing_subscriptions')
        .select('id, plan_id, status, current_period_end')
        .eq('user_id', userId)
        .in('status', ['active', 'trialing', 'past_due']);

      const hasPaidEffective = (paidRows ?? []).some((row) =>
        isPaidSubscriptionEffective({
          planId: row.plan_id,
          status: row.status,
          currentPeriodEnd: row.current_period_end,
        }),
      );

      if (hasPaidEffective) {
        throw new BillingError(
          'Cannot remove default payment method with active subscription',
          'CANNOT_REMOVE_DEFAULT'
        );
      }
    }

    // Detach from payment gateway
    await this.gateway.detachPaymentMethod(paymentMethod.token);

    // Delete from database
    const { error: deleteError } = await this.supabase
      .from('cadenza_billing_payment_methods')
      .delete()
      .eq('id', paymentMethodId);

    if (deleteError) {
      throw new BillingError('Failed to delete payment method', 'DELETE_PAYMENT_METHOD_FAILED');
    }
  }

  /**
   * Create a subscription for a user
   */
  async createSubscription(
    request: CreateSubscriptionRequest
  ): Promise<CreateSubscriptionResponse> {
    const { userId, planId, paymentMethodToken, quantity = 1 } = request;

    // Get plan
    const plan = await this.getPlan(planId);

    // Get user details
    const user = await this.getUserEmailAndName(userId);

    const providerName = this.gateway.getName();

    if (providerName === 'payu') {
      return this.createPayuCheckout({
        userId,
        plan,
        email: user.email,
        name: user.full_name || undefined,
      });
    }

    const existing = await this.getUserSubscription(userId);
    if (existing && existing.planId !== 'plan_free' && existing.status === 'paused') {
      throw new BillingError(
        'Your trial ended. Add a card to resume.',
        'TRIAL_PAUSED',
      );
    }

    const eligible = await isTrialEligible(this.supabase, userId);
    const trialDays = eligible ? getPlanTrialDays(plan) : 0;

    // Get or create customer
    const customer = await this.getOrCreateCustomer(userId, user.email, user.full_name || undefined);

    // Attach payment method if provided, or use existing default
    let paymentMethod: PaymentMethodToken | undefined;
    if (paymentMethodToken) {
      paymentMethod = {
        provider: providerName,
        token: paymentMethodToken,
      };
      await this.gateway.attachPaymentMethod(customer, paymentMethod);
      await this.gateway.setDefaultPaymentMethod(customer, paymentMethodToken);
    } else {
      // Try to get the default payment method from database
      const { data: defaultPM } = await this.supabase
        .from('cadenza_billing_payment_methods')
        .select('token')
        .eq('user_id', userId)
        .eq('provider', providerName)
        .eq('is_default', true)
        .maybeSingle();

      if (defaultPM) {
        paymentMethod = {
          provider: providerName,
          token: defaultPM.token,
        };
      }
    }

    if (!paymentMethod && trialDays <= 0) {
      throw new BillingError('No payment method available', 'PAYMENT_METHOD_REQUIRED');
    }

    await this.cancelStaleSubscriptionsForUser(userId);

    // Create subscription via gateway
    const result = await this.gateway.createSubscription({
      customer,
      plan,
      paymentMethod,
      trialDays: trialDays > 0 ? trialDays : undefined,
      quantity,
      metadata: { user_id: userId, plan_id: planId },
    });

    // Save subscription to database
    const { data: subscription, error: subscriptionError } = await this.supabase
      .from('cadenza_billing_subscriptions')
      .insert({
        user_id: userId,
        plan_id: planId,
        quantity,
        status: result.status as Subscription['status'],
        provider: providerName,
        provider_subscription_id: result.providerSubscriptionId,
        provider_customer_id: customer.providerCustomerId,
        current_period_start: result.currentPeriodStart?.toISOString() ?? null,
        current_period_end: result.currentPeriodEnd?.toISOString() ?? null,
      })
      .select()
      .single();

    if (subscriptionError || !subscription) {
      throw new BillingError('Failed to save subscription', 'SAVE_SUBSCRIPTION_FAILED');
    }

    return {
      subscriptionId: subscription.id,
      providerSubscriptionId: result.providerSubscriptionId,
      status: result.status as Subscription['status'],
      clientSecret: result.clientSecret,
    };
  }

  /**
   * Create a PayU checkout session and persist pending records
   */
  private async createPayuCheckout(params: {
    userId: string;
    plan: PlanDefinition;
    email: string;
    name?: string;
  }): Promise<CreateSubscriptionResponse> {
    const createCheckoutSession = this.gateway.createCheckoutSession?.bind(this.gateway);

    if (!createCheckoutSession) {
      throw new BillingError('PayU checkout session is not available', 'PAYU_CHECKOUT_UNAVAILABLE');
    }

    const referenceCode = `payu_${params.userId}_${Date.now()}`;
    const checkoutSession = await createCheckoutSession({
      plan: params.plan,
      successUrl: process.env.PAYU_RESPONSE_URL || '',
      cancelUrl: process.env.PAYU_RESPONSE_URL || '',
      metadata: {
        user_id: params.userId,
        plan_id: params.plan.id,
        reference_code: referenceCode,
      },
      customerData: {
        email: params.email,
        name: params.name,
        userId: params.userId,
      },
    });

    if (!checkoutSession.formFields) {
      throw new BillingError('PayU checkout session is missing form fields', 'PAYU_CHECKOUT_MALFORMED');
    }

    const { data: subscription, error: subscriptionError } = await this.supabase
      .from('cadenza_billing_subscriptions')
      .insert({
        user_id: params.userId,
        plan_id: params.plan.id,
        status: 'incomplete',
        provider: 'payu',
        provider_subscription_id: referenceCode,
        provider_customer_id: params.userId,
      })
      .select()
      .single();

    if (subscriptionError || !subscription) {
      throw new BillingError('Failed to create PayU subscription placeholder', 'PAYU_SUBSCRIPTION_FAILED');
    }

    const { error: invoiceError } = await this.supabase.from('cadenza_billing_invoices').insert({
      user_id: params.userId,
      subscription_id: subscription.id,
      provider: 'payu',
      provider_invoice_id: referenceCode,
      amount_cents: params.plan.amountCents,
      currency: params.plan.currency,
      status: 'open',
      issued_at: new Date().toISOString(),
    });

    if (invoiceError) {
      throw new BillingError('Failed to create PayU invoice placeholder', 'PAYU_INVOICE_FAILED');
    }

    return {
      subscriptionId: subscription.id,
      providerSubscriptionId: referenceCode,
      status: 'incomplete',
      checkoutSession: {
        provider: 'payu',
        sessionId: checkoutSession.sessionId,
        url: checkoutSession.url,
        formFields: checkoutSession.formFields,
      },
    };
  }

  /**
   * Update a subscription
   */
  async updateSubscription(request: UpdateSubscriptionRequest): Promise<void> {
    const { subscriptionId, planId, quantity, cancelAtPeriodEnd } = request;
    let { prorationBehavior } = request;

    // Get existing subscription
    const { data: subscription, error: fetchError } = await this.supabase
      .from('cadenza_billing_subscriptions')
      .select('*')
      .eq('id', subscriptionId)
      .single();

    if (fetchError || !subscription) {
      throw new SubscriptionNotFoundError(subscriptionId);
    }

    // Explicit proration when changing quantity (Stripe adapter requires it).
    if (quantity != null && !prorationBehavior) {
      const currentQty = (subscription.quantity as number | null) ?? 1;
      prorationBehavior = quantity > currentQty ? 'create_prorations' : 'none';
    }

    // Get Stripe price ID if changing plan
    let stripePriceId: string | undefined;
    if (planId) {
      const plan = await this.getPlan(planId);
      // Prefer Stripe lookup_key (same as Checkout); fall back to stored provider_price_map.
      const gw = this.gateway as PaymentGateway & {
        resolveStripePriceId?: (
          planId: string,
          storedPriceId?: string | null,
          explicitLookupKey?: string
        ) => Promise<string | null>;
        resolvePriceByLookupKey?: (k: string) => Promise<string | null>;
      };
      if (this.gateway.getName() === 'stripe') {
        try {
          if (typeof gw.resolveStripePriceId === 'function') {
            stripePriceId =
              (await gw.resolveStripePriceId(planId, plan.providerPriceMap?.stripe)) ?? undefined;
          } else if (typeof gw.resolvePriceByLookupKey === 'function') {
            const lookupKey = getStripeLookupKey(planId);
            if (lookupKey) {
              stripePriceId = (await gw.resolvePriceByLookupKey(lookupKey)) ?? undefined;
            }
            stripePriceId = stripePriceId ?? plan.providerPriceMap?.stripe;
          }
        } catch (error) {
          console.warn('Lookup key resolution failed, falling back to provider_price_map:', error);
          stripePriceId = plan.providerPriceMap?.stripe;
        }
      }
      stripePriceId = stripePriceId ?? plan.providerPriceMap?.stripe;
      if (!stripePriceId) {
        throw new BillingError('Stripe price ID not configured for this plan', 'PRICE_ID_NOT_FOUND');
      }
    }

    // Update via gateway (pass Stripe price ID, not our internal plan ID)
    let result;
    try {
      result = await this.gateway.updateSubscription(subscription.provider_subscription_id, {
        planId: stripePriceId,
        quantity,
        prorationBehavior,
        cancelAtPeriodEnd,
        ...(planId ? { metadata: { plan_id: planId } } : {}),
      });
    } catch (error) {
      // If we are trying to change plans, we can't bypass the gateway
      if (planId) {
        throw error;
      }

      // If just toggling cancel status (resume/cancel) and gateway doesn't support it (PayU),
      // we update local state only.
      if (error instanceof PaymentGatewayError || (error instanceof Error && error.message.includes('not supported'))) {
        console.warn('Gateway update not supported or failed, proceeding with local update:', error);
        // Mock result for local update only
        result = {
          providerSubscriptionId: subscription.provider_subscription_id,
          status: subscription.status,
          currentPeriodEnd: subscription.current_period_end ? new Date(subscription.current_period_end as string) : undefined
        };
      } else {
        throw error;
      }
    }

    // Update database with new values from gateway
    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (planId) updates.plan_id = planId;
    if (quantity != null) updates.quantity = quantity;
    if (cancelAtPeriodEnd !== undefined) updates.cancel_at_period_end = cancelAtPeriodEnd;
    if (result?.currentPeriodStart) updates.current_period_start = result.currentPeriodStart.toISOString();
    if (result?.currentPeriodEnd) updates.current_period_end = result.currentPeriodEnd.toISOString();

    console.log('Updating subscription in database:', {
      subscriptionId,
      updates
    });

    const { error: updateError } = await this.supabase
      .from('cadenza_billing_subscriptions')
      .update(updates)
      .eq('id', subscriptionId);

    if (updateError) {
      throw new BillingError('Failed to update subscription', 'UPDATE_SUBSCRIPTION_FAILED');
    }
  }

  /**
   * Cancel a subscription
   */
  async cancelSubscription(request: CancelSubscriptionRequest): Promise<void> {
    const { subscriptionId, atPeriodEnd = true } = request;

    // Get existing subscription
    const { data: subscription, error: fetchError } = await this.supabase
      .from('cadenza_billing_subscriptions')
      .select('*')
      .eq('id', subscriptionId)
      .single();

    if (fetchError || !subscription) {
      throw new SubscriptionNotFoundError(subscriptionId);
    }

    // Cancel via gateway
    try {
      await this.gateway.cancelSubscription(subscription.provider_subscription_id, atPeriodEnd);
    } catch (error) {
      // If the gateway doesn't support cancellation (e.g. PayU), we still want to 
      // update our local state to stop future renewals/access.
      if (error instanceof PaymentGatewayError || (error instanceof Error && error.message.includes('not supported'))) {
        console.warn('Gateway cancellation not supported or failed, proceeding with local cancellation:', error);
      } else {
        throw error;
      }
    }

    // Update database
    const updates: Record<string, unknown> = {
      cancel_at_period_end: atPeriodEnd,
      updated_at: new Date().toISOString(),
    };

    if (!atPeriodEnd) {
      updates.status = 'canceled';
      updates.canceled_at = new Date().toISOString();
    } else if (!subscription.current_period_end) {
      // If current_period_end is not set (e.g. PayU subscriptions), compute it
      // based on the plan's billing interval from the most recent invoice paid_at or creation date
      const { data: latestInvoice } = await this.supabase
        .from('cadenza_billing_invoices')
        .select('paid_at')
        .eq('subscription_id', subscriptionId)
        .eq('status', 'paid')
        .order('paid_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      const { data: plan } = await this.supabase
        .from('cadenza_billing_plans')
        .select('interval')
        .eq('id', subscription.plan_id)
        .single();

      const baseDate = latestInvoice?.paid_at
        ? new Date(latestInvoice.paid_at as string)
        : new Date(subscription.created_at as string);

      const periodEnd = new Date(baseDate);
      if (plan?.interval === 'year') {
        periodEnd.setFullYear(periodEnd.getFullYear() + 1);
      } else {
        periodEnd.setMonth(periodEnd.getMonth() + 1);
      }

      updates.current_period_end = periodEnd.toISOString();
    }

    const { error: updateError } = await this.supabase
      .from('cadenza_billing_subscriptions')
      .update(updates)
      .eq('id', subscriptionId);

    if (updateError) {
      throw new BillingError('Failed to cancel subscription', 'CANCEL_SUBSCRIPTION_FAILED');
    }
  }

  /**
   * Handle a normalized webhook event
   */
  async handleWebhookEvent(event: NormalizedEvent): Promise<void> {
    // Store the webhook event
    await this.storeWebhookEvent(event);

    // Process based on event type
    switch (event.type) {
      case 'subscription.created':
      case 'subscription.updated':
        await this.handleSubscriptionEvent(event.data as SubscriptionEventData);
        break;
      case 'subscription.canceled':
        await this.handleSubscriptionCanceled(event.data as SubscriptionEventData, event.id);
        break;
      case 'subscription.trial_will_end':
        await this.handleTrialWillEnd(event.data as SubscriptionEventData, event.id);
        break;
      case 'invoice.paid':
        await this.handleInvoicePaid(event.data as InvoiceEventData);
        break;
      case 'invoice.payment_failed':
        await this.handleInvoicePaymentFailed(event.data as InvoiceEventData, event.id);
        break;
      case 'payment_method.attached':
        await this.handlePaymentMethodAttached(event.data as PaymentMethodEventData);
        break;
      default:
        console.log(`Unhandled webhook event type: ${event.type}`);
    }
  }

  /**
   * Cancel past_due subscriptions whose grace window has ended.
   * Idempotent: Stripe cancel then DB cancel + free tier; safe to re-run if DB lagged.
   */
  async processExpiredGracePeriods(): Promise<{
    processed: number;
    skipped: number;
    errors: string[];
  }> {
    const nowIso = new Date().toISOString();
    const { data: expired, error } = await this.supabase
      .from('cadenza_billing_subscriptions')
      .select(
        'id, user_id, provider, provider_subscription_id, status, grace_period_ends_at',
      )
      .eq('status', 'past_due')
      .not('grace_period_ends_at', 'is', null)
      .lt('grace_period_ends_at', nowIso);

    if (error) {
      throw new BillingError(
        'Failed to query expired grace subscriptions',
        'GRACE_EXPIRY_QUERY_FAILED',
      );
    }

    let processed = 0;
    const errors: string[] = [];

    for (const sub of expired ?? []) {
      const userId = sub.user_id as string;
      const providerSubId = sub.provider_subscription_id as string | null;

      try {
        if (
          providerSubId &&
          sub.provider === this.gateway.getName() &&
          !String(providerSubId).startsWith('free_')
        ) {
          try {
            await this.gateway.cancelSubscription(providerSubId, false);
          } catch (cancelErr) {
            // Already canceled in Stripe is OK — continue so DB stays consistent.
            console.warn(
              'Grace expiry: gateway cancel (continuing):',
              cancelErr instanceof Error ? cancelErr.message : cancelErr,
            );
          }
        }

        const { data: updated, error: updErr } = await this.supabase
          .from('cadenza_billing_subscriptions')
          .update({
            status: 'canceled',
            canceled_at: nowIso,
            updated_at: nowIso,
          })
          .eq('id', sub.id)
          .eq('status', 'past_due')
          .select('id')
          .maybeSingle();

        if (updErr) {
          errors.push(`${sub.id}: ${updErr.message}`);
          continue;
        }

        // Row already canceled by a concurrent run — still ensure free tier
        await this.syncCompanySubscriptionTier(userId, 'plan_free', 'free');
        await this.ensureFreeSubscription(userId);
        if (updated) processed += 1;
      } catch (e) {
        errors.push(
          `${sub.id}: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
    }

    return { processed, skipped: 0, errors };
  }

  /**
   * Store webhook event for idempotency and audit
   */
  private async storeWebhookEvent(event: NormalizedEvent): Promise<void> {
    if (event.id) {
      const { data: existing } = await this.supabase
        .from('cadenza_billing_webhook_events')
        .select('id')
        .eq('provider', event.provider)
        .eq('provider_event_id', event.id)
        .maybeSingle();

      if (existing) return;
    }

    await this.supabase.from('cadenza_billing_webhook_events').insert({
      provider: event.provider,
      type: event.type,
      provider_event_id: event.id,
      raw: event.raw as Record<string, unknown>,
      handled: true,
      handled_at: new Date().toISOString(),
    });
  }

  private async resolveUserIdFromCustomer(customerId: string): Promise<string | null> {
    const { data: paymentMethod } = await this.supabase
      .from('cadenza_billing_payment_methods')
      .select('user_id')
      .eq('provider_customer_id', customerId)
      .limit(1)
      .maybeSingle();

    if (paymentMethod?.user_id) return paymentMethod.user_id;

    const { data: subscription } = await this.supabase
      .from('cadenza_billing_subscriptions')
      .select('user_id')
      .eq('provider_customer_id', customerId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    return subscription?.user_id ?? null;
  }

  private async resolvePlanIdFromStripePrice(stripePriceId: string): Promise<string | undefined> {
    // Prefer mapping via the Stripe price's lookup_key (stable across price rotations).
    const gw = this.gateway as PaymentGateway & {
      getLookupKeyForPriceId?: (priceId: string) => Promise<string | null>;
    };
    if (typeof gw.getLookupKeyForPriceId === 'function') {
      try {
        const lookupKey = await gw.getLookupKeyForPriceId(stripePriceId);
        if (lookupKey) {
          const planId = planIdFromStripeLookupKey(lookupKey);
          if (planId) {
            return planId;
          }
        }
      } catch (error) {
        console.warn('Failed to resolve plan via Stripe lookup_key:', error);
      }
    }

    // Fall back to stored provider_price_map (useful in test mode without lookup keys).
    const { data: plans } = await this.supabase
      .from('cadenza_billing_plans')
      .select('id, provider_price_map');

    const match = (plans ?? []).find(
      (p) => (p.provider_price_map as Record<string, string> | null)?.stripe === stripePriceId,
    );
    return match?.id;
  }

  private async cancelStaleSubscriptionsForUser(userId: string): Promise<void> {
    const { data: existing } = await this.supabase
      .from('cadenza_billing_subscriptions')
      .select('id, provider, provider_subscription_id, status')
      .eq('user_id', userId)
      .in('status', ['active', 'trialing', 'past_due', 'incomplete']);

    if (!existing?.length) return;

    for (const sub of existing) {
      if (sub.provider === this.gateway.getName() && sub.provider_subscription_id) {
        try {
          await this.gateway.cancelSubscription(sub.provider_subscription_id, false);
        } catch (error) {
          console.warn('Failed to cancel prior subscription in gateway:', error);
        }
      }
    }

    await this.supabase
      .from('cadenza_billing_subscriptions')
      .update({ status: 'canceled', updated_at: new Date().toISOString() })
      .eq('user_id', userId)
      .in('status', ['active', 'trialing', 'past_due', 'incomplete']);
  }

  /**
   * Sync cadenza_companies.subscription_tier from a billing plan id.
   * Used by checkout / subscription webhooks and Free onboarding helpers.
   */
  async syncCompanySubscriptionTier(
    userId: string,
    planId: string,
    tierOverride?: SubscriptionTier,
  ): Promise<void> {
    const tier = tierOverride ?? mapPlanToTier(planId);
    if (!tier) {
      console.warn('No subscription_tier mapping for plan:', planId);
      return;
    }

    const { data: profile, error: profileError } = await this.supabase
      .from('cadenza_profiles')
      .select('company_id')
      .eq('id', userId)
      .maybeSingle();

    if (profileError || !profile?.company_id) {
      console.warn('Cannot sync subscription_tier: no company for user', userId);
      return;
    }

    const { error } = await this.supabase
      .from('cadenza_companies')
      .update({
        subscription_tier: tier,
        updated_at: new Date().toISOString(),
      })
      .eq('id', profile.company_id);

    if (error) {
      logError('Failed to sync company subscription_tier:', error.message);
    }
  }

  /**
   * Handle subscription created/updated events
   * (checkout.session.completed → subscription.created; customer.subscription.updated)
   */
  private async handleSubscriptionEvent(data: SubscriptionEventData): Promise<void> {
    let userId = data.userId;

    if (!userId) {
      userId = (await this.resolveUserIdFromCustomer(data.customerId)) ?? undefined;
      if (!userId) {
        logError('No user found for customer:', data.customerId);
        return;
      }
    }

    let planId = data.planId;
    if (!planId && data.stripePriceId) {
      planId = await this.resolvePlanIdFromStripePrice(data.stripePriceId);
    }

    const upsertPayload: Record<string, unknown> = {
      user_id: userId,
      provider_subscription_id: data.subscriptionId,
      status: data.status,
      current_period_start: data.currentPeriodStart,
      current_period_end: data.currentPeriodEnd,
      cancel_at_period_end: data.cancelAtPeriodEnd || false,
      provider: this.gateway.getName(),
      provider_customer_id: data.customerId,
      updated_at: new Date().toISOString(),
    };

    if (planId) upsertPayload.plan_id = planId;
    if (data.quantity != null) upsertPayload.quantity = data.quantity;

    // KAN-272: checkout.session.completed carries no period and only a session-level
    // payment status (a no-card trial reports `paid` on older API versions). If the
    // subscription row already exists, the customer.subscription.* event is authoritative.
    if (!data.currentPeriodStart && !data.currentPeriodEnd) {
      const { data: existingRow } = await this.supabase
        .from('cadenza_billing_subscriptions')
        .select('id')
        .eq('provider_subscription_id', data.subscriptionId)
        .maybeSingle();
      if (existingRow) {
        delete upsertPayload.status;
        delete upsertPayload.current_period_start;
        delete upsertPayload.current_period_end;
      }
    }

    const { error } = await this.supabase
      .from('cadenza_billing_subscriptions')
      .upsert(upsertPayload, { onConflict: 'provider_subscription_id' });

    if (error) {
      logError('Failed to upsert subscription from webhook:', error.message);
      throw new BillingError('Failed to upsert subscription', 'WEBHOOK_SUBSCRIPTION_FAILED');
    }

    if (planId) {
      await this.syncCompanySubscriptionTier(userId, planId);
      // Drop any lingering Free rows so getUserSubscription resolves the paid plan.
      if (planId !== 'plan_free') {
        await this.supabase
          .from('cadenza_billing_subscriptions')
          .update({
            status: 'canceled',
            canceled_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq('user_id', userId)
          .eq('plan_id', 'plan_free')
          .in('status', ['active', 'trialing', 'past_due', 'incomplete']);
      }
    }
  }

  /**
   * Handle subscription canceled event (customer.subscription.deleted → free)
   */
  private async handleSubscriptionCanceled(
    data: SubscriptionEventData,
    eventId?: string,
  ): Promise<void> {
    await this.supabase
      .from('cadenza_billing_subscriptions')
      .update({
        status: 'canceled',
        canceled_at: data.canceledAt || new Date().toISOString(),
        payment_failed_at: null,
        grace_period_ends_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq('provider_subscription_id', data.subscriptionId);

    let userId = data.userId;
    if (!userId) {
      userId = (await this.resolveUserIdFromCustomer(data.customerId)) ?? undefined;
    }
    if (!userId) {
      const { data: sub } = await this.supabase
        .from('cadenza_billing_subscriptions')
        .select('user_id')
        .eq('provider_subscription_id', data.subscriptionId)
        .maybeSingle();
      userId = (sub?.user_id as string | undefined) ?? undefined;
    }
    if (userId) {
      await this.syncCompanySubscriptionTier(userId, 'plan_free', 'free');
      // Start a fresh Free period so post-cancel accounts are not immediately read-only.
      await this.ensureFreeSubscription(userId);
      await this.sendBillingEmailToPayer(userId, (to, locale) =>
        sendSubscriptionCanceledEmail({
          to,
          locale,
          idempotencyKey: `billing/subscription-canceled/${data.subscriptionId}`,
          eventId,
        }),
      );
    }
  }

  /**
   * customer.subscription.trial_will_end — notify payer (gated by BILLING_TRIAL_EMAILS_ENABLED)
   */
  private async handleTrialWillEnd(
    data: SubscriptionEventData,
    eventId?: string,
  ): Promise<void> {
    if (!trialEmailsEnabled()) {
      return;
    }

    let userId = data.userId;
    if (!userId) {
      userId = (await this.resolveUserIdFromCustomer(data.customerId)) ?? undefined;
    }
    if (!userId) return;

    await this.sendBillingEmailToPayer(userId, (to, locale) =>
      sendTrialEndingEmail({
        to,
        locale,
        trialEndsAt: data.currentPeriodEnd ?? null,
        eventId,
      }),
    );
  }

  /**
   * Resume a paused Stripe subscription when a card is added. Idempotent;
   * swallows "not paused" Stripe errors with a warning.
   */
  async resumeSubscriptionIfPaused(userId: string): Promise<void> {
    const { resolveCompanyBillingUserId } = await import('@/lib/company-billing-user');
    const billingUserId = await resolveCompanyBillingUserId(this.supabase, userId);

    const { data: paused } = await this.supabase
      .from('cadenza_billing_subscriptions')
      .select('*')
      .eq('user_id', billingUserId)
      .eq('status', 'paused')
      .neq('plan_id', 'plan_free')
      .eq('provider', 'stripe')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!paused?.provider_subscription_id) {
      return;
    }

    try {
      const result = await this.gateway.resumeSubscription(
        paused.provider_subscription_id as string,
      );
      const updates: Record<string, unknown> = {
        status: result.status,
        updated_at: new Date().toISOString(),
      };
      if (result.currentPeriodStart) {
        updates.current_period_start = result.currentPeriodStart.toISOString();
      }
      if (result.currentPeriodEnd) {
        updates.current_period_end = result.currentPeriodEnd.toISOString();
      }
      await this.supabase
        .from('cadenza_billing_subscriptions')
        .update(updates)
        .eq('id', paused.id);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/not paused|already.*active|cannot resume/i.test(message)) {
        console.warn('resumeSubscriptionIfPaused: not paused (ignored):', message);
        return;
      }
      throw error;
    }
  }

  /**
   * Daily trial reminder emails (days 23 and 28). No-ops when flag is off.
   */
  async processTrialReminders(now: Date = new Date()): Promise<{
    processed: number;
    skipped: number;
    errors: string[];
  }> {
    if (!trialEmailsEnabled()) {
      return { processed: 0, skipped: 0, errors: [] };
    }

    const { data: rows, error } = await this.supabase
      .from('cadenza_billing_subscriptions')
      .select(
        'id, user_id, provider_subscription_id, provider_customer_id, current_period_start, current_period_end',
      )
      .eq('status', 'trialing')
      .eq('provider', 'stripe')
      .neq('plan_id', 'plan_free');

    if (error) {
      throw new BillingError(
        'Failed to query trialing subscriptions',
        'TRIAL_REMINDER_QUERY_FAILED',
      );
    }

    let processed = 0;
    let skipped = 0;
    const errors: string[] = [];

    for (const sub of rows ?? []) {
      const start = sub.current_period_start as string | null;
      if (!start) {
        skipped += 1;
        continue;
      }

      const day = trialDayFromStart(start, now);
      if (day !== 23 && day !== 28) {
        skipped += 1;
        continue;
      }

      const userId = sub.user_id as string;
      const hasPm = await this.userHasPaymentMethod(
        userId,
        (sub.provider_customer_id as string | null) ?? undefined,
      );
      if (hasPm) {
        skipped += 1;
        continue;
      }

      try {
        await this.sendBillingEmailToPayer(userId, (to, locale) =>
          sendTrialReminderEmail({
            to,
            locale,
            trialEndsAt: (sub.current_period_end as string | null) ?? start,
            day,
            subscriptionId: (sub.provider_subscription_id as string) || (sub.id as string),
          }),
        );
        processed += 1;
      } catch (e) {
        errors.push(
          `${sub.id}: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
    }

    return { processed, skipped, errors };
  }

  /**
   * DB payment methods or Stripe customer default → has a card on file.
   */
  async userHasPaymentMethod(
    userId: string,
    providerCustomerId?: string,
  ): Promise<boolean> {
    const { data: pm } = await this.supabase
      .from('cadenza_billing_payment_methods')
      .select('id')
      .eq('user_id', userId)
      .limit(1)
      .maybeSingle();

    if (pm) return true;

    if (!providerCustomerId) return false;

    const gw = this.gateway as PaymentGateway & {
      hasDefaultPaymentMethod?: (customerId: string) => Promise<boolean>;
    };
    if (typeof gw.hasDefaultPaymentMethod !== 'function') return false;
    try {
      return await gw.hasDefaultPaymentMethod(providerCustomerId);
    } catch {
      return false;
    }
  }

  /**
   * Handle invoice paid event
   */
  private async handleInvoicePaid(data: InvoiceEventData): Promise<void> {
    let userId = data.userId;

    if (!userId) {
      userId = (await this.resolveUserIdFromCustomer(data.customerId)) ?? undefined;
    }
    // Stripe invoice payloads have no user metadata — fall back via subscription row
    if (!userId && data.subscriptionId) {
      const { data: sub } = await this.supabase
        .from('cadenza_billing_subscriptions')
        .select('user_id')
        .eq('provider_subscription_id', data.subscriptionId)
        .maybeSingle();
      userId = (sub?.user_id as string | undefined) ?? undefined;
    }

    // Renewal boundary: apply any technician deactivations that reached period end.
    try {
      const { processDueTechnicianDeactivations } = await import('@/lib/seat-management');
      await processDueTechnicianDeactivations(this.supabase);
    } catch (e) {
      console.warn('processDueTechnicianDeactivations on invoice.paid failed:', e);
    }

    let subscriptionId: string | undefined;
    if (data.subscriptionId) {
      const { data: subscription } = await this.supabase
        .from('cadenza_billing_subscriptions')
        .select('id')
        .eq('provider_subscription_id', data.subscriptionId)
        .maybeSingle();

      subscriptionId = subscription?.id;

      // Clear grace / past_due and renew period from invoice lines (don't rely only on subscription.updated)
      const periodUpdate: Record<string, unknown> = {
        payment_failed_at: null,
        grace_period_ends_at: null,
        updated_at: new Date().toISOString(),
      };
      // KAN-272: the $0 invoice that opens a free trial must not flip `trialing` to
      // `active` or overwrite the trial window; subscription events carry the status.
      if ((data.amountCents ?? 0) > 0) {
        periodUpdate.status = 'active';
        if (data.periodStart) periodUpdate.current_period_start = data.periodStart;
        if (data.periodEnd) periodUpdate.current_period_end = data.periodEnd;
      }

      await this.supabase
        .from('cadenza_billing_subscriptions')
        .update(periodUpdate)
        .eq('provider_subscription_id', data.subscriptionId);
    }

    if (!userId) {
      logError('No user found for customer:', data.customerId);
      return;
    }

    const { error } = await this.supabase.from('cadenza_billing_invoices').upsert(
      {
        user_id: userId,
        subscription_id: subscriptionId,
        provider: this.gateway.getName(),
        provider_invoice_id: data.invoiceId,
        amount_cents: data.amountCents,
        currency: data.currency,
        status: 'paid',
        issued_at: data.issuedAt,
        paid_at: data.paidAt || new Date().toISOString(),
      },
      { onConflict: 'provider_invoice_id' },
    );

    if (error) {
      logError('Failed to upsert invoice from webhook:', error.message);
      throw new BillingError('Failed to upsert invoice', 'WEBHOOK_INVOICE_FAILED');
    }
  }

  /**
   * Handle invoice payment failed — start 14-day grace once (never extend).
   */
  private async handleInvoicePaymentFailed(
    data: InvoiceEventData,
    eventId?: string,
  ): Promise<void> {
    if (!data.subscriptionId) {
      console.log('Payment failed for invoice without subscription:', data.invoiceId);
      return;
    }

    const { data: existing } = await this.supabase
      .from('cadenza_billing_subscriptions')
      .select('id, user_id, payment_failed_at, grace_period_ends_at')
      .eq('provider_subscription_id', data.subscriptionId)
      .maybeSingle();

    const now = new Date();
    const nowIso = now.toISOString();
    const graceEnds =
      (existing?.grace_period_ends_at as string | null) ??
      new Date(
        now.getTime() + BILLING_GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000,
      ).toISOString();

    const updates: Record<string, unknown> = {
      status: 'past_due',
      updated_at: nowIso,
    };
    // Only set on first failure — later failures must not extend grace
    if (!existing?.payment_failed_at) {
      updates.payment_failed_at = nowIso;
    }
    if (!existing?.grace_period_ends_at) {
      updates.grace_period_ends_at = graceEnds;
    }

    await this.supabase
      .from('cadenza_billing_subscriptions')
      .update(updates)
      .eq('provider_subscription_id', data.subscriptionId);

    const userId =
      (existing?.user_id as string | undefined) ||
      data.userId ||
      (await this.resolveUserIdFromCustomer(data.customerId)) ||
      undefined;

    if (userId) {
      const effectiveGrace =
        (existing?.grace_period_ends_at as string | null) || graceEnds;
      await this.sendBillingEmailToPayer(userId, (to, locale) =>
        sendPaymentFailedEmail({
          to,
          locale,
          gracePeriodEndsAt: effectiveGrace,
          eventId,
        }),
      );
    }
  }

  /**
   * Resolve company owner/payer email (+ locale if present) and send.
   */
  async sendBillingEmailToPayer(
    userId: string,
    send: (to: string, locale: string) => Promise<boolean>,
  ): Promise<void> {
    try {
      const { data: profile } = await this.supabase
        .from('cadenza_profiles')
        .select('company_id, email')
        .eq('id', userId)
        .maybeSingle();

      let payerId = userId;
      let email = (profile?.email as string | undefined) || undefined;

      if (profile?.company_id) {
        const { data: owner } = await this.supabase
          .from('cadenza_profiles')
          .select('id, email')
          .eq('company_id', profile.company_id)
          .eq('role', 'owner')
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle();
        if (owner?.id) {
          payerId = owner.id as string;
          email = (owner.email as string | undefined) || email;
        }
      }

      if (!email) {
        const info = await this.getUserEmailAndName(payerId);
        email = info.email;
      }

      let locale = 'en';
      try {
        const { data: authUser } = await this.supabase.auth.admin.getUserById(payerId);
        const metaLocale =
          (authUser?.user?.user_metadata?.locale as string | undefined) ||
          (authUser?.user?.user_metadata?.preferred_locale as string | undefined);
        if (metaLocale) locale = metaLocale;
      } catch {
        // ignore — default en
      }

      if (email) {
        await send(email, locale);
      }
    } catch (e) {
      logError(
        'Failed to send billing email:',
        e instanceof Error ? e.message : e,
      );
    }
  }

  /**
   * Handle payment method attached event — resume paused trial if needed
   */
  private async handlePaymentMethodAttached(data: PaymentMethodEventData): Promise<void> {
    console.log('Payment method attached:', data.paymentMethodId);
    const userId = await this.resolveUserIdFromCustomer(data.customerId);
    if (!userId) return;

    const { data: paused } = await this.supabase
      .from('cadenza_billing_subscriptions')
      .select('id')
      .eq('user_id', userId)
      .eq('status', 'paused')
      .neq('plan_id', 'plan_free')
      .limit(1)
      .maybeSingle();

    if (paused) {
      await this.resumeSubscriptionIfPaused(userId);
    }
  }

  /**
   * Map database plan to domain model
   */
  private mapPlanFromDb(data: Record<string, unknown>): PlanDefinition {
    return {
      id: data.id as string,
      name: data.name as string,
      currency: data.currency as PlanDefinition['currency'],
      amountCents: data.amount_cents as number,
      interval: data.interval as PlanDefinition['interval'],
      features: data.features as PlanDefinition['features'],
      providerPriceMap: data.provider_price_map as PlanDefinition['providerPriceMap'],
      pricingModel: (data.pricing_model as PlanDefinition['pricingModel']) ?? 'flat',
    };
  }

  /**
   * Map database subscription to domain model
   */
  private mapSubscriptionFromDb(data: Record<string, unknown>): Subscription {
    return {
      id: data.id as string,
      userId: data.user_id as string,
      planId: data.plan_id as string,
      status: data.status as Subscription['status'],
      provider: data.provider as Subscription['provider'],
      providerSubscriptionId: data.provider_subscription_id as string,
      providerCustomerId: data.provider_customer_id as string | undefined,
      quantity: (data.quantity as number | undefined) ?? 1,
      currentPeriodStart: data.current_period_start ? new Date(data.current_period_start as string) : undefined,
      currentPeriodEnd: data.current_period_end ? new Date(data.current_period_end as string) : undefined,
      cancelAtPeriodEnd: data.cancel_at_period_end as boolean,
      canceledAt: data.canceled_at ? new Date(data.canceled_at as string) : undefined,
      paymentFailedAt: data.payment_failed_at
        ? new Date(data.payment_failed_at as string)
        : undefined,
      gracePeriodEndsAt: data.grace_period_ends_at
        ? new Date(data.grace_period_ends_at as string)
        : undefined,
      createdAt: new Date(data.created_at as string),
      updatedAt: new Date(data.updated_at as string),
    };
  }

  /**
   * Map database payment method to domain model
   */
  private mapPaymentMethodFromDb(data: Record<string, unknown>): PaymentMethod {
    const brand = data.brand as string | undefined;
    const last4 = data.last4 as string | undefined;
    const expMonth = data.exp_month as number | undefined;
    const expYear = data.exp_year as number | undefined;

    return {
      id: data.id as string,
      userId: data.user_id as string,
      provider: data.provider as PaymentMethod['provider'],
      providerCustomerId: data.provider_customer_id as string,
      token: data.token as string,
      type: 'card', // Payment type
      // Include nested card object for UI compatibility
      card: brand && last4 && expMonth && expYear ? {
        brand,
        last4,
        expMonth,
        expYear,
      } : undefined,
      // Also keep flat properties for backward compatibility
      brand,
      last4,
      expMonth,
      expYear,
      isDefault: data.is_default as boolean,
      createdAt: new Date(data.created_at as string),
      updatedAt: new Date(data.updated_at as string),
    };
  }

  /**
   * Map database invoice to domain model
   */
  private mapInvoiceFromDb(data: Record<string, unknown>): Invoice {
    return {
      id: data.id as string,
      userId: data.user_id as string,
      subscriptionId: data.subscription_id as string | undefined,
      provider: data.provider as Invoice['provider'],
      providerInvoiceId: data.provider_invoice_id as string,
      amountCents: data.amount_cents as number,
      currency: data.currency as Invoice['currency'],
      status: data.status as Invoice['status'],
      issuedAt: new Date(data.issued_at as string),
      paidAt: data.paid_at ? new Date(data.paid_at as string) : undefined,
      createdAt: new Date(data.created_at as string),
      updatedAt: new Date(data.updated_at as string),
    };
  }
}
