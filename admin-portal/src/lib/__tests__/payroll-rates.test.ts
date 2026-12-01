import { businessDayEndUtc, resolveRateAsOf, addCalendarDays } from '../payroll-rates';

describe('payroll-rates', () => {
  it('businessDayEndUtc is start of next Chicago day (DST-safe)', () => {
    // Spring forward 2026-03-08; end of 2026-03-08 Chicago = 2026-03-09 05:00 UTC (CDT)
    const spring = businessDayEndUtc('2026-03-08');
    expect(spring.toISOString()).toBe('2026-03-09T05:00:00.000Z');

    // Fall back 2026-11-01; end of 2026-11-01 Chicago = 2026-11-02 06:00 UTC (CST)
    const fall = businessDayEndUtc('2026-11-01');
    expect(fall.toISOString()).toBe('2026-11-02T06:00:00.000Z');

    // Ordinary CDT day
    expect(businessDayEndUtc('2026-10-06').toISOString()).toBe('2026-10-07T05:00:00.000Z');
  });

  it('addCalendarDays crosses month/year', () => {
    expect(addCalendarDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addCalendarDays('2025-12-31', 1)).toBe('2026-01-01');
  });

  it('uses latest history new_value before cutoff', () => {
    const cutoff = businessDayEndUtc('2026-10-06');
    const value = resolveRateAsOf(
      [
        { id: '1', old_value: 10, new_value: 20, created_at: '2026-10-01T12:00:00Z' },
        { id: '2', old_value: 20, new_value: 35, created_at: '2026-10-06T20:00:00Z' },
        { id: '3', old_value: 35, new_value: 99, created_at: '2026-10-07T12:00:00Z' },
      ],
      50,
      cutoff,
    );
    expect(value).toBe(35);
  });

  it('uses old_value of earliest later row when all history is after cutoff', () => {
    const cutoff = businessDayEndUtc('2026-10-01');
    const value = resolveRateAsOf(
      [
        { id: '1', old_value: 18, new_value: 22, created_at: '2026-10-05T12:00:00Z' },
        { id: '2', old_value: 22, new_value: 30, created_at: '2026-10-10T12:00:00Z' },
      ],
      99,
      cutoff,
    );
    expect(value).toBe(18);
  });

  it('falls back to current when there is no history', () => {
    expect(resolveRateAsOf([], 42, businessDayEndUtc('2026-10-01'))).toBe(42);
    expect(resolveRateAsOf([], null, businessDayEndUtc('2026-10-01'))).toBeNull();
  });

  it('cleared null in history yields blank even if current has a price', () => {
    const cutoff = businessDayEndUtc('2026-10-06');
    const value = resolveRateAsOf(
      [{ id: '1', old_value: 25, new_value: null, created_at: '2026-10-05T12:00:00Z' }],
      40,
      cutoff,
    );
    expect(value).toBeNull();
  });

  it('zero is a real amount, not unset', () => {
    const cutoff = businessDayEndUtc('2026-10-06');
    expect(
      resolveRateAsOf(
        [{ id: '1', old_value: 10, new_value: 0, created_at: '2026-10-05T12:00:00Z' }],
        40,
        cutoff,
      ),
    ).toBe(0);
  });
});
