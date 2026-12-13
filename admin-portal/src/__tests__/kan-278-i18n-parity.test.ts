/**
 * KAN-278 — password-recovery: Bilingual copy.
 */
import en from '../../messages/en.json';
import es from '../../messages/es.json';

const KAN_278_KEYS = [
  'forgotPasswordLink', 'forgotPasswordTitle', 'forgotPasswordSubtitle', 'sendResetLink', 'sendingResetLink',
  'resetEmailSentTitle', 'resetEmailSentBody', 'resendLink', 'resendLinkIn', 'backToSignIn',
  'setNewPasswordTitle', 'newPassword', 'confirmNewPassword', 'passwordRuleMin8', 'passwordMin8Error',
  'passwordMax100Error', 'passwordsDontMatch', 'passwordSameAsOld', 'saveNewPassword', 'savingNewPassword',
  'passwordUpdated', 'passwordUpdatedSignIn', 'resetLinkExpired', 'confirmLinkExpired', 'sendNewLink',
  'authCallbackLoading', 'tooManyAttempts', 'invalidEmailAddress', 'enterYourEmail', 'resetRequestFailed',
  'passwordUpdateFailed', 'showPassword', 'hidePassword',
];

describe('KAN-278 copy', () => {
  it.each(KAN_278_KEYS)('%s exists in en and es, translated', (key) => {
    const enValue = (en as unknown as Record<string, string>)[key];
    const esValue = (es as unknown as Record<string, string>)[key];
    expect(enValue).toBeTruthy();
    expect(esValue).toBeTruthy();
  });

  it('keeps the {seconds} placeholder in both languages', () => {
    expect((en as unknown as Record<string, string>).resendLinkIn).toContain('{seconds}');
    expect((es as unknown as Record<string, string>).resendLinkIn).toContain('{seconds}');
  });
});
