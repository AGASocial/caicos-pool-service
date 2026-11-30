/**
 * Company-scoped delivery-log page loader shared by `GET /api/report-deliveries` (KAN-152) and
 * the KAN-202 ops-agent report-deliveries tool, so both read exactly the same rows.
 */
import { isMissingColumnError } from '@/lib/customer-reports/delivery-log';
import {
  MAX_SEARCH_PROPERTY_IDS,
  applyDeliveryLogFilters,
  mapDeliveryRow,
  type DeliveryFilterChain,
  type DeliveryLogQuery,
  type DeliveryRow,
} from '@/lib/customer-reports/delivery-log-query';
import type { CadenzaSupabaseClient } from '@/lib/supabase-cadenza';

export const DELIVERY_SELECT = `
  id,
  job_id,
  property_id,
  recipient,
  status,
  reason,
  attempt_count,
  trigger_source,
  triggered_by,
  created_at,
  updated_at,
  job:cadenza_service_jobs!job_id(id, scheduled_date, status),
  property:cadenza_properties!property_id(id, customer_name, address, city),
  actor:cadenza_profiles!triggered_by(full_name)
`;

export function isDeliveryLogSchemaPending(
  error: { code?: string; message?: string } | null,
): boolean {
  return Boolean(error) && (isMissingColumnError(error) || error?.code === '42P01');
}

export type DeliveryLogPageResult =
  | {
      ok: true;
      data: ReturnType<typeof mapDeliveryRow>[];
      pagination: { page: number; limit: number; total: number; hasMore: boolean };
      unsentCount: number;
    }
  | { ok: false; schemaPending: boolean; error: string };

export async function fetchDeliveryLogPage(
  client: CadenzaSupabaseClient,
  companyId: string,
  query: DeliveryLogQuery,
): Promise<DeliveryLogPageResult> {
  // Text search: matching properties (name / address / city) in this company, plus recipient.
  let searchPropertyIds: string[] = [];
  if (query.q) {
    const { data: matches, error: matchError } = await client
      .from('cadenza_properties')
      .select('id')
      .eq('company_id', companyId)
      .or(`customer_name.ilike.%${query.q}%,address.ilike.%${query.q}%,city.ilike.%${query.q}%`)
      .limit(MAX_SEARCH_PROPERTY_IDS);
    if (matchError) {
      console.error('delivery log property search failed:', matchError.message);
      return { ok: false, schemaPending: false, error: matchError.message };
    }
    searchPropertyIds = (matches ?? []).map((row) => row.id as string);
  }

  const from = (query.page - 1) * query.limit;
  const to = from + query.limit - 1;

  const base = client.from('customer_report_deliveries').select(DELIVERY_SELECT, { count: 'exact' });
  const filtered = applyDeliveryLogFilters(
    base as unknown as DeliveryFilterChain,
    companyId,
    query,
    searchPropertyIds,
  ) as unknown as typeof base;

  const { data, error, count } = await filtered
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(from, to);

  if (error) {
    if (isDeliveryLogSchemaPending(error)) {
      return { ok: false, schemaPending: true, error: 'Delivery log schema is not available yet' };
    }
    console.error('delivery log query failed:', error.message);
    return { ok: false, schemaPending: false, error: error.message };
  }

  // Badge for the Unsent tab: independent of the other filters, still company scoped.
  const { count: unsentCount } = await client
    .from('customer_report_deliveries')
    .select('id', { count: 'exact', head: true })
    .eq('company_id', companyId)
    .in('status', ['queued', 'failed']);

  const now = new Date();
  const total = count ?? (data ?? []).length;
  return {
    ok: true,
    data: ((data ?? []) as unknown as DeliveryRow[]).map((row) => mapDeliveryRow(row, now)),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      hasMore: from + (data ?? []).length < total,
    },
    unsentCount: unsentCount ?? 0,
  };
}
