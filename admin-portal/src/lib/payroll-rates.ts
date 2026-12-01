/**
 * KAN-158: property rate resolution as of a job's scheduled_date (America/Chicago day).
 * Pure helpers — no I/O.
 */
import { BUSINESS_TIME_ZONE } from '@/lib/technician-map';
import { normalizeStored, type PriceAmount } from '@/lib/property-pricing';

export type PriceHistoryEntry = {
  id?: string;
  old_value: unknown;
  new_value: unknown;
  created_at: string;
};

function zonedParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const hour = get('hour') === '24' ? '0' : get('hour');
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
    hour: Number(hour),
    minute: Number(get('minute')),
    second: Number(get('second')),
  };
}

/** Add calendar days to a YYYY-MM-DD string (UTC-noon arithmetic; date-only safe). */
export function addCalendarDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days, 12));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

/**
 * UTC instant for local midnight of `ymd` in `timeZone` (DST-safe via iterative offset).
 */
export function zonedMidnightUtc(ymd: string, timeZone = BUSINESS_TIME_ZONE): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  let guess = Date.UTC(y, m - 1, d, 12, 0, 0);
  for (let i = 0; i < 4; i++) {
    const parts = zonedParts(new Date(guess), timeZone);
    const asUtcLike = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
    const desired = Date.UTC(y, m - 1, d, 0, 0, 0);
    guess += desired - asUtcLike;
  }
  return new Date(guess);
}

/**
 * Cutoff for rates on scheduled_date D: start of the next Chicago calendar day as UTC.
 * A history row applies when `created_at < cutoff`.
 */
export function businessDayEndUtc(dateYmd: string, timeZone = BUSINESS_TIME_ZONE): Date {
  return zonedMidnightUtc(addCalendarDays(dateYmd, 1), timeZone);
}

/**
 * Resolve one property price field as of a cutoff instant.
 * History rows must already be filtered to (property, field) and sorted by created_at asc (id tie-break).
 *
 * 1. Latest row with created_at < cutoff → new_value (null = cleared / blank).
 * 2. Else earliest later row's old_value (so a later change does not reprice earlier jobs).
 * 3. Else current property column.
 */
export function resolveRateAsOf(
  historyRows: PriceHistoryEntry[],
  currentValue: unknown,
  cutoff: Date,
): PriceAmount {
  const cutoffMs = cutoff.getTime();
  let lastBefore: PriceHistoryEntry | null = null;
  let earliestAfter: PriceHistoryEntry | null = null;

  for (const row of historyRows) {
    const created = Date.parse(row.created_at);
    if (Number.isNaN(created)) continue;
    if (created < cutoffMs) {
      lastBefore = row;
      continue;
    }
    if (!earliestAfter) earliestAfter = row;
  }

  if (lastBefore) return normalizeStored(lastBefore.new_value);
  if (earliestAfter) return normalizeStored(earliestAfter.old_value);
  return normalizeStored(currentValue);
}
