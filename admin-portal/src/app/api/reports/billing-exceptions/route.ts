/**
 * KAN-159: GET /api/reports/billing-exceptions?date_from=YYYY-MM-DD&date_to=YYYY-MM-DD&type=<optional>
 *
 * Read-only billing exceptions audit for office roles (report.view).
 * Zero writes, no email, Cache-Control: no-store.
 */
import { NextRequest, NextResponse } from 'next/server';
import { withApiTiming } from '@/lib/api-timing';
import { createAuthenticatedRouteClient } from '@/lib/supabase-server';
import type { CadenzaSupabaseClient } from '@/lib/supabase-cadenza';
import { entitlementError, hasEntitlement } from '@/lib/entitlements';
import { isValidDate } from '@/lib/payroll-export';
import {
  computeBillingExceptions,
  isBillingExceptionType,
  MAX_BILLING_EXCEPTIONS_RANGE_DAYS,
  previousPeriodRange,
  type BillingExceptionJob,
  type BillingExceptionPriceHistoryRow,
  type BillingExceptionProperty,
  type BillingExceptionRoute,
  type BillingExceptionRouteStop,
  type BillingExceptionRouteStopSchedule,
  type BillingExceptionType,
} from '@/lib/billing-exceptions';

export const runtime = 'nodejs';

const PAGE = 1000;
const CHUNK = 200;

type PgError = { code?: string; message?: string };

function isUndefinedPriceHistoryTable(err: unknown): boolean {
  const e = err as PgError;
  if (e?.code === '42P01') return true;
  const msg = (e?.message ?? '').toLowerCase();
  return msg.includes('does not exist') && msg.includes('cadenza_property_price_history');
}

async function fetchAllPages<T>(
  loadPage: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<{ rows: T[]; error: unknown }> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await loadPage(from, from + PAGE - 1);
    if (error) return { rows: [], error };
    const batch = (data as T[] | null) ?? [];
    rows.push(...batch);
    if (batch.length < PAGE) break;
  }
  return { rows, error: null };
}

async function fetchInChunks<T>(
  ids: string[],
  loadChunkPage: (
    chunkIds: string[],
    from: number,
    to: number,
  ) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<{ rows: T[]; error: unknown }> {
  const rows: T[] = [];
  for (let i = 0; i < ids.length; i += CHUNK) {
    const chunk = ids.slice(i, i + CHUNK);
    const { rows: chunkRows, error } = await fetchAllPages<T>((from, to) =>
      loadChunkPage(chunk, from, to),
    );
    if (error) return { rows: [], error };
    rows.push(...chunkRows);
  }
  return { rows, error: null };
}

export async function GET(request: NextRequest) {
  return withApiTiming('GET /api/reports/billing-exceptions', async () => {
    const { supabase, user } = await createAuthenticatedRouteClient();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const client = supabase as unknown as CadenzaSupabaseClient;
    const { data: profile, error: profileError } = await client
      .from('cadenza_profiles')
      .select('company_id, role')
      .eq('id', user.id)
      .single();

    if (profileError || !profile?.company_id) {
      return NextResponse.json({ error: 'Company not found' }, { status: 404 });
    }
    if (!hasEntitlement(profile.role as string, 'report', 'view')) {
      return NextResponse.json(entitlementError('report', 'view'), { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const dateFrom = searchParams.get('date_from');
    const dateTo = searchParams.get('date_to');
    const rawType = searchParams.get('type');

    if (!isValidDate(dateFrom) || !isValidDate(dateTo) || dateFrom > dateTo) {
      return NextResponse.json(
        { error: 'date_from and date_to (YYYY-MM-DD, from <= to) are required' },
        { status: 400 },
      );
    }

    const spanDays = Math.round((Date.parse(dateTo) - Date.parse(dateFrom)) / 86_400_000);
    if (spanDays > MAX_BILLING_EXCEPTIONS_RANGE_DAYS) {
      return NextResponse.json(
        { error: `Date range cannot exceed ${MAX_BILLING_EXCEPTIONS_RANGE_DAYS} days` },
        { status: 400 },
      );
    }

    let type: BillingExceptionType | null = null;
    if (rawType !== null && rawType !== '') {
      if (!isBillingExceptionType(rawType)) {
        return NextResponse.json(
          { error: 'Invalid type parameter' },
          { status: 400 },
        );
      }
      type = rawType;
    }

    const companyId = profile.company_id as string;
    const prev = previousPeriodRange(dateFrom, dateTo);

    // 1. Properties (company-scoped)
    const { rows: properties, error: propsError } = await fetchAllPages<BillingExceptionProperty>(
      (from, to) =>
        client
          .from('cadenza_properties')
          .select('id, company_id, customer_name, address, city, state, zip, is_active, customer_price, technician_pay')
          .eq('company_id', companyId)
          .order('id', { ascending: true })
          .range(from, to),
    );
    if (propsError) {
      return NextResponse.json({ error: 'Failed to load properties' }, { status: 500 });
    }

    // 2. Jobs across [prev.from, dateTo] (not deleted, company-scoped)
    const { rows: jobs, error: jobsError } = await fetchAllPages<BillingExceptionJob>((from, to) =>
      client
        .from('cadenza_service_jobs')
        .select('id, company_id, property_id, route_id, status, is_deleted, scheduled_date, job_source')
        .eq('company_id', companyId)
        .eq('is_deleted', false)
        .gte('scheduled_date', prev.from)
        .lte('scheduled_date', dateTo)
        .order('scheduled_date', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    );
    if (jobsError) {
      return NextResponse.json({ error: 'Failed to load service jobs' }, { status: 500 });
    }

    // 3. Routes (not deleted, company-scoped)
    const { rows: routes, error: routesError } = await fetchAllPages<BillingExceptionRoute>(
      (from, to) =>
        client
          .from('cadenza_routes')
          .select('id, company_id, name, is_active, is_deleted')
          .eq('company_id', companyId)
          .eq('is_deleted', false)
          .order('id', { ascending: true })
          .range(from, to),
    );
    if (routesError) {
      return NextResponse.json({ error: 'Failed to load routes' }, { status: 500 });
    }

    // 4. Route stops for active routes
    const activeRouteIds = routes.filter((r) => r.is_active).map((r) => r.id);
    const { rows: routeStops, error: stopsError } =
      activeRouteIds.length > 0
        ? await fetchInChunks<BillingExceptionRouteStop>(activeRouteIds, (chunk, from, to) =>
            client
              .from('cadenza_route_stops')
              .select('id, route_id, property_id, day_of_week, service_frequency, week_ordinal, is_deleted')
              .in('route_id', chunk)
              .eq('is_deleted', false)
              .order('id', { ascending: true })
              .range(from, to),
          )
        : { rows: [] as BillingExceptionRouteStop[], error: null };
    if (stopsError) {
      return NextResponse.json({ error: 'Failed to load route stops' }, { status: 500 });
    }

    // 5. Effective-dated route stop schedules
    const stopIds = routeStops.map((s) => s.id);
    const { rows: routeStopSchedules, error: schedulesError } =
      stopIds.length > 0
        ? await fetchInChunks<BillingExceptionRouteStopSchedule>(stopIds, (chunk, from, to) =>
            client
              .from('cadenza_route_stop_schedules')
              .select('id, route_stop_id, effective_from, effective_until, day_of_week, service_frequency, week_ordinal, is_deleted')
              .in('route_stop_id', chunk)
              .eq('is_deleted', false)
              .order('effective_from', { ascending: true })
              .order('id', { ascending: true })
              .range(from, to),
          )
        : { rows: [] as BillingExceptionRouteStopSchedule[], error: null };
    if (schedulesError) {
      return NextResponse.json({ error: 'Failed to load route stop schedules' }, { status: 500 });
    }

    // 6. Price history for relevant properties (company-scoped, chunked)
    const propertyIds = properties.map((p) => p.id);
    let priceHistory: BillingExceptionPriceHistoryRow[] = [];
    if (propertyIds.length > 0) {
      const { rows: histRows, error: histError } =
        await fetchInChunks<BillingExceptionPriceHistoryRow>(propertyIds, (chunk, from, to) =>
          client
            .from('cadenza_property_price_history')
            .select('id, property_id, field, old_value, new_value, created_at')
            .eq('company_id', companyId)
            .in('property_id', chunk)
            .order('created_at', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to),
        );
      if (histError && !isUndefinedPriceHistoryTable(histError)) {
        return NextResponse.json({ error: 'Failed to load price history' }, { status: 500 });
      }
      priceHistory = histError ? [] : histRows;
    }

    const result = computeBillingExceptions({
      dateFrom,
      dateTo,
      type,
      companyId,
      properties,
      jobs,
      routes,
      routeStops,
      routeStopSchedules,
      priceHistory,
    });

    return NextResponse.json(result, {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
    });
  });
}
