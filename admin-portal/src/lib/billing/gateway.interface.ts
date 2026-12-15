/**
 * Payment Gateway Interface
 * Provider-agnostic interface for payment operations
 */

import type {
  CustomerRef,
  PaymentMethodToken,
  PlanDefinition,
  PaymentProvider,
  Currency,
  InvoiceStatus,
} from './types';

/**
 * Parameters for creating a customer
 */
export interface CreateCustomerParams {
  userId: string;
  email: string;
  name?: string;
  metadata?: Record<string, string>;
}

/**
 * Parameters for creating a subscription
 */
export interface CreateSubscriptionParams {
  customer: CustomerRef;
  plan: PlanDefinition;
  paymentMethod?: PaymentMethodToken;
  trialDays?: number;
  /** Number of seats/users. Charge = plan unit price × quantity. Default 1. */
  quantity?: number;
  metadata?: Record<string, string>;
}

/**
 * Subscription creation result
 */
export interface SubscriptionResult {
  providerSubscriptionId: string;
  status: string;
  currentPeriodStart?: Date;
  currentPeriodEnd?: Date;
  clientSecret?: string; // For payment confirmation (Stripe)
}

/**
 * Invoice data from provider
 */
export interface InvoiceData {
  id: string;
  number?: string; // Invoice number (e.g. "INV-1234")
  amountCents: number;
  amountDue?: number; // Amount still due (for open invoices)
  currency: Currency;
  status: InvoiceStatus;
  createdAt: string;
  paidAt?: string;
  hostedInvoiceUrl?: string; // URL to hosted invoice page
  invoicePdf?: string; // URL to PDF version
}

/**
 * Payment Gateway Interface
 * All payment providers must implement this interface
 */
export interface PaymentGateway {
  /**
   * Get the provider name
   */
  getName(): PaymentProvider;

  /**
   * Create a customer in the payment provider
   */
  createCustomer(params: CreateCustomerParams): Promise<CustomerRef>;

  /**
   * Get or create a customer (idempotent)
   */
  getOrCreateCustomer(params: CreateCustomerParams): Promise<CustomerRef>;

  /**
   * Attach a payment method to a customer
   */
  attachPaymentMethod(
    customer: CustomerRef,
    method: PaymentMethodToken
  ): Promise<PaymentMethodToken>;

  /**
   * Set a payment method as the default for a customer.
   * When `subscriptionId` is set (Stripe), also sets subscription.default_payment_method.
   */
  setDefaultPaymentMethod(
    customer: CustomerRef,
    paymentMethodId: string,
    subscriptionId?: string,
  ): Promise<void>;

  /**
   * Detach/remove a payment method from a customer
   */
  detachPaymentMethod(paymentMethodId: string): Promise<void>;

  /**
   * Create a subscription for a customer
   */
  createSubscription(params: CreateSubscriptionParams): Promise<SubscriptionResult>;

  /**
   * Update a subscription (change plan, etc.)
   * When `quantity` is set, `prorationBehavior` must be provided (Stripe requires an explicit choice).
   */
  updateSubscription(
    providerSubscriptionId: string,
    params: {
      planId?: string;
      quantity?: number;
      /** Required when quantity is set. */
      prorationBehavior?: 'create_prorations' | 'none' | 'always_invoice';
      cancelAtPeriodEnd?: boolean;
      metadata?: Record<string, string>;
    }
  ): Promise<SubscriptionResult>;

  /**
   * Cancel a subscription
   */
  cancelSubscription(
    providerSubscriptionId: string,
    atPeriodEnd?: boolean
  ): Promise<void>;

  /**
   * Reactivate a canceled subscription (if still in current period)
   */
  reactivateSubscription(providerSubscriptionId: string): Promise<SubscriptionResult>;

  /**
   * Resume a paused subscription (e.g. trial ended with missing payment method).
   */
  resumeSubscription(providerSubscriptionId: string): Promise<SubscriptionResult>;

  /**
   * Get invoices for a customer
   */
  getInvoices(customer: CustomerRef, limit?: number): Promise<InvoiceData[]>;

  /**
   * Get a specific invoice
   */
  getInvoice(providerInvoiceId: string): Promise<InvoiceData>;

  /**
   * Retry a failed payment for an invoice
   */
  retryInvoicePayment?(providerInvoiceId: string): Promise<InvoiceData>;

  /**
   * Create a checkout session (for hosted payment pages)
   * Optional - not all providers support this
   */
  createCheckoutSession?(params: {
    customer?: CustomerRef;
    plan: PlanDefinition;
    successUrl: string;
    cancelUrl: string;
    /** When > 0, start a trial with pause-on-missing-payment-method end behavior. */
    trialDays?: number;
    metadata?: Record<string, string>;
    customerData?: {
      email?: string;
      name?: string;
      userId?: string;
    };
  }): Promise<{
    sessionId: string;
    url: string;
    formFields?: Record<string, string>;
  }>;

  /**
   * Create a portal session (for customer self-service)
   * Optional - not all providers support this
   */
  createPortalSession?(params: {
    customer: CustomerRef;
    returnUrl: string;
  }): Promise<{
    url: string;
  }>;
}
