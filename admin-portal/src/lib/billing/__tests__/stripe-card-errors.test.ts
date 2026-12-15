/**
 * KAN-283: Stripe card decline classification and i18n keys.
 * Test tokens referenced (never raw PANs): pm_card_visa_chargeDeclined,
 * pm_card_visa_chargeDeclinedInsufficientFunds, pm_card_chargeDeclinedExpiredCard,
 * pm_card_chargeDeclinedIncorrectCvc.
 */

import {
  CARD_DECLINED_CODE,
  cardDeclineMessageKey,
  isStripeCardError,
} from '../stripe-card-errors';
import { PaymentGatewayError } from '../types';

describe('stripe-card-errors (KAN-283)', () => {
  it('AC-1/AC-4: card_error maps to CARD_DECLINED', () => {
    expect(
      isStripeCardError({ type: 'card_error', code: 'card_declined', decline_code: 'generic_decline' }),
    ).toBe(true);
    const err = new PaymentGatewayError(
      'Your card was declined.',
      'stripe',
      CARD_DECLINED_CODE,
      'generic_decline',
    );
    expect(err.code).toBe('CARD_DECLINED');
    expect(err.declineCode).toBe('generic_decline');
  });

  it('AC-2: decline_code / code map to distinct message keys', () => {
    expect(cardDeclineMessageKey('insufficient_funds')).toBe('cardDeclineInsufficientFunds');
    expect(cardDeclineMessageKey('expired_card')).toBe('cardDeclineExpired');
    expect(cardDeclineMessageKey('incorrect_cvc')).toBe('cardDeclineIncorrectCvc');
    expect(cardDeclineMessageKey('lost_card')).toBe('cardDeclineLostStolen');
    expect(cardDeclineMessageKey('stolen_card')).toBe('cardDeclineLostStolen');
    expect(cardDeclineMessageKey('processing_error')).toBe('cardDeclineProcessing');
    expect(cardDeclineMessageKey('card_declined')).toBe('cardDeclineGeneric');
    expect(cardDeclineMessageKey(undefined, 'expired_card')).toBe('cardDeclineExpired');
    expect(cardDeclineMessageKey('unknown_xyz')).toBe('cardDeclineFallback');
  });

  it('recognizes decline_code without type card_error', () => {
    expect(isStripeCardError({ decline_code: 'insufficient_funds' })).toBe(true);
  });

  it('non-card Stripe errors are not card declines', () => {
    expect(isStripeCardError({ type: 'api_error', code: 'rate_limit' })).toBe(false);
  });
});
