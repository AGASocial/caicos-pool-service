/**
 * Shared job-list query pieces. `GET /api/jobs` and the KAN-202 ops-agent tools read jobs with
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
  limit: number;
};

/**
 * Jobs in [dateFrom, dateTo] ordered like the Jobs list (date, time, id). RLS scopes the rows to
 * the caller's company; `companyId` is also applied explicitly.
 */
export async function fetchJobsInRange(
  client: CadenzaSupabaseClient,
  companyId: string,
  filters: JobListFilters,
): Promise<Array<Record<string, unknown>>> {
  let query = client
    .from('cadenza_service_jobs')
    .select(JOB_LIST_SELECT)
    .eq('company_id', companyId)
    .gte('scheduled_date', filters.dateFrom)
    .lte('scheduled_date', filters.dateTo)
    .order('scheduled_date', { ascending: true })
    .order('scheduled_time', { ascending: true, nullsFirst: false })
    .order('id', { ascending: true });

  if (filters.excludeStatuses?.length) {
    query = query.not('status', 'in', `(${filters.excludeStatuses.join(',')})`);
  }

  const { data, error } = await query.limit(filters.limit);
  if (error) throw new Error(`jobs query failed: ${error.message}`);
  return (data ?? []) as unknown as Array<Record<string, unknown>>;
}
