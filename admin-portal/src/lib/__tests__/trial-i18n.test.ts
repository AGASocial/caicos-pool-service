import en from '../../../messages/en.json';
import es from '../../../messages/es.json';

const KEYS = [
  'trialPlanBadge',
  'trialThenPrice',
  'trialNoCardRequired',
  'trialStartCta',
  'trialBannerInfo',
  'trialBannerProminent',
  'trialBannerUrgent',
  'trialBannerPaused',
  'trialAddCardCta',
  'trialPausedStatus',
];

describe('KAN-272 trial i18n parity', () => {
  it('has every trial key in en and es', () => {
    for (const key of KEYS) {
      expect(typeof (en as Record<string, unknown>)[key]).toBe('string');
      expect(typeof (es as Record<string, unknown>)[key]).toBe('string');
    }
  });
});
