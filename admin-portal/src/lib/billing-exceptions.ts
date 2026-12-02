/**
 * KAN-159: Billing exceptions audit — pure rules engine (no I/O).
 *
 * Reuses rate-as-of helpers from payroll-rates.ts, money cents from property-pricing.ts,
 * and route-stop schedule helpers from route-stop-schedule.ts / schedule.ts.
 */
import { addCalendarDays, businessDayEndUtc, resolveRateAsOf, type PriceHistoryEntry } from '@/lib/payroll-rates';
import { normalizeStored, toCents, type PriceAmount } from '@/lib/property-pricing';
import {
  pickSegmentForDate,
  toScheduleRow,
  type RouteStopScheduleSegment,
} from '@/lib/route-stop-schedule';
import { stopMatchesDate } from '@/lib/schedule';

export const BILLING_EXCEPTION_TYPES = [
  'unpriced_service',
  'priced_no_service',
  'inactive_serviced',
  'wow_variance',
] as const;

export type BillingExceptionType = (typeof BILLING_EXCEPTION_TYPES)[number];

export const MAX_BILLING_EXCEPTIONS_RANGE_DAYS = 93;

export function isBillingExceptionType(value: unknown): value is BillingExceptionType {
  return (
    typeof value === 'string' &&
    (BILLING_EXCEPTION_TYPES as readonly string[]).includes(value)
  );
}

export type BillingExceptionProperty = {
  id: string;
  company_id?: string | null;
  customer_name: string | null;
  address: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
  is_active: boolean;
  customer_price: unknown;
  technician_pay: unknown;
};

export type BillingExceptionJob = {
  id: string;
  company_id?: string | null;
  property_id: string | null;
  route_id: string | null;
  status: string;
  is_deleted?: boolean | null;
  scheduled_date: string;
  job_source?: string | null;
};

export type BillingExceptionRoute = {
  id: string;
  company_id?: string | null;
  name: string | null;
  is_active: boolean;
  is_deleted?: boolean | null;
};

export type BillingExceptionRouteStop = {
  id: string;
  route_id: string;
  property_id: string;
  day_of_week: number;
  service_frequency: 'weekly' | 'monthly';
  week_ordinal: number | null;
  is_deleted?: boolean | null;
};

export type BillingExceptionRouteStopSchedule = RouteStopScheduleSegment & {
  route_stop_id: string;
  is_deleted?: boolean | null;
};

export type BillingExceptionPriceHistoryRow = PriceHistoryEntry & {
  property_id: string;
  field: string;
};

export type UnpricedServiceRow = {
  jobId: string;
  propertyId: string;
  scheduledDate: string;
  customerName: string;
  address: string;
  routeId: string | null;
  routeName: string | null;
};

export type PricedNoServiceRow = {
  propertyId: string;
  customerName: string;
  address: string;
  customerPrice: number;
  reason: 'route_stop' | 'scheduled_job';
  routeName: string | null;
  jobId: string | null;
  jobStatus: string | null;
};

export type InactiveServicedRow = {
  jobId: string;
  propertyId: string;
  scheduledDate: string;
  customerName: string;
  address: string;
  routeId: string | null;
  routeName: string | null;
};

export type WowVarianceRow = {
  propertyId: string;
  customerName: string;
  address: string;
  previousVisits: number;
  currentVisits: number;
  visitDelta: number;
  previousCustomerPrice: PriceAmount;
  currentCustomerPrice: PriceAmount;
  previousTechnicianPay: PriceAmount;
  currentTechnicianPay: PriceAmount;
};

export type BillingExceptionCounts = {
  unpricedService: number;
  pricedNoService: number;
  inactiveServiced: number;
  wowVariance: number;
  total: number;
};

export type BillingExceptionsResponse = {
  dateFrom: string;
  dateTo: string;
  previousDateFrom: string;
  previousDateTo: string;
  type: BillingExceptionType | null;
  counts: BillingExceptionCounts;
  unpricedService: UnpricedServiceRow[];
  pricedNoService: PricedNoServiceRow[];
  inactiveServiced: InactiveServicedRow[];
  wowVariance: WowVarianceRow[];
};

export type ComputeBillingExceptionsInput = {
  dateFrom: string;
  dateTo: string;
  type?: BillingExceptionType | null;
  companyId?: string;
  properties: BillingExceptionProperty[];
  jobs: BillingExceptionJob[];
  routes: BillingExceptionRoute[];
  routeStops: BillingExceptionRouteStop[];
  routeStopSchedules: BillingExceptionRouteStopSchedule[];
  priceHistory: BillingExceptionPriceHistoryRow[];
};

export type ExpectedCheckResult =
  | { expected: false }
  | {
      expected: true;
      reason: 'route_stop';
      routeName: string | null;
      jobId: null;
      jobStatus: null;
    }
  | {
      expected: true;
      reason: 'scheduled_job';
      routeName: string | null;
      jobId: string;
      jobStatus: string;
    };

/**
 * Computes the immediately preceding period of the exact same inclusive length N.
 * Example: 2026-10-05..2026-10-11 (7 days) -> 2026-09-28..2026-10-04.
 */
export function previousPeriodRange(dateFrom: string, dateTo: string): { from: string; to: string } {
  const inclusiveDays = Math.round((Date.parse(dateTo) - Date.parse(dateFrom)) / 86_400_000) + 1;
  const n = Math.max(1, inclusiveDays);
  return {
    from: addCalendarDays(dateFrom, -n),
    to: addCalendarDays(dateFrom, -1),
  };
}

function enumerateDays(dateFrom: string, dateTo: string): string[] {
  const days: string[] = [];
  let cursor = dateFrom;
  while (cursor <= dateTo) {
    days.push(cursor);
    cursor = addCalendarDays(cursor, 1);
  }
  return days;
}

export function formatPropertyAddress(prop: BillingExceptionProperty): string {
  const stateZip = [prop.state?.trim(), prop.zip?.trim()].filter(Boolean).join(' ');
  const parts = [prop.address?.trim(), prop.city?.trim(), stateZip].filter(Boolean);
  return parts.join(', ');
}

function moneyDiffers(a: PriceAmount, b: PriceAmount): boolean {
  if (a === null && b === null) return false;
  if (a === null || b === null) return true;
  const ac = toCents(a);
  const bc = toCents(b);
  if (ac === null || bc === null) return Math.abs(a - b) >= 0.01;
  return Math.abs(ac - bc) >= 1;
}

export type ActiveStopWithRoute = BillingExceptionRouteStop & {
  routeName: string | null;
};

/**
 * Determines whether a property was expected to be serviced in [dateFrom, dateTo]
 * via either a scheduled non-deleted job in the range or an active route stop schedule
 * matching at least one calendar day in the range.
 */
export function isPropertyExpectedInRange(
  propertyId: string,
  dateFrom: string,
  dateTo: string,
  activeStopsByProperty: Map<string, ActiveStopWithRoute[]>,
  segmentsByStop: Map<string, RouteStopScheduleSegment[]>,
  jobsInRangeByProperty: Map<string, BillingExceptionJob[]>,
  routeNameById?: Map<string, string | null>,
): ExpectedCheckResult {
  const propJobs = jobsInRangeByProperty.get(propertyId) ?? [];
  if (propJobs.length > 0) {
    const sorted = [...propJobs].sort((a, b) => {
      if (a.scheduled_date !== b.scheduled_date) {
        return a.scheduled_date.localeCompare(b.scheduled_date);
      }
      return a.id.localeCompare(b.id);
    });
    const first = sorted[0];
    return {
      expected: true,
      reason: 'scheduled_job',
      routeName: first.route_id ? (routeNameById?.get(first.route_id) ?? null) : null,
      jobId: first.id,
      jobStatus: first.status,
    };
  }

  const stops = activeStopsByProperty.get(propertyId) ?? [];
  if (stops.length === 0) return { expected: false };

  const days = enumerateDays(dateFrom, dateTo);
  for (const stop of stops) {
    const segments = segmentsByStop.get(stop.id) ?? [];
    for (const day of days) {
      if (segments.length > 0) {
        const seg = pickSegmentForDate(segments, day);
        if (seg && stopMatchesDate(toScheduleRow(seg), day)) {
          return {
            expected: true,
            reason: 'route_stop',
            routeName: stop.routeName,
            jobId: null,
            jobStatus: null,
          };
        }
      } else if (
        stopMatchesDate(
          {
            day_of_week: stop.day_of_week,
            service_frequency: stop.service_frequency,
            week_ordinal: stop.week_ordinal,
          },
          day,
        )
      ) {
        return {
          expected: true,
          reason: 'route_stop',
          routeName: stop.routeName,
          jobId: null,
          jobStatus: null,
        };
      }
    }
  }

  return { expected: false };
}

function buildPriceHistoryIndex(
  rows: BillingExceptionPriceHistoryRow[],
): Map<string, PriceHistoryEntry[]> {
  const index = new Map<string, PriceHistoryEntry[]>();
  const sorted = [...rows].sort((a, b) => {
    const t = a.created_at.localeCompare(b.created_at);
    if (t !== 0) return t;
    return (a.id ?? '').localeCompare(b.id ?? '');
  });
  for (const row of sorted) {
    const key = `${row.property_id}:${row.field}`;
    const list = index.get(key);
    if (list) list.push(row);
    else index.set(key, [row]);
  }
  return index;
}

export function computeBillingExceptions(
  input: ComputeBillingExceptionsInput,
): BillingExceptionsResponse {
  const { dateFrom, dateTo, companyId } = input;
  const type = input.type ?? null;
  const prev = previousPeriodRange(dateFrom, dateTo);

  // Defense-in-depth company scoping if companyId is provided
  const properties = companyId
    ? input.properties.filter((p) => !p.company_id || p.company_id === companyId)
    : input.properties;
  const jobs = (companyId
    ? input.jobs.filter((j) => !j.company_id || j.company_id === companyId)
    : input.jobs
  ).filter((j) => !j.is_deleted);
  const routes = (companyId
    ? input.routes.filter((r) => !r.company_id || r.company_id === companyId)
    : input.routes
  ).filter((r) => !r.is_deleted);

  const propertyById = new Map<string, BillingExceptionProperty>();
  for (const p of properties) propertyById.set(p.id, p);

  const routeNameById = new Map<string, string | null>();
  const activeRouteIds = new Set<string>();
  for (const r of routes) {
    routeNameById.set(r.id, r.name ?? null);
    if (r.is_active) activeRouteIds.add(r.id);
  }

  const activeStopsByProperty = new Map<string, ActiveStopWithRoute[]>();
  for (const stop of input.routeStops) {
    if (stop.is_deleted) continue;
    if (!activeRouteIds.has(stop.route_id)) continue;
    const entry: ActiveStopWithRoute = {
      ...stop,
      routeName: routeNameById.get(stop.route_id) ?? null,
    };
    const list = activeStopsByProperty.get(stop.property_id);
    if (list) list.push(entry);
    else activeStopsByProperty.set(stop.property_id, [entry]);
  }

  const segmentsByStop = new Map<string, RouteStopScheduleSegment[]>();
  for (const seg of input.routeStopSchedules) {
    if (seg.is_deleted) continue;
    const list = segmentsByStop.get(seg.route_stop_id);
    if (list) list.push(seg);
    else segmentsByStop.set(seg.route_stop_id, [seg]);
  }

  const historyIndex = buildPriceHistoryIndex(input.priceHistory);

  const resolveFieldAsOf = (
    prop: BillingExceptionProperty,
    field: 'customer_price' | 'technician_pay',
    cutoff: Date,
  ): PriceAmount => {
    const rows = historyIndex.get(`${prop.id}:${field}`) ?? [];
    const current = field === 'customer_price' ? prop.customer_price : prop.technician_pay;
    return resolveRateAsOf(rows, current, cutoff);
  };

  // Partition jobs into current and previous ranges
  const currentJobsByProperty = new Map<string, BillingExceptionJob[]>();
  const prevJobsByProperty = new Map<string, BillingExceptionJob[]>();
  const currentCompletedCount = new Map<string, number>();
  const prevCompletedCount = new Map<string, number>();
  const currentCompletedJobs: BillingExceptionJob[] = [];

  for (const job of jobs) {
    if (!job.property_id || !propertyById.has(job.property_id)) continue;
    const d = job.scheduled_date;
    if (d >= dateFrom && d <= dateTo) {
      const list = currentJobsByProperty.get(job.property_id);
      if (list) list.push(job);
      else currentJobsByProperty.set(job.property_id, [job]);

      if (job.status === 'completed') {
        currentCompletedJobs.push(job);
        currentCompletedCount.set(
          job.property_id,
          (currentCompletedCount.get(job.property_id) ?? 0) + 1,
        );
      }
    } else if (d >= prev.from && d <= prev.to) {
      const list = prevJobsByProperty.get(job.property_id);
      if (list) list.push(job);
      else prevJobsByProperty.set(job.property_id, [job]);

      if (job.status === 'completed') {
        prevCompletedCount.set(
          job.property_id,
          (prevCompletedCount.get(job.property_id) ?? 0) + 1,
        );
      }
    }
  }

  // Rule 1: Serviced without a price (unpriced_service)
  const unpricedService: UnpricedServiceRow[] = [];
  for (const job of currentCompletedJobs) {
    const prop = propertyById.get(job.property_id!);
    if (!prop) continue;
    const priceAsOf = resolveFieldAsOf(prop, 'customer_price', businessDayEndUtc(job.scheduled_date));
    if (priceAsOf === null) {
      unpricedService.push({
        jobId: job.id,
        propertyId: prop.id,
        scheduledDate: job.scheduled_date,
        customerName: prop.customer_name?.trim() || '',
        address: formatPropertyAddress(prop),
        routeId: job.route_id ?? null,
        routeName: job.route_id ? (routeNameById.get(job.route_id) ?? null) : null,
      });
    }
  }
  unpricedService.sort(
    (a, b) =>
      a.scheduledDate.localeCompare(b.scheduledDate) ||
      a.customerName.localeCompare(b.customerName) ||
      a.jobId.localeCompare(b.jobId),
  );

  // Rule 2: Priced without service (priced_no_service — expected only)
  const currentEndCutoff = businessDayEndUtc(dateTo);
  const prevEndCutoff = businessDayEndUtc(prev.to);
  const pricedNoService: PricedNoServiceRow[] = [];
  const currentExpectedPricedIds = new Set<string>();
  const prevExpectedPricedIds = new Set<string>();

  for (const prop of properties) {
    if (!prop.is_active) continue;

    const currentPrice = resolveFieldAsOf(prop, 'customer_price', currentEndCutoff);
    if (currentPrice !== null) {
      const expectedCur = isPropertyExpectedInRange(
        prop.id,
        dateFrom,
        dateTo,
        activeStopsByProperty,
        segmentsByStop,
        currentJobsByProperty,
        routeNameById,
      );
      if (expectedCur.expected) {
        currentExpectedPricedIds.add(prop.id);
        if ((currentCompletedCount.get(prop.id) ?? 0) === 0) {
          pricedNoService.push({
            propertyId: prop.id,
            customerName: prop.customer_name?.trim() || '',
            address: formatPropertyAddress(prop),
            customerPrice: normalizeStored(currentPrice) ?? 0,
            reason: expectedCur.reason,
            routeName: expectedCur.routeName,
            jobId: expectedCur.jobId,
            jobStatus: expectedCur.jobStatus,
          });
        }
      }
    }

    const prevPrice = resolveFieldAsOf(prop, 'customer_price', prevEndCutoff);
    if (prevPrice !== null) {
      const expectedPrev = isPropertyExpectedInRange(
        prop.id,
        prev.from,
        prev.to,
        activeStopsByProperty,
        segmentsByStop,
        prevJobsByProperty,
        routeNameById,
      );
      if (expectedPrev.expected) {
        prevExpectedPricedIds.add(prop.id);
      }
    }
  }
  pricedNoService.sort(
    (a, b) =>
      a.customerName.localeCompare(b.customerName) ||
      a.propertyId.localeCompare(b.propertyId),
  );

  // Rule 3: Inactive client with service (inactive_serviced)
  const inactiveServiced: InactiveServicedRow[] = [];
  for (const job of currentCompletedJobs) {
    const prop = propertyById.get(job.property_id!);
    if (!prop || prop.is_active) continue;
    inactiveServiced.push({
      jobId: job.id,
      propertyId: prop.id,
      scheduledDate: job.scheduled_date,
      customerName: prop.customer_name?.trim() || '',
      address: formatPropertyAddress(prop),
      routeId: job.route_id ?? null,
      routeName: job.route_id ? (routeNameById.get(job.route_id) ?? null) : null,
    });
  }
  inactiveServiced.sort(
    (a, b) =>
      a.scheduledDate.localeCompare(b.scheduledDate) ||
      a.customerName.localeCompare(b.customerName) ||
      a.jobId.localeCompare(b.jobId),
  );

  // Rule 4: Week-over-week variance (wow_variance)
  const wowCandidates = new Set<string>([
    ...currentCompletedCount.keys(),
    ...prevCompletedCount.keys(),
    ...currentExpectedPricedIds,
    ...prevExpectedPricedIds,
  ]);

  const wowVariance: WowVarianceRow[] = [];
  for (const propId of wowCandidates) {
    const prop = propertyById.get(propId);
    if (!prop) continue;

    const previousVisits = prevCompletedCount.get(propId) ?? 0;
    const currentVisits = currentCompletedCount.get(propId) ?? 0;
    const visitDelta = currentVisits - previousVisits;

    const previousCustomerPrice = resolveFieldAsOf(prop, 'customer_price', prevEndCutoff);
    const currentCustomerPrice = resolveFieldAsOf(prop, 'customer_price', currentEndCutoff);
    const previousTechnicianPay = resolveFieldAsOf(prop, 'technician_pay', prevEndCutoff);
    const currentTechnicianPay = resolveFieldAsOf(prop, 'technician_pay', currentEndCutoff);

    if (
      Math.abs(visitDelta) >= 1 ||
      moneyDiffers(previousCustomerPrice, currentCustomerPrice) ||
      moneyDiffers(previousTechnicianPay, currentTechnicianPay)
    ) {
      wowVariance.push({
        propertyId: prop.id,
        customerName: prop.customer_name?.trim() || '',
        address: formatPropertyAddress(prop),
        previousVisits,
        currentVisits,
        visitDelta,
        previousCustomerPrice,
        currentCustomerPrice,
        previousTechnicianPay,
        currentTechnicianPay,
      });
    }
  }
  wowVariance.sort(
    (a, b) =>
      a.customerName.localeCompare(b.customerName) ||
      a.propertyId.localeCompare(b.propertyId),
  );

  const counts: BillingExceptionCounts = {
    unpricedService: unpricedService.length,
    pricedNoService: pricedNoService.length,
    inactiveServiced: inactiveServiced.length,
    wowVariance: wowVariance.length,
    total:
      unpricedService.length +
      pricedNoService.length +
      inactiveServiced.length +
      wowVariance.length,
  };

  return {
    dateFrom,
    dateTo,
    previousDateFrom: prev.from,
    previousDateTo: prev.to,
    type,
    counts,
    unpricedService: !type || type === 'unpriced_service' ? unpricedService : [],
    pricedNoService: !type || type === 'priced_no_service' ? pricedNoService : [],
    inactiveServiced: !type || type === 'inactive_serviced' ? inactiveServiced : [],
    wowVariance: !type || type === 'wow_variance' ? wowVariance : [],
  };
}
