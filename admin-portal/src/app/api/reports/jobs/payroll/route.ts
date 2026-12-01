/**
 * GET /api/reports/jobs/payroll?date_from=&date_to=[&technician_id=&route_id=&format=csv|xlsx|json&locale=&tz=&summary=1]
 *
 * Payroll export: per-technician completed pools for a date range, with property
 * rates as of scheduled_date, optional extras (KAN-157), and CSV / Excel / JSON.
 */
import { NextRequest, NextResponse } from 'next/server';
import { withApiTiming } from '@/lib/api-timing';
import { createAuthenticatedRouteClient } from '@/lib/supabase-server';
import type { CadenzaSupabaseClient } from '@/lib/supabase-cadenza';
import { entitlementError, hasEntitlement } from '@/lib/entitlements';
import {
  buildPayrollCsv,
  buildPayrollTotals,
  buildTechnicianTotals,
  indexPriceHistory,
  isPayrollUuid,
  isValidDate,
  mapPayrollRows,
  payrollLocale,
  statsCompletedTotal,
  type PayrollTechSummary,
} from '@/lib/payroll-export';
import { buildPayrollXlsx } from '@/lib/payroll-xlsx';

export const runtime = 'nodejs';

const MAX_RANGE_DAYS = 93;
const PAGE = 1000;
const MAX_ROWS = 50_000;
const HISTORY_CHUNK = 200;

const PAYROLL_SELECT_BASE = `
  id, scheduled_date, updated_at, technician_id, route_id, property_id,
  technician:cadenza_profiles!technician_id ( full_name ),
  route:cadenza_routes!route_id ( name ),
  property:cadenza_properties ( customer_name, address, city, state, zip, customer_price, technician_pay ),
  reports:cadenza_service_reports!job_id ( departure_time, is_deleted )
`;

const PAYROLL_SELECT_WITH_EXTRAS = `
  id, scheduled_date, updated_at, technician_id, route_id, property_id,
  extra_customer_price, extra_technician_pay,
  technician:cadenza_profiles!technician_id ( full_name ),
  route:cadenza_routes!route_id ( name ),
  property:cadenza_properties ( customer_name, address, city, state, zip, customer_price, technician_pay ),
  reports:cadenza_service_reports!job_id ( departure_time, is_deleted )
`;

type StatsTech = { technicianId: string; fullName: string; total: number; completed: number };

type PgError = { code?: string; message?: string };

function isUndefinedColumn(err: unknown): boolean {
  return (err as PgError)?.code === '42703';
}

function isUndefinedTable(err: unknown): boolean {
  const e = err as PgError;
  if (e?.code === '42P01') return true;
  const msg = (e?.message ?? '').toLowerCase();
  return msg.includes('does not exist') && msg.includes('cadenza_property_price_history');
}

function parseFormat(raw: string | null): 'csv' | 'xlsx' | 'json' {
  if (raw === 'json') return 'json';
  if (raw === 'xlsx') return 'xlsx';
  return 'csv';
}

function filenameBase(
  dateFrom: string,
  dateTo: string,
  technicianId: string | null,
  routeId: string | null,
): string {
  let name = `payroll_${dateFrom}_${dateTo}`;
  if (technicianId) name += '_technician';
  if (routeId) name += '_route';
  return name;
}

type JobsQuery = {
  select: (cols: string) => JobsQuery;
  eq: (col: string, val: unknown) => JobsQuery;
  gte: (col: string, val: unknown) => JobsQuery;
  lte: (col: string, val: unknown) => JobsQuery;
  not: (col: string, op: string, val: unknown) => JobsQuery;
  order: (col: string, opts: { ascending: boolean }) => JobsQuery;
  range: (from: number, to: number) => Promise<{ data: unknown; error: unknown }>;
};

async function loadJobsPage(
  client: CadenzaSupabaseClient,
  args: {
    companyId: string;
    dateFrom: string;
    dateTo: string;
    technicianId: string | null;
    routeId: string | null;
    select: string;
    from: number;
  },
): Promise<{ data: Record<string, unknown>[] | null; error: unknown }> {
  let q = client
    .from('cadenza_service_jobs')
    .select(args.select)
    .eq('company_id', args.companyId)
    .eq('status', 'completed')
    .eq('is_deleted', false)
    .gte('scheduled_date', args.dateFrom)
    .lte('scheduled_date', args.dateTo)
    .not('technician_id', 'is', null) as unknown as JobsQuery;

  if (args.technicianId) q = q.eq('technician_id', args.technicianId);
  if (args.routeId) q = q.eq('route_id', args.routeId);

  const { data, error } = await q
    .order('scheduled_date', { ascending: true })
    .order('id', { ascending: true })
    .range(args.from, args.from + PAGE - 1);

  return { data: (data as Record<string, unknown>[] | null) ?? null, error };
}

export async function GET(request: NextRequest) {
  return withApiTiming('GET /api/reports/jobs/payroll', async () => {
    const { supabase, user } = await createAuthenticatedRouteClient();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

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
    const format = parseFormat(searchParams.get('format'));
    if (!isValidDate(dateFrom) || !isValidDate(dateTo) || dateFrom > dateTo) {
      return NextResponse.json(
        { error: 'date_from and date_to (YYYY-MM-DD, from <= to) are required' },
        { status: 400 },
      );
    }
    const spanDays = (Date.parse(dateTo) - Date.parse(dateFrom)) / 86_400_000;
    if (spanDays > MAX_RANGE_DAYS) {
      return NextResponse.json(
        { error: `Date range too large (max ${MAX_RANGE_DAYS} days)` },
        { status: 400 },
      );
    }

    const technicianIdRaw = searchParams.get('technician_id');
    const routeIdRaw = searchParams.get('route_id');
    if (technicianIdRaw && !isPayrollUuid(technicianIdRaw)) {
      return NextResponse.json({ error: 'technician_id must be a UUID' }, { status: 400 });
    }
    if (routeIdRaw && !isPayrollUuid(routeIdRaw)) {
      return NextResponse.json({ error: 'route_id must be a UUID' }, { status: 400 });
    }

    const companyId = profile.company_id as string;
    const technicianId: string | null = technicianIdRaw;
    const routeId: string | null = routeIdRaw;

    if (technicianId) {
      const verify = await client
        .from('cadenza_profiles')
        .select('id')
        .eq('id', technicianId)
        .eq('company_id', companyId)
        .single();
      if (verify.error || !verify.data) {
        return NextResponse.json({ error: 'Technician not found' }, { status: 404 });
      }
    }

    if (routeId) {
      const verify = await client
        .from('cadenza_routes')
        .select('id')
        .eq('id', routeId)
        .eq('company_id', companyId)
        .single();
      if (verify.error || !verify.data) {
        return NextResponse.json({ error: 'Route not found' }, { status: 404 });
      }
    }

    const { data: stats, error: statsError } = await client.rpc('get_job_report_stats', {
      p_company_id: companyId,
      p_date_from: dateFrom,
      p_date_to: dateTo,
    });
    if (statsError) {
      console.error('payroll: stats error', statsError);
      return NextResponse.json({ error: statsError.message }, { status: 500 });
    }

    const warnings: string[] = [];
    let useExtras = true;
    const jobs: Record<string, unknown>[] = [];

    for (let from = 0; from <= MAX_ROWS; from += PAGE) {
      const select = useExtras ? PAYROLL_SELECT_WITH_EXTRAS : PAYROLL_SELECT_BASE;
      let { data, error } = await loadJobsPage(client, {
        companyId,
        dateFrom,
        dateTo,
        technicianId,
        routeId,
        select,
        from,
      });

      if (error && useExtras && isUndefinedColumn(error)) {
        useExtras = false;
        warnings.push('extras_unavailable');
        ({ data, error } = await loadJobsPage(client, {
          companyId,
          dateFrom,
          dateTo,
          technicianId,
          routeId,
          select: PAYROLL_SELECT_BASE,
          from,
        }));
      }

      if (error) {
        console.error('payroll: jobs error', error);
        return NextResponse.json({ error: (error as PgError).message ?? 'Query failed' }, { status: 500 });
      }

      const page = data ?? [];
      jobs.push(...page);
      if (jobs.length > MAX_ROWS) {
        return NextResponse.json(
          { error: 'PAYROLL_TOO_LARGE', message: 'Export exceeds 50000 rows' },
          { status: 422 },
        );
      }
      if (page.length < PAGE) break;
    }

    // Price history for distinct properties
    const propertyIds = [
      ...new Set(
        jobs
          .map((j) => j.property_id as string | null | undefined)
          .filter((id): id is string => typeof id === 'string' && id.length > 0),
      ),
    ];

    const historyRows: Array<{
      id?: string;
      property_id: string;
      field: string;
      old_value: unknown;
      new_value: unknown;
      created_at: string;
    }> = [];

    if (propertyIds.length > 0) {
      for (let i = 0; i < propertyIds.length; i += HISTORY_CHUNK) {
        const chunk = propertyIds.slice(i, i + HISTORY_CHUNK);
        for (let from = 0; ; from += PAGE) {
          const { data, error } = await client
            .from('cadenza_property_price_history')
            .select('id, property_id, field, old_value, new_value, created_at')
            .eq('company_id', companyId)
            .in('property_id', chunk)
            .in('field', ['customer_price', 'technician_pay'])
            .order('created_at', { ascending: true })
            .order('id', { ascending: true })
            .range(from, from + PAGE - 1);

          if (error) {
            if (isUndefinedTable(error)) {
              if (!warnings.includes('rates_current_only')) warnings.push('rates_current_only');
              break;
            }
            console.error('payroll: history error', error);
            return NextResponse.json({ error: error.message }, { status: 500 });
          }
          const page = (data ?? []) as typeof historyRows;
          historyRows.push(...page);
          if (page.length < PAGE) break;
        }
        if (warnings.includes('rates_current_only')) break;
      }
    }

    const history = indexPriceHistory(historyRows);
    const rows = mapPayrollRows(jobs as Parameters<typeof mapPayrollRows>[0], history);
    const technicianTotals = buildTechnicianTotals(rows);
    const totals = buildPayrollTotals(rows);
    const statsCompleted = statsCompletedTotal((stats as { byTechnician?: StatsTech[] })?.byTechnician);

    const filtered = Boolean(technicianId || routeId);
    const summary: PayrollTechSummary[] = filtered
      ? technicianTotals.map((t) => ({
          technicianId: t.technicianId,
          fullName: t.fullName,
          completed: t.completed,
        }))
      : ((stats as { byTechnician?: StatsTech[] })?.byTechnician ?? [])
          .filter((t) => t.completed > 0)
          .map((t) => ({
            technicianId: t.technicianId,
            fullName: t.fullName,
            completed: t.completed,
          }));

    if (!filtered && rows.length !== statsCompleted) {
      console.warn('payroll: row count differs from stats', { rows: rows.length, statsCompleted });
    }

    const tz = searchParams.get('tz') || 'America/Chicago';
    let safeTz = 'America/Chicago';
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: tz });
      safeTz = tz;
    } catch {
      /* fall back */
    }

    const locale = payrollLocale(searchParams.get('locale'));
    const baseName = filenameBase(dateFrom, dateTo, technicianId, routeId);
    const commonHeaders = {
      'Cache-Control': 'no-store',
      'X-Payroll-Rows': String(rows.length),
      'X-Payroll-Completed': String(statsCompleted),
    };

    if (format === 'json') {
      return NextResponse.json({
        dateFrom,
        dateTo,
        filters: { technicianId, routeId },
        rows,
        summary,
        technicianTotals,
        totals,
        completed: statsCompleted,
        rowCount: rows.length,
        warnings,
      });
    }

    if (format === 'xlsx') {
      const buffer = await buildPayrollXlsx(rows, {
        locale,
        timeZone: safeTz,
        technicianTotals,
        grandTotal: totals,
      });
      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          ...commonHeaders,
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${baseName}.xlsx"`,
        },
      });
    }

    const csv = buildPayrollCsv(rows, summary, {
      timeZone: safeTz,
      locale,
      includeSummary: searchParams.get('summary') === '1',
      technicianTotals,
      grandTotal: totals,
    });
    return new NextResponse(csv, {
      status: 200,
      headers: {
        ...commonHeaders,
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${baseName}.csv"`,
      },
    });
  });
}
