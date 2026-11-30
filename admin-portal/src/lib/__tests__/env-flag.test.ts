import { isEnvFlagEnabled } from '../env-flag';

describe('isEnvFlagEnabled', () => {
  it.each(['1', 'true', 'TRUE', 'True', 'yes', 'Yes', 'YES', ' 1 ', ' true ', ' YES '])(
    'is on for %p',
    (value) => {
      expect(isEnvFlagEnabled(value)).toBe(true);
    },
  );

  it.each([undefined, null, '', ' ', '0', 'false', 'FALSE', 'no', 'off', 'enabled', '2', 'y', 't'])(
    'is off for %p',
    (value) => {
      expect(isEnvFlagEnabled(value)).toBe(false);
    },
  );
});
