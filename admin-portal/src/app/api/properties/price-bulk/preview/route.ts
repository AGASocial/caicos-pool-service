import { NextRequest, NextResponse } from 'next/server';
import { createAuthenticatedRouteClient } from '@/lib/supabase-server';
import type { CadenzaSupabaseClient } from '@/lib/supabase-cadenza';
import { parseBulkRequest } from '@/lib/property-pricing';
import {
  computePreviewToken,
  fetchBulkMatches,
  loadCallerProfile,
  planBulk,
  schemaPendingResponse,
} from '@/lib/property-pricing-server';

/**
 * POST /api/properties/price-bulk/preview — read-only. Lists the caller's company's properties
 * whose amount currently equals `match_value` (null = unset) with the amount each would get, plus
 * a `preview_token` that apply must echo back. Office roles only. Nothing is written.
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

  const result = await fetchBulkMatches(client, caller.companyId, parsed.filter);
  if (!result.ok) {
    if (result.reason === 'schema_pending') return schemaPendingResponse();
    if (result.reason === 'too_many') return NextResponse.json({ error: result.message }, { status: 400 });
    console.error('POST price-bulk/preview failed:', result.message);
    return NextResponse.json({ error: 'Failed to preview bulk update' }, { status: 500 });
  }

  const { items, negativeCount } = planBulk(result.matches, parsed.filter);
  if (negativeCount > 0) {
    return NextResponse.json(
      { error: `${negativeCount} propert${negativeCount === 1 ? 'y' : 'ies'} would end up below 0; nothing can be applied` },
      { status: 400 },
    );
  }

  return NextResponse.json({
    count: items.length,
    items: items.map((i) => ({
      id: i.id,
      customer_name: i.customer_name,
      address: i.address,
      current: i.current,
      next: i.next,
    })),
    preview_token: computePreviewToken(result.matches),
  });
}
