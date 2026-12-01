import { chicagoToday, previousWeekRange } from '../payroll-dates';

describe('payroll-dates', () => {
  it('previousWeekRange for each weekday', () => {
    // Monday → previous Mon–Sun
    expect(previousWeekRange('2026-10-12')).toEqual({ from: '2026-10-05', to: '2026-10-11' });
    // Sunday
    expect(previousWeekRange('2026-10-11')).toEqual({ from: '2026-09-28', to: '2026-10-04' });
    // Wednesday
    expect(previousWeekRange('2026-10-07')).toEqual({ from: '2026-09-28', to: '2026-10-04' });
    // Saturday
    expect(previousWeekRange('2026-10-10')).toEqual({ from: '2026-09-28', to: '2026-10-04' });
  });

  it('crosses month and year boundaries', () => {
    expect(previousWeekRange('2026-01-05')).toEqual({ from: '2025-12-29', to: '2026-01-04' });
    expect(previousWeekRange('2026-03-02')).toEqual({ from: '2026-02-23', to: '2026-03-01' });
  });

  it('chicagoToday returns YYYY-MM-DD', () => {
    expect(chicagoToday(new Date('2026-10-06T05:00:00Z'))).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
