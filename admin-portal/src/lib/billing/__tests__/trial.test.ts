/**
 * @jest-environment node
 */
import {
  computeTrialBanner,
  getPlanTrialDays,
  trialDayFromStart,
  trialEmailsEnabled,
} from '../trial';

describe('getPlanTrialDays', () => {
  it('returns trial_days for paid plans', () => {
    expect(
      getPlanTrialDays({
        amountCents: 1499,
        features: { trial_days: 30 } as never,
      }),
    ).toBe(30);
  });

  it('returns 0 for free plans or missing/invalid days', () => {
    expect(getPlanTrialDays({ amountCents: 0, features: { trial_days: 30 } as never })).toBe(0);
    expect(getPlanTrialDays({ amountCents: 1499, features: {} as never })).toBe(0);
    expect(
      getPlanTrialDays({ amountCents: 1499, features: { trial_days: 0 } as never }),
    ).toBe(0);
    expect(
      getPlanTrialDays({
        amountCents: 1499,
        features: { trial_days: '30' } as never,
      }),
    ).toBe(0);
  });
});

describe('computeTrialBanner', () => {
  const start = new Date('2026-01-01T00:00:00.000Z');
  const end = new Date('2026-01-31T00:00:00.000Z');

  function atDay(day: number) {
    // day 1 = start; day N = start + (N-1) days + 1 hour
    return new Date(start.getTime() + (day - 1) * 24 * 60 * 60 * 1000 + 60 * 60 * 1000);
  }

  it('returns paused regardless of card', () => {
    expect(
      computeTrialBanner({
        status: 'paused',
        trialStart: start,
        trialEnd: end,
        hasPaymentMethod: true,
        now: atDay(31),
      }).level,
    ).toBe('paused');
  });

  it('returns none when card present while trialing', () => {
    expect(
      computeTrialBanner({
        status: 'trialing',
        trialStart: start,
        trialEnd: end,
        hasPaymentMethod: true,
        now: atDay(1),
      }).level,
    ).toBe('none');
  });

  it.each([
    [1, 'info'],
    [22, 'info'],
    [23, 'prominent'],
    [27, 'prominent'],
    [28, 'urgent'],
    [30, 'urgent'],
  ] as const)('day %s → %s', (day, level) => {
    const result = computeTrialBanner({
      status: 'trialing',
      trialStart: start,
      trialEnd: end,
      hasPaymentMethod: false,
      now: atDay(day),
    });
    expect(result.level).toBe(level);
    expect(result.day).toBe(day);
  });
});

describe('trialEmailsEnabled / trialDayFromStart', () => {
  const prev = process.env.BILLING_TRIAL_EMAILS_ENABLED;
  afterEach(() => {
    process.env.BILLING_TRIAL_EMAILS_ENABLED = prev;
  });

  it('is true only when env is exactly true', () => {
    process.env.BILLING_TRIAL_EMAILS_ENABLED = 'true';
    expect(trialEmailsEnabled()).toBe(true);
    process.env.BILLING_TRIAL_EMAILS_ENABLED = '1';
    expect(trialEmailsEnabled()).toBe(false);
    delete process.env.BILLING_TRIAL_EMAILS_ENABLED;
    expect(trialEmailsEnabled()).toBe(false);
  });

  it('computes 1-based trial day', () => {
    const start = new Date('2026-01-01T00:00:00.000Z');
    expect(trialDayFromStart(start, new Date('2026-01-01T12:00:00.000Z'))).toBe(1);
    expect(trialDayFromStart(start, new Date('2026-01-23T12:00:00.000Z'))).toBe(23);
  });
});
