/**
 * Classify Stripe card / decline errors for HTTP 422 mapping (KAN-283).
 */

import type Stripe from 'stripe';

const CARD_STRIPE_CODES = new Set([
  'card_declined',
  'expired_card',
  'incorrect_cvc',
  'incorrect_number',
  'invalid_cvc',
  'invalid_expiry_month',
  'invalid_expiry_year',
  'invalid_number',
  'processing_error',
  'lost_card',
  'stolen_card',
]);

export type StripeLikeError = {
  type?: string;
  code?: string | null;
  decline_code?: string | null;
  message?: string;
};

export function isStripeCardError(error: StripeLikeError | Stripe.errors.StripeError): boolean {
  if (error.type === 'card_error') return true;
  if (error.decline_code) return true;
  if (error.code && CARD_STRIPE_CODES.has(error.code)) return true;
  return false;
}

/** Stable machine code for API + next-intl map. */
export const CARD_DECLINED_CODE = 'CARD_DECLINED' as const;

/**
 * Map Stripe decline_code / code → i18n message key suffix used by AddPaymentMethodForm.
 */
export function cardDeclineMessageKey(
  declineCode?: string | null,
  stripeCode?: string | null,
): string {
  const key = (declineCode || stripeCode || '').toLowerCase();
  switch (key) {
    case 'insufficient_funds':
      return 'cardDeclineInsufficientFunds';
    case 'expired_card':
      return 'cardDeclineExpired';
    case 'incorrect_cvc':
    case 'invalid_cvc':
      return 'cardDeclineIncorrectCvc';
    case 'lost_card':
    case 'stolen_card':
      return 'cardDeclineLostStolen';
    case 'processing_error':
      return 'cardDeclineProcessing';
    case 'card_declined':
      return 'cardDeclineGeneric';
    default:
      return 'cardDeclineFallback';
  }
}
