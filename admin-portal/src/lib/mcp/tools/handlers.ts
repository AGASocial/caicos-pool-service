/**
 * KAN-292 read-only tool loaders. company_id always from token context.
 */
import { hasEntitlement } from '@/lib/entitlements';
import {
  countJobsByStatus,
  countJobsInRange,
  fetchJobsInRange,
} from '@/lib/jobs-list';
import { toIlikePattern } from '@/lib/ops-agent/mentions';
import {
  buildPayrollTotals,
  buildTechnicianTotals,
  indexPriceHistory,
  isValidDate,
  mapPayrollRows,
} from '@/lib/payroll-export';
import {
  computeBillingExceptions,
  MAX_BILLING_EXCEPTIONS_RANGE_DAYS,
  previousPeriodRange,
  type BillingExceptionJob,
  type BillingExceptionPriceHistoryRow,
  type BillingExceptionProperty,
  type BillingExceptionRoute,
  type BillingExceptionRouteStop,
  type BillingExceptionRouteStopSchedule,
} from '@/lib/billing-exceptions';
import { MCP_MAX_SAMPLE_ROWS } from '@/lib/mcp/config';
import type { McpToolContext } from '@/lib/mcp/context';
import { stripSecrets } from '@/lib/mcp/sanitize';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

type Relation<T> = T | T[] | null | undefined;

function first<T>(value: Relation<T>): T | null {
  if (value == null) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function slimJob(row: Record<string, unknown>) {
  const property = first(
    row.property as Relation<{ customer_name?: string; address?: string }>,
  );
  const technician = first(row.technician as Relation<{ full_name?: string }>);
  const route = first(row.route as Relation<{ name?: string }>);
  return {
    id: row.id,
    date: row.scheduled_date,
    time: row.scheduled_time ?? null,
    status: row.status,
    property: property?.customer_name ?? null,
    address: property?.address ?? null,
    technician: technician?.full_name ?? null,
    route: route?.name ?? null,
  };
}

export async function loadListJobs(
  ctx: McpToolContext,
  args: Record<string, unknown>,
): Promise<{ result: Record<string, unknown>; summary: Record<string, unknown> }> {
  if (!hasEntitlement(ctx.role, 'job', 'view')) {
    return { result: { error: 'denied', message: 'Insufficient role for jobs' }, summary: { denied: true } };
  }

  const filter = typeof args.filter === 'string' ? args.filter : 'today';
  let dateFrom = ctx.today;
  let dateTo = ctx.today;
  let statuses: string[] | undefined;
  let excludeStatuses: string[] | undefined;

  if (filter === 'tomorrow') {
    dateFrom = addDays(ctx.today, 1);
    dateTo = dateFrom;
  } else if (filter === 'pending') {
    statuses = ['pending', 'in_progress'];
    if (typeof args.date_from === 'string' && DATE_RE.test(args.date_from)) dateFrom = args.date_from;
    if (typeof args.date_to === 'string' && DATE_RE.test(args.date_to)) dateTo = args.date_to;
    else dateTo = dateFrom;
  } else if (filter === 'range') {
    if (typeof args.date_from === 'string' && DATE_RE.test(args.date_from)) dateFrom = args.date_from;
    if (typeof args.date_to === 'string' && DATE_RE.test(args.date_to)) dateTo = args.date_to;
    else dateTo = dateFrom;
  }

  const spanDays = (Date.parse(dateTo) - Date.parse(dateFrom)) / 86_400_000;
  if (spanDays > 31) {
    return {
      result: { error: 'invalid_range', message: 'date range max 31 days' },
      summary: { error: 'range' },
    };
  }

  const technicianId =
    typeof args.technician_id === 'string' && args.technician_id.trim()
      ? args.technician_id.trim()
      : undefined;

  const base = {
    dateFrom,
    dateTo,
    statuses,
    excludeStatuses,
    technicianId,
  };

  const [totalCount, byStatus, sample] = await Promise.all([
    countJobsInRange(ctx.cadenza, ctx.companyId, base),
    countJobsByStatus(ctx.cadenza, ctx.companyId, base),
    fetchJobsInRange(ctx.cadenza, ctx.companyId, {
      ...base,
      limit: MCP_MAX_SAMPLE_ROWS,
    }),
  ]);

  const jobs = sample.map((row) => slimJob(row));
  const truncated = totalCount > jobs.length;

  return {
    result: {
      filter,
      date_from: dateFrom,
      date_to: dateTo,
      total_count: totalCount,
      by_status: byStatus,
      jobs,
      truncated,
    },
    summary: { total_count: totalCount, truncated, filter },
  };
}

export async function loadGetRoute(
  ctx: McpToolContext,
  args: Record<string, unknown>,
): Promise<{ result: Record<string, unknown>; summary: Record<string, unknown> }> {
  if (!hasEntitlement(ctx.role, 'route', 'view')) {
    return { result: { error: 'denied', message: 'Insufficient role for routes' }, summary: { denied: true } };
  }

  const technicianId = typeof args.technician_id === 'string' ? args.technician_id.trim() : '';
  const date =
    typeof args.date === 'string' && DATE_RE.test(args.date) ? args.date : ctx.today;
  if (!technicianId) {
    return { result: { error: 'invalid_args', message: 'technician_id required' }, summary: { error: 'args' } };
  }

  const { data: routes, error: routeErr } = await ctx.cadenza
    .from('cadenza_routes')
    .select(
      `
      id, name, technician_id, is_active,
      technician:cadenza_profiles!technician_id(id, full_name),
      stops:cadenza_route_stops(
        id, stop_order, property_id,
        property:cadenza_properties!property_id(id, customer_name, address, city, state)
      )
    `,
    )
    .eq('company_id', ctx.companyId)
    .eq('technician_id', technicianId)
    .eq('is_active', true);

  if (routeErr) throw new Error(routeErr.message);

  const jobs = await fetchJobsInRange(ctx.cadenza, ctx.companyId, {
    dateFrom: date,
    dateTo: date,
    technicianId,
    limit: MCP_MAX_SAMPLE_ROWS,
  });

  const result = stripSecrets({
    date,
    technician_id: technicianId,
    routes: routes ?? [],
    jobs_for_date: jobs.map((j) => slimJob(j)),
    jobs_total_hint: jobs.length,
  });

  return {
    result,
    summary: { route_count: (routes ?? []).length, jobs: jobs.length, date },
  };
}

export async function loadSearchCustomers(
  ctx: McpToolContext,
  args: Record<string, unknown>,
): Promise<{ result: Record<string, unknown>; summary: Record<string, unknown> }> {
  if (!hasEntitlement(ctx.role, 'property', 'view')) {
    return { result: { error: 'denied', message: 'Insufficient role for customers' }, summary: { denied: true } };
  }

  const q = typeof args.query === 'string' ? args.query.trim() : '';
  if (q.length < 2) {
    return {
      result: { error: 'invalid_args', message: 'query must be at least 2 characters' },
      summary: { error: 'args' },
    };
  }

  const pattern = toIlikePattern(q.slice(0, 80));
  const { data, error, count } = await ctx.cadenza
    .from('cadenza_properties')
    .select(
      'id, customer_name, address, city, state, zip, phone, email, is_active, customer_type',
      { count: 'exact' },
    )
    .eq('company_id', ctx.companyId)
    .or(`customer_name.ilike.${pattern},address.ilike.${pattern},city.ilike.${pattern}`)
    .order('customer_name', { ascending: true })
    .limit(MCP_MAX_SAMPLE_ROWS);

  if (error) throw new Error(error.message);

  const customers = stripSecrets(data ?? []);
  const totalCount = count ?? customers.length;

  return {
    result: {
      query: q,
      total_count: totalCount,
      customers,
      truncated: totalCount > customers.length,
    },
    summary: { total_count: totalCount, truncated: totalCount > customers.length },
  };
}

export async function loadGetCustomer(
  ctx: McpToolContext,
  args: Record<string, unknown>,
): Promise<{ result: Record<string, unknown>; summary: Record<string, unknown> }> {
  if (!hasEntitlement(ctx.role, 'property', 'view')) {
    return { result: { error: 'denied', message: 'Insufficient role for customers' }, summary: { denied: true } };
  }

  const propertyId = typeof args.property_id === 'string' ? args.property_id.trim() : '';
  if (!propertyId) {
    return { result: { error: 'invalid_args', message: 'property_id required' }, summary: { error: 'args' } };
  }

  const { data: property, error } = await ctx.cadenza
    .from('cadenza_properties')
    .select(
      'id, customer_name, address, city, state, zip, phone, email, is_active, customer_type, notes, billing_notes',
    )
    .eq('company_id', ctx.companyId)
    .eq('id', propertyId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!property) {
    return { result: { error: 'not_found', message: 'Customer not found' }, summary: { not_found: true } };
  }

  const recentJobs = await fetchJobsInRange(ctx.cadenza, ctx.companyId, {
    dateFrom: addDays(ctx.today, -30),
    dateTo: ctx.today,
    propertyId,
    limit: 10,
  });

  const { data: reports } = await ctx.cadenza
    .from('cadenza_service_reports')
    .select('id, job_id, created_at, follow_up_needed, follow_up_status')
    .eq('company_id', ctx.companyId)
    .eq('is_deleted', false)
    .in(
      'job_id',
      recentJobs.map((j) => j.id as string).filter(Boolean),
    )
    .order('created_at', { ascending: false })
    .limit(10);

  return {
    result: {
      customer: stripSecrets(property),
      recent_jobs: recentJobs.map((j) => slimJob(j)),
      recent_reports: stripSecrets(reports ?? []),
    },
    summary: { property_id: propertyId, jobs: recentJobs.length },
  };
}

export async function loadListTechnicians(
  ctx: McpToolContext,
  args: Record<string, unknown>,
): Promise<{ result: Record<string, unknown>; summary: Record<string, unknown> }> {
  if (!hasEntitlement(ctx.role, 'team', 'view')) {
    return { result: { error: 'denied', message: 'Insufficient role for team' }, summary: { denied: true } };
  }

  const activeOnly = args.active_only !== false;
  let query = ctx.cadenza
    .from('cadenza_profiles')
    .select('id, full_name, role, is_active')
    .eq('company_id', ctx.companyId)
    .in('role', ['technician', 'operations', 'admin', 'owner'])
    .order('full_name', { ascending: true })
    .limit(100);

  if (activeOnly) query = query.eq('is_active', true);

  const { data, error } = await query;
  if (error) throw new Error(error.message);

  const technicians = (data ?? []).filter((p) => (p as { role?: string }).role === 'technician');
  const team = data ?? [];

  return {
    result: {
      total_count: team.length,
      technicians,
      team,
    },
    summary: { total_count: team.length, technicians: technicians.length },
  };
}

const PAYROLL_SELECT = `
  id, scheduled_date, updated_at, technician_id, route_id, property_id,
  extra_customer_price, extra_technician_pay,
  technician:cadenza_profiles!technician_id ( full_name ),
  route:cadenza_routes!route_id ( name ),
  property:cadenza_properties ( customer_name, address, city, state, zip, customer_price, technician_pay ),
  reports:cadenza_service_reports!job_id ( departure_time, is_deleted )
`;

export async function loadPayrollSummary(
  ctx: McpToolContext,
  args: Record<string, unknown>,
): Promise<{ result: Record<string, unknown>; summary: Record<string, unknown> }> {
  // ADR-004: owner/admin only (stricter than portal report.view)
  if (ctx.role !== 'owner' && ctx.role !== 'admin') {
    return {
      result: { error: 'denied', message: 'Payroll summary is limited to owner and admin roles' },
      summary: { denied: true, role: ctx.role },
    };
  }

  const dateFrom = typeof args.date_from === 'string' ? args.date_from : '';
  const dateTo = typeof args.date_to === 'string' ? args.date_to : '';
  if (!isValidDate(dateFrom) || !isValidDate(dateTo) || dateFrom > dateTo) {
    return {
      result: { error: 'invalid_args', message: 'date_from and date_to (YYYY-MM-DD) required' },
      summary: { error: 'args' },
    };
  }
  const spanDays = (Date.parse(dateTo) - Date.parse(dateFrom)) / 86_400_000;
  if (spanDays > 93) {
    return {
      result: { error: 'invalid_range', message: 'Date range max 93 days' },
      summary: { error: 'range' },
    };
  }

  const technicianId =
    typeof args.technician_id === 'string' && args.technician_id.trim()
      ? args.technician_id.trim()
      : null;

  const jobs: Record<string, unknown>[] = [];
  const PAGE = 1000;
  for (let from = 0; from < 50_000; from += PAGE) {
    let q = ctx.cadenza
      .from('cadenza_service_jobs')
      .select(PAYROLL_SELECT)
      .eq('company_id', ctx.companyId)
      .eq('status', 'completed')
      .eq('is_deleted', false)
      .gte('scheduled_date', dateFrom)
      .lte('scheduled_date', dateTo)
      .not('technician_id', 'is', null)
      .order('scheduled_date', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + PAGE - 1);

    if (technicianId) q = q.eq('technician_id', technicianId);

    const { data, error } = await q;
    if (error) throw new Error(error.message);
    const page = (data as Record<string, unknown>[] | null) ?? [];
    jobs.push(...page);
    if (page.length < PAGE) break;
  }

  const propertyIds = [
    ...new Set(
      jobs
        .map((j) => j.property_id as string | null | undefined)
        .filter((id): id is string => typeof id === 'string' && id.length > 0),
    ),
  ];

  const historyRows: Array<{
    property_id: string;
    field: string;
    old_value: unknown;
    new_value: unknown;
    created_at: string;
  }> = [];

  for (let i = 0; i < propertyIds.length; i += 200) {
    const chunk = propertyIds.slice(i, i + 200);
    const { data, error } = await ctx.cadenza
      .from('cadenza_property_price_history')
      .select('property_id, field, old_value, new_value, created_at')
      .eq('company_id', ctx.companyId)
      .in('property_id', chunk)
      .in('field', ['customer_price', 'technician_pay']);
    if (error) {
      if (error.code === '42P01') break;
      throw new Error(error.message);
    }
    historyRows.push(...((data ?? []) as typeof historyRows));
  }

  const history = indexPriceHistory(historyRows);
  const rows = mapPayrollRows(jobs as Parameters<typeof mapPayrollRows>[0], history);
  const technicianTotals = buildTechnicianTotals(rows);
  const totals = buildPayrollTotals(rows);

  return {
    result: {
      date_from: dateFrom,
      date_to: dateTo,
      completed_jobs: rows.length,
      technician_totals: technicianTotals,
      totals,
      semantics: 'payroll_export_summary',
    },
    summary: { completed_jobs: rows.length, technicians: technicianTotals.length },
  };
}

export async function loadBillingSummary(
  ctx: McpToolContext,
  args: Record<string, unknown>,
): Promise<{ result: Record<string, unknown>; summary: Record<string, unknown> }> {
  if (!hasEntitlement(ctx.role, 'report', 'view')) {
    return { result: { error: 'denied', message: 'Insufficient role for billing summary' }, summary: { denied: true } };
  }

  const dateFrom = typeof args.date_from === 'string' ? args.date_from : addDays(ctx.today, -14);
  const dateTo = typeof args.date_to === 'string' ? args.date_to : ctx.today;
  if (!isValidDate(dateFrom) || !isValidDate(dateTo) || dateFrom > dateTo) {
    return {
      result: { error: 'invalid_args', message: 'date_from and date_to (YYYY-MM-DD) required' },
      summary: { error: 'args' },
    };
  }
  const spanDays = (Date.parse(dateTo) - Date.parse(dateFrom)) / 86_400_000;
  if (spanDays > MAX_BILLING_EXCEPTIONS_RANGE_DAYS) {
    return {
      result: { error: 'invalid_range', message: `Date range max ${MAX_BILLING_EXCEPTIONS_RANGE_DAYS} days` },
      summary: { error: 'range' },
    };
  }

  const prev = previousPeriodRange(dateFrom, dateTo);

  const { data: properties, error: propErr } = await ctx.cadenza
    .from('cadenza_properties')
    .select(
      'id, company_id, customer_name, address, city, state, zip, is_active, customer_price, technician_pay',
    )
    .eq('company_id', ctx.companyId);
  if (propErr) throw new Error(propErr.message);

  const { data: jobs, error: jobErr } = await ctx.cadenza
    .from('cadenza_service_jobs')
    .select('id, company_id, property_id, route_id, status, is_deleted, scheduled_date, job_source')
    .eq('company_id', ctx.companyId)
    .gte('scheduled_date', prev.from)
    .lte('scheduled_date', dateTo)
    .eq('is_deleted', false);
  if (jobErr) throw new Error(jobErr.message);

  const { data: routes } = await ctx.cadenza
    .from('cadenza_routes')
    .select('id, company_id, name, is_active, is_deleted')
    .eq('company_id', ctx.companyId)
    .eq('is_deleted', false);

  const activeRouteIds = (routes ?? [])
    .filter((r) => (r as { is_active?: boolean }).is_active)
    .map((r) => (r as { id: string }).id);

  let routeStops: BillingExceptionRouteStop[] = [];
  let routeStopSchedules: BillingExceptionRouteStopSchedule[] = [];
  if (activeRouteIds.length > 0) {
    const { data: stopRows } = await ctx.cadenza
      .from('cadenza_route_stops')
      .select(
        'id, route_id, property_id, day_of_week, service_frequency, week_ordinal, is_deleted',
      )
      .in('route_id', activeRouteIds)
      .eq('is_deleted', false);
    routeStops = (stopRows ?? []) as BillingExceptionRouteStop[];
    const stopIds = routeStops.map((s) => s.id);
    if (stopIds.length > 0) {
      const { data: schedRows } = await ctx.cadenza
        .from('cadenza_route_stop_schedules')
        .select(
          'id, route_stop_id, effective_from, effective_until, day_of_week, service_frequency, week_ordinal, is_deleted',
        )
        .in('route_stop_id', stopIds)
        .eq('is_deleted', false);
      routeStopSchedules = (schedRows ?? []) as BillingExceptionRouteStopSchedule[];
    }
  }

  const propertyIds = (properties ?? []).map((p) => (p as { id: string }).id);
  let priceHistory: BillingExceptionPriceHistoryRow[] = [];
  if (propertyIds.length > 0) {
    const { data: hist } = await ctx.cadenza
      .from('cadenza_property_price_history')
      .select('id, property_id, field, old_value, new_value, created_at')
      .eq('company_id', ctx.companyId)
      .in('property_id', propertyIds.slice(0, 500));
    priceHistory = (hist ?? []) as BillingExceptionPriceHistoryRow[];
  }

  const computed = computeBillingExceptions({
    dateFrom,
    dateTo,
    companyId: ctx.companyId,
    properties: (properties ?? []) as BillingExceptionProperty[],
    jobs: (jobs ?? []) as BillingExceptionJob[],
    routes: (routes ?? []) as BillingExceptionRoute[],
    routeStops,
    routeStopSchedules,
    priceHistory,
  });

  const sample = [
    ...computed.unpricedService.slice(0, 8).map((r) => ({ type: 'unpriced_service' as const, ...r })),
    ...computed.pricedNoService.slice(0, 8).map((r) => ({ type: 'priced_no_service' as const, ...r })),
    ...computed.inactiveServiced.slice(0, 8).map((r) => ({ type: 'inactive_serviced' as const, ...r })),
    ...computed.wowVariance.slice(0, 8).map((r) => ({ type: 'wow_variance' as const, ...r })),
  ].slice(0, MCP_MAX_SAMPLE_ROWS);

  return {
    result: {
      date_from: dateFrom,
      date_to: dateTo,
      semantics:
        'billing_exceptions_gaps_v1 (KAN-159). Not customer AR invoices (KAN-205). Never Cadenza SaaS Stripe.',
      counts: computed.counts,
      sample: stripSecrets(sample),
      truncated: computed.counts.total > sample.length,
    },
    summary: { total_exceptions: computed.counts.total, counts: computed.counts },
  };
}

export async function loadServiceReports(
  ctx: McpToolContext,
  args: Record<string, unknown>,
): Promise<{ result: Record<string, unknown>; summary: Record<string, unknown> }> {
  if (!hasEntitlement(ctx.role, 'report', 'view') && !hasEntitlement(ctx.role, 'job', 'view')) {
    return { result: { error: 'denied', message: 'Insufficient role for service reports' }, summary: { denied: true } };
  }

  const dateFrom =
    typeof args.date_from === 'string' && DATE_RE.test(args.date_from)
      ? args.date_from
      : addDays(ctx.today, -7);
  const dateTo =
    typeof args.date_to === 'string' && DATE_RE.test(args.date_to) ? args.date_to : ctx.today;
  const propertyId =
    typeof args.property_id === 'string' && args.property_id.trim()
      ? args.property_id.trim()
      : undefined;
  const jobId =
    typeof args.job_id === 'string' && args.job_id.trim() ? args.job_id.trim() : undefined;

  let jobsQuery = ctx.cadenza
    .from('cadenza_service_jobs')
    .select('id')
    .eq('company_id', ctx.companyId)
    .gte('scheduled_date', dateFrom)
    .lte('scheduled_date', dateTo);

  if (propertyId) jobsQuery = jobsQuery.eq('property_id', propertyId);
  if (jobId) jobsQuery = jobsQuery.eq('id', jobId);

  const { data: jobs, error: jobsErr } = await jobsQuery.limit(200);
  if (jobsErr) throw new Error(jobsErr.message);
  const jobIds = (jobs ?? []).map((j) => (j as { id: string }).id);
  if (jobIds.length === 0) {
    return {
      result: { date_from: dateFrom, date_to: dateTo, total_count: 0, reports: [], truncated: false },
      summary: { total_count: 0 },
    };
  }

  const { data: reports, error, count } = await ctx.cadenza
    .from('cadenza_service_reports')
    .select(
      `
      id, job_id, technician_id, created_at, arrival_time, departure_time,
      follow_up_needed, follow_up_status, issue_categories, service_event_types,
      job:cadenza_service_jobs!job_id(
        id, scheduled_date, status, property_id,
        property:cadenza_properties!property_id(id, customer_name, address)
      )
    `,
      { count: 'exact' },
    )
    .eq('company_id', ctx.companyId)
    .eq('is_deleted', false)
    .in('job_id', jobIds)
    .order('created_at', { ascending: false })
    .limit(MCP_MAX_SAMPLE_ROWS);

  if (error) throw new Error(error.message);

  const safe = stripSecrets(reports ?? []);
  const totalCount = count ?? safe.length;

  return {
    result: {
      date_from: dateFrom,
      date_to: dateTo,
      total_count: totalCount,
      reports: safe,
      truncated: totalCount > safe.length,
    },
    summary: { total_count: totalCount, truncated: totalCount > safe.length },
  };
}
