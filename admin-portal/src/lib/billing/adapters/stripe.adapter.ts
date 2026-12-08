/**
 * Stripe Adapter
 * Implementation of PaymentGateway interface for Stripe
 */

import Stripe from 'stripe';
import type {
  PaymentGateway,
  CreateCustomerParams,
  CreateSubscriptionParams,
  SubscriptionResult,
  InvoiceData,
} from '../gateway.interface';
import type {
  CustomerRef,
  PaymentMethodToken,
  PaymentProvider,
} from '../types';
import { getStripeLookupKey } from '../stripe-lookup-keys';
import {
  getCachedLookupKey,
  getCachedPriceId,
  setCachedPriceMapping,
} from '../stripe-price-cache';

export class StripeAdapter implements PaymentGateway {
  private stripe: Stripe;

  constructor(secretKey: string) {
    if (!secretKey) {
      throw new Error('Stripe secret key is required');
    }

    this.stripe = new Stripe(secretKey, {
      apiVersion: '2025-09-30.clover',
      typescript: true,
    });
  }

  getName(): PaymentProvider {
    return 'stripe';
  }

  async createCustomer(params: CreateCustomerParams): Promise<CustomerRef> {
    try {
      const customer = await this.stripe.customers.create({
        email: params.email,
        name: params.name,
        metadata: {
          ...params.metadata,
          user_id: params.userId,
        },
      });

      return {
        provider: 'stripe',
        providerCustomerId: customer.id,
      };
    } catch (error) {
      throw this.handleStripeError(error, 'Failed to create customer');
    }
  }

  async getOrCreateCustomer(params: CreateCustomerParams): Promise<CustomerRef> {
    try {
      // Search for existing customer by email
      const customers = await this.stripe.customers.list({
        email: params.email,
        limit: 1,
      });

      if (customers.data.length > 0) {
        return {
          provider: 'stripe',
          providerCustomerId: customers.data[0].id,
        };
      }

      // Create new customer if not found
      return await this.createCustomer(params);
    } catch (error) {
      throw this.handleStripeError(error, 'Failed to get or create customer');
    }
  }

  async attachPaymentMethod(
    customer: CustomerRef,
    method: PaymentMethodToken
  ): Promise<PaymentMethodToken> {
    try {
      // Attach payment method to customer
      const paymentMethod = await this.stripe.paymentMethods.attach(method.token, {
        customer: customer.providerCustomerId,
      });

      return {
        provider: 'stripe',
        token: paymentMethod.id,
        brand: paymentMethod.card?.brand,
        last4: paymentMethod.card?.last4,
        expMonth: paymentMethod.card?.exp_month,
        expYear: paymentMethod.card?.exp_year,
      };
    } catch (error) {
      throw this.handleStripeError(error, 'Failed to attach payment method');
    }
  }

  async setDefaultPaymentMethod(
    customer: CustomerRef,
    paymentMethodId: string
  ): Promise<void> {
    try {
      await this.stripe.customers.update(customer.providerCustomerId, {
        invoice_settings: {
          default_payment_method: paymentMethodId,
        },
      });
    } catch (error) {
      throw this.handleStripeError(error, 'Failed to set default payment method');
    }
  }

  async detachPaymentMethod(paymentMethodId: string): Promise<void> {
    try {
      await this.stripe.paymentMethods.detach(paymentMethodId);
    } catch (error) {
      throw this.handleStripeError(error, 'Failed to detach payment method');
    }
  }

  async createSubscription(
    params: CreateSubscriptionParams
  ): Promise<SubscriptionResult> {
    try {
      const { customer, plan, paymentMethod, trialDays, quantity = 1, metadata } = params;

      const priceId = await this.resolveStripePriceId(plan.id, plan.providerPriceMap?.stripe);
      if (!priceId) {
        throw new Error('Stripe price ID not configured for this plan');
      }

      const subscriptionParams: Stripe.SubscriptionCreateParams = {
        customer: customer.providerCustomerId,
        items: [{ price: priceId, quantity }],
        metadata: metadata || {},
        // Allow automatic payment with default payment method
        payment_behavior: 'error_if_incomplete',
        payment_settings: { save_default_payment_method: 'on_subscription' },
        expand: ['latest_invoice.payment_intent'],
      };

      // Add default payment method if provided (required for non-trial subscriptions)
      if (paymentMethod) {
        subscriptionParams.default_payment_method = paymentMethod.token;
      }

      // Add trial period if specified (payment method optional; pause at end if missing)
      if (trialDays && trialDays > 0) {
        subscriptionParams.trial_period_days = trialDays;
        subscriptionParams.trial_settings = {
          end_behavior: { missing_payment_method: 'pause' },
        };
      }

      const subscription = await this.stripe.subscriptions.create(subscriptionParams);

      // Extract current period from subscription (Stripe uses Unix timestamps)
      const periodStart = (subscription as Stripe.Subscription & { current_period_start?: number }).current_period_start;
      const periodEnd = this.extractPeriodEnd(subscription);

      // Extract client secret for confirmation
      let clientSecret: string | undefined;
      if (subscription.latest_invoice && typeof subscription.latest_invoice !== 'string') {
        const invoice = subscription.latest_invoice as Stripe.Invoice & { payment_intent?: Stripe.PaymentIntent | string };
        if (invoice.payment_intent && typeof invoice.payment_intent !== 'string') {
          clientSecret = invoice.payment_intent.client_secret ?? undefined;
        }
      }

      return {
        providerSubscriptionId: subscription.id,
        status: subscription.status,
        currentPeriodStart: periodStart ? new Date(periodStart * 1000) : undefined,
        currentPeriodEnd: new Date(periodEnd * 1000),
        clientSecret,
      };
    } catch (error) {
      throw this.handleStripeError(error, 'Failed to create subscription');
    }
  }

  async updateSubscription(
    providerSubscriptionId: string,
    params: {
      planId?: string;
      quantity?: number;
      prorationBehavior?: 'create_prorations' | 'none' | 'always_invoice';
      cancelAtPeriodEnd?: boolean;
      metadata?: Record<string, string>;
    }
  ): Promise<SubscriptionResult> {
    if (params.quantity != null && !params.prorationBehavior) {
      throw new Error(
        'prorationBehavior is required when updating subscription quantity (create_prorations | none | always_invoice)'
      );
    }

    try {
      const updateParams: Stripe.SubscriptionUpdateParams = {};
      const existing = await this.stripe.subscriptions.retrieve(providerSubscriptionId);
      const itemId = existing.items.data[0]?.id;

      if (params.planId && itemId) {
        updateParams.items = [
          {
            id: itemId,
            price: params.planId,
            ...(params.quantity != null ? { quantity: params.quantity } : {}),
          },
        ];
      } else if (params.quantity != null && itemId) {
        updateParams.items = [{ id: itemId, quantity: params.quantity }];
      }

      if (params.quantity != null && params.prorationBehavior) {
        updateParams.proration_behavior = params.prorationBehavior;
      }

      // Keep subscription metadata (plan_id) in sync so webhooks don't revert plan changes
      if (params.metadata) {
        updateParams.metadata = { ...(existing.metadata ?? {}), ...params.metadata };
      }

      // Update cancel at period end if provided
      if (params.cancelAtPeriodEnd !== undefined) {
        updateParams.cancel_at_period_end = params.cancelAtPeriodEnd;
      }

      const subscription = await this.stripe.subscriptions.update(
        providerSubscriptionId,
        updateParams
      );

      console.log('Updated subscription from Stripe:', {
        id: subscription.id,
        status: subscription.status,
        current_period_end: (subscription as Stripe.Subscription & { current_period_end?: number }).current_period_end,
        billing_cycle_anchor: subscription.billing_cycle_anchor,
        items: subscription.items.data.map(item => ({
          price: item.price.id,
          interval: item.price.recurring?.interval,
          interval_count: item.price.recurring?.interval_count
        }))
      });

      const periodEnd = this.extractPeriodEnd(subscription);
      const periodStart = (subscription as Stripe.Subscription & { current_period_start?: number }).current_period_start;

      console.log('Calculated period end timestamp:', periodEnd);
      console.log('Calculated period end date:', new Date(periodEnd * 1000));

      return {
        providerSubscriptionId: subscription.id,
        status: subscription.status,
        currentPeriodStart: periodStart ? new Date(periodStart * 1000) : undefined,
        currentPeriodEnd: new Date(periodEnd * 1000),
      };
    } catch (error) {
      throw this.handleStripeError(error, 'Failed to update subscription');
    }
  }

  async cancelSubscription(
    providerSubscriptionId: string,
    atPeriodEnd = true
  ): Promise<void> {
    try {
      if (atPeriodEnd) {
        await this.stripe.subscriptions.update(providerSubscriptionId, {
          cancel_at_period_end: true,
        });
      } else {
        await this.stripe.subscriptions.cancel(providerSubscriptionId);
      }
    } catch (error) {
      throw this.handleStripeError(error, 'Failed to cancel subscription');
    }
  }

  async reactivateSubscription(
    providerSubscriptionId: string
  ): Promise<SubscriptionResult> {
    try {
      const subscription = await this.stripe.subscriptions.update(providerSubscriptionId, {
        cancel_at_period_end: false,
      });

      const periodEnd = this.extractPeriodEnd(subscription);

      return {
        providerSubscriptionId: subscription.id,
        status: subscription.status,
        currentPeriodEnd: new Date(periodEnd * 1000),
      };
    } catch (error) {
      throw this.handleStripeError(error, 'Failed to reactivate subscription');
    }
  }

  async resumeSubscription(
    providerSubscriptionId: string
  ): Promise<SubscriptionResult> {
    try {
      let subscription = await this.stripe.subscriptions.resume(providerSubscriptionId, {
        billing_cycle_anchor: 'now',
      });

      // KAN-272: resume opens the first invoice but Stripe does not attempt it right away,
      // leaving the subscription paused with a pending update. Pay it now with the
      // customer's default card so access resumes immediately.
      const latestInvoiceId =
        typeof subscription.latest_invoice === 'string'
          ? subscription.latest_invoice
          : subscription.latest_invoice?.id;
      if (subscription.status === 'paused' && latestInvoiceId) {
        let invoice = await this.stripe.invoices.retrieve(latestInvoiceId);
        if (invoice.status === 'draft') {
          invoice = await this.stripe.invoices.finalizeInvoice(latestInvoiceId);
        }
        if (invoice.status === 'open') {
          await this.stripe.invoices.pay(latestInvoiceId);
        }
        subscription = await this.stripe.subscriptions.retrieve(providerSubscriptionId);
      }

      const periodEnd = this.extractPeriodEnd(subscription);
      const periodStart = (
        subscription as Stripe.Subscription & { current_period_start?: number }
      ).current_period_start;

      return {
        providerSubscriptionId: subscription.id,
        status: subscription.status,
        currentPeriodStart: periodStart ? new Date(periodStart * 1000) : undefined,
        currentPeriodEnd: new Date(periodEnd * 1000),
      };
    } catch (error) {
      throw this.handleStripeError(error, 'Failed to resume subscription');
    }
  }

  /**
   * Whether the Stripe customer has a default invoice payment method.
   * Tolerates API errors → false.
   */
  async hasDefaultPaymentMethod(customerId: string): Promise<boolean> {
    try {
      const customer = await this.stripe.customers.retrieve(customerId);
      if (customer.deleted) return false;
      return !!customer.invoice_settings?.default_payment_method;
    } catch {
      return false;
    }
  }

  async getInvoices(customer: CustomerRef, limit = 10): Promise<InvoiceData[]> {
    try {
      const invoices = await this.stripe.invoices.list({
        customer: customer.providerCustomerId,
        limit,
      });

      return invoices.data.map((invoice) => {
        const invData = invoice as unknown as Record<string, unknown>;
        const statusTrans = (invData.status_transitions || invData.statusTransitions) as Record<string, unknown> | undefined;
        return {
          id: invoice.id,
          number: invoice.number || undefined,
          amountCents: (invData.amount_paid as number) || 0,
          amountDue: invoice.amount_due || 0,
          currency: invoice.currency.toUpperCase() as InvoiceData['currency'],
          status: this.mapInvoiceStatus(invoice.status),
          createdAt: new Date(invoice.created * 1000).toISOString(),
          paidAt: statusTrans?.paid_at
            ? new Date((statusTrans.paid_at as number) * 1000).toISOString()
            : undefined,
          hostedInvoiceUrl: invoice.hosted_invoice_url || undefined,
          invoicePdf: invoice.invoice_pdf || undefined,
        };
      });
    } catch (error) {
      throw this.handleStripeError(error, 'Failed to fetch invoices');
    }
  }

  async getInvoice(providerInvoiceId: string): Promise<InvoiceData> {
    try {
      const invoice = await this.stripe.invoices.retrieve(providerInvoiceId);

      const invData = invoice as unknown as Record<string, unknown>;
      const statusTrans = (invData.status_transitions || invData.statusTransitions) as Record<string, unknown> | undefined;
      return {
        id: invoice.id,
        number: invoice.number || undefined,
        amountCents: (invData.amount_paid as number) || 0,
        amountDue: invoice.amount_due || 0,
        currency: invoice.currency.toUpperCase() as InvoiceData['currency'],
        status: this.mapInvoiceStatus(invoice.status),
        createdAt: new Date(invoice.created * 1000).toISOString(),
        paidAt: statusTrans?.paid_at
          ? new Date((statusTrans.paid_at as number) * 1000).toISOString()
          : undefined,
        hostedInvoiceUrl: invoice.hosted_invoice_url || undefined,
        invoicePdf: invoice.invoice_pdf || undefined,
      };
    } catch (error) {
      throw this.handleStripeError(error, 'Failed to fetch invoice');
    }
  }

  async retryInvoicePayment(providerInvoiceId: string): Promise<InvoiceData> {
    try {
      const invoice = await this.stripe.invoices.pay(providerInvoiceId);
      const invData = invoice as unknown as Record<string, unknown>;
      const statusTrans = (invData.status_transitions || invData.statusTransitions) as Record<string, unknown> | undefined;

      return {
        id: invoice.id,
        number: invoice.number || undefined,
        amountCents: (invData.amount_paid as number) || 0,
        amountDue: invoice.amount_due || 0,
        currency: invoice.currency.toUpperCase() as InvoiceData['currency'],
        status: this.mapInvoiceStatus(invoice.status),
        createdAt: new Date(invoice.created * 1000).toISOString(),
        paidAt: statusTrans?.paid_at
          ? new Date((statusTrans.paid_at as number) * 1000).toISOString()
          : undefined,
        hostedInvoiceUrl: invoice.hosted_invoice_url || undefined,
        invoicePdf: invoice.invoice_pdf || undefined,
      };
    } catch (error) {
      throw this.handleStripeError(error, 'Failed to retry invoice payment');
    }
  }

  /**
   * Resolve Stripe price ID by lookup key (active prices only), with in-memory cache.
   * Returns null when no active price exists for the key (caller may fall back to a stored id).
   */
  async resolvePriceByLookupKey(lookupKey: string): Promise<string | null> {
    const cached = getCachedPriceId(lookupKey);
    if (cached) {
      return cached;
    }

    try {
      const prices = await this.stripe.prices.list({
        lookup_keys: [lookupKey],
        active: true,
        limit: 1,
      });

      if (prices.data.length === 0) {
        return null;
      }

      const priceId = prices.data[0].id;
      setCachedPriceMapping(lookupKey, priceId);
      return priceId;
    } catch (error) {
      throw this.handleStripeError(error, 'Failed to resolve price by lookup key');
    }
  }

  /**
   * Retrieve the lookup_key for a Stripe price id (cached). Used to map webhook
   * price ids back to internal plan ids.
   */
  async getLookupKeyForPriceId(priceId: string): Promise<string | null> {
    const cached = getCachedLookupKey(priceId);
    if (cached) {
      return cached;
    }

    try {
      const price = await this.stripe.prices.retrieve(priceId);
      const lookupKey = price.lookup_key ?? null;
      if (lookupKey) {
        setCachedPriceMapping(lookupKey, priceId);
      }
      return lookupKey;
    } catch (error) {
      throw this.handleStripeError(error, 'Failed to retrieve price lookup key');
    }
  }

  /**
   * Prefer lookup_key resolution; fall back to a stored Stripe price id (test mode).
   */
  async resolveStripePriceId(
    planId: string,
    storedPriceId?: string | null,
    explicitLookupKey?: string
  ): Promise<string | null> {
    const lookupKey = explicitLookupKey ?? getStripeLookupKey(planId);
    if (lookupKey) {
      const resolved = await this.resolvePriceByLookupKey(lookupKey);
      if (resolved) {
        return resolved;
      }
    }
    return storedPriceId || null;
  }

  async createCheckoutSession(params: {
    customer?: CustomerRef;
    plan: { id?: string; providerPriceMap?: Partial<Record<PaymentProvider, string>> };
    successUrl: string;
    cancelUrl: string;
    quantity?: number;
    trialDays?: number;
    metadata?: Record<string, string>;
    lookupKey?: string;
    customerData?: {
      email?: string;
      name?: string;
      userId?: string;
    };
  }): Promise<{ sessionId: string; url: string; formFields?: Record<string, string> }> {
    try {
      const {
        customer,
        plan,
        successUrl,
        cancelUrl,
        quantity = 1,
        trialDays,
        metadata,
        lookupKey,
      } = params;

      const priceId = await this.resolveStripePriceId(
        plan.id ?? '',
        plan.providerPriceMap?.stripe,
        lookupKey
      );
      if (!priceId) {
        throw new Error('Stripe price ID not configured for this plan and no lookup key resolved');
      }

      const subscriptionData: Stripe.Checkout.SessionCreateParams.SubscriptionData = {
        metadata: metadata || {},
      };

      if (trialDays && trialDays > 0) {
        subscriptionData.trial_period_days = trialDays;
        subscriptionData.trial_settings = {
          end_behavior: { missing_payment_method: 'pause' },
        };
      }

      const sessionParams: Stripe.Checkout.SessionCreateParams = {
        mode: 'subscription',
        line_items: [{ price: priceId, quantity }],
        success_url: successUrl,
        cancel_url: cancelUrl,
        metadata: metadata || {},
        subscription_data: subscriptionData,
      };

      if (trialDays && trialDays > 0) {
        sessionParams.payment_method_collection = 'if_required';
      }

      if (customer) {
        sessionParams.customer = customer.providerCustomerId;
      }

      const session = await this.stripe.checkout.sessions.create(sessionParams);

      if (!session.url) {
        throw new Error('Checkout session URL not available');
      }

      return {
        sessionId: session.id,
        url: session.url,
      };
    } catch (error) {
      throw this.handleStripeError(error, 'Failed to create checkout session');
    }
  }

  async createPortalSession(params: {
    customer: CustomerRef;
    returnUrl: string;
  }): Promise<{ url: string }> {
    try {
      const session = await this.stripe.billingPortal.sessions.create({
        customer: params.customer.providerCustomerId,
        return_url: params.returnUrl,
      });

      return {
        url: session.url,
      };
    } catch (error) {
      throw this.handleStripeError(error, 'Failed to create portal session');
    }
  }

  /**
   * Extract current_period_end from a Stripe subscription
   * Falls back to calculating from billing_cycle_anchor if not available
   */
  private extractPeriodEnd(subscription: Stripe.Subscription): number {
    // Try to get current_period_end directly
    let periodEnd = (subscription as unknown as Stripe.Subscription & { current_period_end?: number }).current_period_end;

    // If not available, calculate from billing_cycle_anchor
    if (!periodEnd) {
      console.warn('current_period_end not found, calculating from billing_cycle_anchor');
      const billingAnchor = subscription.billing_cycle_anchor;
      const interval = subscription.items.data[0]?.plan?.interval;
      const intervalCount = subscription.items.data[0]?.plan?.interval_count || 1;

      if (billingAnchor && interval) {
        const anchorDate = new Date(billingAnchor * 1000);

        switch (interval) {
          case 'month':
            anchorDate.setMonth(anchorDate.getMonth() + intervalCount);
            break;
          case 'year':
            anchorDate.setFullYear(anchorDate.getFullYear() + intervalCount);
            break;
          case 'week':
            anchorDate.setDate(anchorDate.getDate() + (7 * intervalCount));
            break;
          case 'day':
            anchorDate.setDate(anchorDate.getDate() + intervalCount);
            break;
        }

        periodEnd = Math.floor(anchorDate.getTime() / 1000);
      }
    }

    if (!periodEnd) {
      console.error('Unable to determine subscription period end:', subscription);
      throw new Error('Invalid subscription data from Stripe');
    }

    return periodEnd;
  }

  /**
   * Map Stripe invoice status to our domain status
   */
  private mapInvoiceStatus(
    stripeStatus: Stripe.Invoice.Status | null
  ): 'paid' | 'open' | 'uncollectible' | 'void' | 'draft' {
    switch (stripeStatus) {
      case 'paid':
        return 'paid';
      case 'open':
        return 'open';
      case 'uncollectible':
        return 'uncollectible';
      case 'void':
        return 'void';
      case 'draft':
        return 'draft';
      default:
        return 'draft';
    }
  }

  /**
   * Handle Stripe errors and convert to domain errors
   */
  private handleStripeError(error: unknown, defaultMessage: string): Error {
    if (error instanceof Stripe.errors.StripeError) {
      const message = error.message || defaultMessage;
      return new Error(`${defaultMessage}: ${message}`);
    }

    if (error instanceof Error) {
      return error;
    }

    return new Error(defaultMessage);
  }
}
