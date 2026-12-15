/**
 * KAN-283 AC-5: map API decline codes to friendly en messages (i18n keys).
 */

import { mapPaymentMethodApiError } from '../AddPaymentMethodForm';
import en from '../../../../messages/en.json';
import es from '../../../../messages/es.json';

const tEn = (key: string) => (en as unknown as Record<string, string>)[key] ?? key;
const tEs = (key: string) => (es as unknown as Record<string, string>)[key] ?? key;

describe('mapPaymentMethodApiError (KAN-283 AC-5)', () => {
  it('maps CARD_DECLINED + insufficient_funds to friendly EN', () => {
    expect(
      mapPaymentMethodApiError(tEn, {
        code: 'CARD_DECLINED',
        declineCode: 'insufficient_funds',
        error: 'raw stripe',
      }),
    ).toBe(en.cardDeclineInsufficientFunds);
  });

  it('maps expired_card and incorrect_cvc', () => {
    expect(
      mapPaymentMethodApiError(tEn, { code: 'CARD_DECLINED', declineCode: 'expired_card' }),
    ).toBe(en.cardDeclineExpired);
    expect(
      mapPaymentMethodApiError(tEn, { code: 'CARD_DECLINED', declineCode: 'incorrect_cvc' }),
    ).toBe(en.cardDeclineIncorrectCvc);
  });

  it('maps ES copy for generic decline', () => {
    expect(
      mapPaymentMethodApiError(tEs, { code: 'CARD_DECLINED', declineCode: 'card_declined' }),
    ).toBe(es.cardDeclineGeneric);
  });

  it('falls back to server error for non-card failures', () => {
    expect(
      mapPaymentMethodApiError(tEn, { error: 'Failed to save payment method', code: 'SAVE_PAYMENT_METHOD_FAILED' }),
    ).toBe('Failed to save payment method');
  });
});
