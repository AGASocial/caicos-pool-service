import en from '../../../messages/en.json';
import es from '../../../messages/es.json';

const KEYS = [
  'visitKind',
  'visitKindPlaceholder',
  'visitKindPlaceholderRequired',
  'visitKindRequired',
  'visitKindsEmpty',
] as const;

describe('KAN-289 visit reason i18n', () => {
  it('has en/es keys for empty and required placeholders', () => {
    const enMap = en as unknown as Record<string, unknown>;
    const esMap = es as unknown as Record<string, unknown>;
    for (const key of KEYS) {
      expect(typeof enMap[key]).toBe('string');
      expect(typeof esMap[key]).toBe('string');
    }
  });
});
