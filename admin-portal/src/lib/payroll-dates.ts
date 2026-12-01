/**
 * KAN-158: default payroll date range helpers (America/Chicago).
 */
import { BUSINESS_TIME_ZONE, businessToday } from '@/lib/technician-map';
import { addCalendarDays } from '@/lib/payroll-rates';

export { BUSINESS_TIME_ZONE };

/** Chicago calendar date YYYY-MM-DD for `now` (defaults to current instant). */
export function chicagoToday(now = new Date()): string {
  return businessToday(now);
}

/**
 * Previous full Monday–Sunday relative to a Chicago calendar date `todayYmd`.
 * If today is Monday, returns the week that ended yesterday (Sun) starting the prior Monday.
 */
export function previousWeekRange(todayYmd: string): { from: string; to: string } {
  const [y, m, d] = todayYmd.split('-').map(Number);
  const utcNoon = new Date(Date.UTC(y, m - 1, d, 12));
  const dow = utcNoon.getUTCDay(); // 0=Sun … 6=Sat
  const daysSinceMonday = dow === 0 ? 6 : dow - 1;
  const thisMonday = addCalendarDays(todayYmd, -daysSinceMonday);
  return {
    from: addCalendarDays(thisMonday, -7),
    to: addCalendarDays(thisMonday, -1),
  };
}
