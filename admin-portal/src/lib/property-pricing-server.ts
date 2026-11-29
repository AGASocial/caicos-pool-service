/**
 * KAN-156: server-side helpers for property pricing (history writes, bulk matching, preview token).
 * Every query is filtered by the caller's company_id; nothing here reads across companies.
 */
import { createHash } from 'crypto';
import { NextResponse } from 'next/server';
import type { CadenzaSupabaseClient } from '@/lib/supabase-cadenza';
import { isMissingColumnError } from '@/lib/customer-reports/delivery-log';
import { isOfficeRole } from '@/lib/entitlements';
import {
  computeNextAmount,
  isNegative,
  normalizeStored,
  PRICE_SELECT,
  toCents,
  type BulkFilter,
  type PriceAmount,
  type PriceChange,
  type PriceField,
} from '@/lib/property-pricing';

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Hard cap so a preview / apply stays reviewable and fast. */
export const MAX_BULK_PROPERTIES = 5000;
const PAGE_SIZE = 1000;

export { PRICE_SELECT };

export function schemaPendingResponse() {
  return NextResponse.json(
    { error: 'Property pricing schema is not available yet', code: 'SCHEMA_PENDING' },
    { status: 503 },
  );
}

/** True for "column / table / function does not exist yet" (migration pending). */
export function isSchemaPendingError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  if (isMissingColumnError(error)) return true;
  if (['42P01', 'PGRST205', '42883', 'PGRST202'].includes(error.code ?? '')) return true;
  return /relation .* does not exist|could not find the (table|function)/i.test(error.message ?? '');
}

export type CallerProfile = { companyId: string; role: string | null; isOffice: boolean };

export async function loadCallerProfile(
  client: CadenzaSupabaseClient,
  userId: string,
): Promise<CallerProfile | null> {
  const { data } = await client
    .from('cadenza_profiles')
    .select('company_id, role')
    .eq('id', userId)
    .maybeSingle();
  const row = data as { company_id?: string | null; role?: string | null } | null;
  if (!row?.company_id) return null;
  const role = row.role ?? null;
  return { companyId: String(row.company_id), role, isOffice: isOfficeRole(role) };
}

// ---------------------------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------------------------

export type HistoryRowInput = PriceChange & {
  company_id: string;
  property_id: string;
  source: 'manual' | 'bulk';
  batch_id: string | null;
  changed_by: string;
};

export function buildManualHistoryRows(
  changes: PriceChange[],
  ctx: { companyId: string; propertyId: string; userId: string },
): HistoryRowInput[] {
  return changes.map((change) => ({
    company_id: ctx.companyId,
    property_id: ctx.propertyId,
    field: change.field,
    old_value: change.old_value,
    new_value: change.new_value,
    source: 'manual' as const,
    batch_id: null,
    changed_by: ctx.userId,
  }));
}

// ---------------------------------------------------------------------------------------------
// Bulk matching + preview token
// ---------------------------------------------------------------------------------------------

export type BulkMatch = {
  id: string;
  customer_name: string;
  address: string | null;
  current: PriceAmount;
};

export type BulkMatchResult =
  | { ok: true; matches: BulkMatch[] }
  | { ok: false; reason: 'schema_pending' | 'too_many' | 'error'; message: string };

/**
 * Properties of `companyId` whose `field` currently equals `match_value` (null => unset only,
 * never 0). Inactive ones are skipped unless include_inactive. Read-only.
 */
export async function fetchBulkMatches(
  client: CadenzaSupabaseClient,
  companyId: string,
  filter: BulkFilter,
): Promise<BulkMatchResult> {
  const matches: BulkMatch[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    let query = client
      .from('cadenza_properties')
      .select(`id, customer_name, address, is_active, ${filter.field}`)
      .eq('company_id', companyId);
    if (!filter.include_inactive) query = query.eq('is_active', true);
    query = filter.match_value === null ? query.is(filter.field, null) : query.eq(filter.field, filter.match_value);
    const { data, error } = await query
      .order('customer_name', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) {
      return {
        ok: false,
        reason: isSchemaPendingError(error) ? 'schema_pending' : 'error',
        message: error.message,
      };
    }
    const rows = (data ?? []) as unknown as Array<Record<string, unknown>>;
    for (const row of rows) {
      matches.push({
        id: String(row.id),
        customer_name: String(row.customer_name ?? ''),
        address: row.address == null ? null : String(row.address),
        current: normalizeStored(row[filter.field]),
      });
    }
    if (matches.length > MAX_BULK_PROPERTIES) {
      return {
        ok: false,
        reason: 'too_many',
        message: `More than ${MAX_BULK_PROPERTIES} properties match; narrow the filter`,
      };
    }
    if (rows.length < PAGE_SIZE) break;
  }
  return { ok: true, matches };
}

/**
 * Fingerprint of the previewed set: sha256 hex of "<id>:<current>" pairs, ids ascending (plain
 * code-unit order = Postgres COLLATE "C"), current as 2-decimal text or "null", joined by ",".
 * The SQL function apply_property_price_bulk builds the identical string.
 */
export function computePreviewToken(matches: ReadonlyArray<Pick<BulkMatch, 'id' | 'current'>>): string {
  const canonical = [...matches]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((m) => {
      const cents = m.current === null ? null : toCents(m.current);
      return `${m.id}:${cents === null ? 'null' : (cents / 100).toFixed(2)}`;
    })
    .join(',');
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export type BulkPlanItem = BulkMatch & { next: PriceAmount };

/** Next amount for every match, plus how many would go negative (the whole batch is then refused). */
export function planBulk(matches: BulkMatch[], filter: BulkFilter): { items: BulkPlanItem[]; negativeCount: number } {
  const items = matches.map((m) => ({ ...m, next: computeNextAmount(filter.mode, m.current, filter.amount) }));
  return { items, negativeCount: items.filter((i) => isNegative(i.next)).length };
}

export type BulkRpcErrorKind = 'stale' | 'negative' | 'forbidden' | 'unauthenticated' | 'invalid' | 'schema' | 'other';

export function classifyBulkRpcError(error: { code?: string; message?: string }): BulkRpcErrorKind {
  const message = error.message ?? '';
  if (message.includes('PRICE_BULK_STALE')) return 'stale';
  if (message.includes('PRICE_BULK_NEGATIVE')) return 'negative';
  if (message.includes('PRICE_BULK_FORBIDDEN')) return 'forbidden';
  if (message.includes('PRICE_BULK_UNAUTHENTICATED')) return 'unauthenticated';
  if (message.includes('PRICE_BULK_INVALID')) return 'invalid';
  if (isSchemaPendingError(error)) return 'schema';
  return 'other';
}

export type { PriceField };
