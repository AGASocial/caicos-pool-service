/**
 * Shared job-list query pieces. `GET /api/jobs` and the ops-agent tools read jobs with
 * the same select so the assistant answers from exactly what the Jobs screen shows.
 */
import type { CadenzaSupabaseClient } from '@/lib/supabase-cadenza';

export const JOB_LIST_SELECT = `
  id, property_id, technician_id, route_id, scheduled_date, scheduled_time, status,
  job_source, visit_kind_id,
  property:cadenza_properties!property_id(id, customer_name, address),
  technician:cadenza_profiles!technician_id(id, full_name),
  route:cadenza_routes!route_id(id, name),
  visit_kind:cadenza_visit_reasons!visit_kind_id(id, slug, label)
`;

export type JobListFilters = {
  dateFrom: string;
  dateTo: string;
  /** Statuses to leave out (for example `completed`, `cancelled` for incomplete visits). */
  excludeStatuses?: string[];
  /** If set, only these statuses (takes precedence over exclude when both would apply). */
  statuses?: string[];
  technicianId?: string;
  propertyId?: string;
  visitKindId?: string;
  limit: number;
};

type JobFilterBase = Omit<JobListFilters, 'limit'>;

function applyJobFilters(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  query: any,
  companyId: string,
  filters: JobFilterBase,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): any {
  let q = query
    .eq('company_id', companyId)
    .gte('scheduled_date', filters.dateFrom)
    .lte('scheduled_date', filters.dateTo);

  if (filters.technicianId) q = q.eq('technician_id', filters.technicianId);
  if (filters.propertyId) q = q.eq('property_id', filters.propertyId);
  if (filters.visitKindId) q = q.eq('visit_kind_id', filters.visitKindId);

  if (filters.statuses?.length) {
    q = q.in('status', filters.statuses);
  } else if (filters.excludeStatuses?.length) {
    q = q.not('status', 'in', `(${filters.excludeStatuses.join(',')})`);
  }

  return q;
}

/**
 * Exact count of jobs matching filters (query-builder `count: 'exact'`, no row payload).
 */
export async function countJobsInRange(
  client: CadenzaSupabaseClient,
  companyId: string,
  filters: JobFilterBase,
): Promise<number> {
  let query = client.from('cadenza_service_jobs').select('id', { count: 'exact', head: true });
  query = applyJobFilters(query, companyId, filters);
  const { count, error } = await query;
  if (error) throw new Error(`jobs count failed: ${error.message}`);
  return count ?? 0;
}

const JOB_STATUSES_FOR_BREAKDOWN = [
  'pending',
  'in_progress',
  'completed',
  'cancelled',
  'skipped',
] as const;

/** Per-status exact counts over the filtered set (not over a truncated sample). */
export async function countJobsByStatus(
  client: CadenzaSupabaseClient,
  companyId: string,
  filters: JobFilterBase,
): Promise<Record<string, number>> {
  const byStatus: Record<string, number> = {};
  await Promise.all(
    JOB_STATUSES_FOR_BREAKDOWN.map(async (status) => {
      if (filters.statuses?.length && !filters.statuses.includes(status)) return;
      if (filters.excludeStatuses?.includes(status)) return;
      const n = await countJobsInRange(client, companyId, {
        ...filters,
        statuses: [status],
        excludeStatuses: undefined,
      });
      if (n > 0) byStatus[status] = n;
    }),
  );
  return byStatus;
}

/**
 * Jobs in [dateFrom, dateTo] ordered like the Jobs list (date, time, id). RLS scopes the rows to
 * the caller's company; `companyId` is also applied explicitly.
 */
export async function fetchJobsInRange(
  client: CadenzaSupabaseClient,
  companyId: string,
  filters: JobListFilters,
): Promise<Array<Record<string, unknown>>> {
  let query = client.from('cadenza_service_jobs').select(JOB_LIST_SELECT);
  query = applyJobFilters(query, companyId, filters);
  query = query
    .order('scheduled_date', { ascending: true })
    .order('scheduled_time', { ascending: true, nullsFirst: false })
    .order('id', { ascending: true });

  const { data, error } = await query.limit(filters.limit);
  if (error) throw new Error(`jobs query failed: ${error.message}`);
  return (data ?? []) as unknown as Array<Record<string, unknown>>;
}
