import { NextRequest, NextResponse } from 'next/server';
import { createAuthenticatedRouteClient } from '@/lib/supabase-server';
import type { CadenzaSupabaseClient } from '@/lib/supabase-cadenza';
import { parseBulkRequest } from '@/lib/property-pricing';
import {
  classifyBulkRpcError,
  computePreviewToken,
  fetchBulkMatches,
  loadCallerProfile,
  planBulk,
  schemaPendingResponse,
} from '@/lib/property-pricing-server';

const STALE_MESSAGE = 'The matching properties changed since the preview. Preview again before applying.';

/**
 * POST /api/properties/price-bulk/apply — applies the previewed adjustment in ONE database
 * transaction (RPC apply_property_price_bulk). The body is the preview filter plus `preview_token`.
 * If the matching set or any current amount differs from the preview: 409, nothing written. If any
 * result would be negative: 400, nothing written. Office roles only; own company only.
 */
export async function POST(request: NextRequest) {
  const { supabase, user } = await createAuthenticatedRouteClient();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const client = supabase as unknown as CadenzaSupabaseClient;
  const caller = await loadCallerProfile(client, user.id);
  if (!caller) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  if (!caller.isOffice) {
    return NextResponse.json({ error: 'Only office roles can bulk edit prices' }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  const parsed = parseBulkRequest(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }
  if (!parsed.preview_token) {
    return NextResponse.json({ error: 'preview_token is required; preview before applying' }, { status: 400 });
  }
  const { filter } = parsed;

  // Fast checks against the current state, before opening the transaction.
  const result = await fetchBulkMatches(client, caller.companyId, filter);
  if (!result.ok) {
    if (result.reason === 'schema_pending') return schemaPendingResponse();
    if (result.reason === 'too_many') return NextResponse.json({ error: result.message }, { status: 400 });
    console.error('POST price-bulk/apply failed:', result.message);
    return NextResponse.json({ error: 'Failed to apply bulk update' }, { status: 500 });
  }
  if (result.matches.length === 0 || computePreviewToken(result.matches) !== parsed.preview_token) {
    return NextResponse.json({ error: STALE_MESSAGE, code: 'STALE_PREVIEW' }, { status: 409 });
  }
  if (planBulk(result.matches, filter).negativeCount > 0) {
    return NextResponse.json({ error: 'A property would end up below 0; nothing was changed' }, { status: 400 });
  }

  // The transaction re-checks everything (company, role, same set, no negatives) under row locks.
  const { data, error } = await client.rpc('apply_property_price_bulk', {
    p_field: filter.field,
    p_match_value: filter.match_value,
    p_mode: filter.mode,
    p_amount: filter.amount,
    p_include_inactive: filter.include_inactive,
    p_expected_token: parsed.preview_token,
  });

  if (error) {
    switch (classifyBulkRpcError(error)) {
      case 'stale':
        return NextResponse.json({ error: STALE_MESSAGE, code: 'STALE_PREVIEW' }, { status: 409 });
      case 'negative':
        return NextResponse.json({ error: 'A property would end up below 0; nothing was changed' }, { status: 400 });
      case 'invalid':
        return NextResponse.json({ error: 'Invalid bulk update request' }, { status: 400 });
      case 'unauthenticated':
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      case 'forbidden':
        return NextResponse.json({ error: 'Only office roles can bulk edit prices' }, { status: 403 });
      case 'schema':
        return schemaPendingResponse();
      default:
        console.error('POST price-bulk/apply rpc failed:', error.message);
        return NextResponse.json({ error: 'Failed to apply bulk update' }, { status: 500 });
    }
  }

  const row = (Array.isArray(data) ? data[0] : data) as
    | { out_batch_id?: string; out_updated_count?: number }
    | null
    | undefined;
  if (!row?.out_batch_id) {
    console.error('POST price-bulk/apply: unexpected rpc result');
    return NextResponse.json({ error: 'Failed to apply bulk update' }, { status: 500 });
  }

  return NextResponse.json({ batch_id: row.out_batch_id, updated_count: row.out_updated_count ?? 0 });
}
