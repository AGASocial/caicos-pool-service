import { NextRequest, NextResponse } from 'next/server';
import { createAuthenticatedRouteClient } from '@/lib/supabase-server';
import type { CadenzaSupabaseClient } from '@/lib/supabase-cadenza';
import {
  isSchemaPendingError,
  loadCallerProfile,
  schemaPendingResponse,
  UUID_RE,
} from '@/lib/property-pricing-server';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

/**
 * GET /api/properties/[id]/price-history?limit=50 — customer price / technician pay changes for one
 * property, newest first. Office roles only; a property outside the caller's company is a 404.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: propertyId } = await params;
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
    return NextResponse.json({ error: 'Only office roles can view price history' }, { status: 403 });
  }
  if (!UUID_RE.test(propertyId)) {
    return NextResponse.json({ error: 'Property not found' }, { status: 404 });
  }

  const rawLimit = Number(new URL(request.url).searchParams.get('limit') ?? DEFAULT_LIMIT);
  const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, MAX_LIMIT) : DEFAULT_LIMIT;

  const { data: property, error: propertyError } = await client
    .from('cadenza_properties')
    .select('id')
    .eq('id', propertyId)
    .eq('company_id', caller.companyId)
    .maybeSingle();
  if (propertyError) {
    console.error('GET price-history property lookup failed:', propertyError.message);
    return NextResponse.json({ error: 'Failed to load price history' }, { status: 500 });
  }
  if (!property) {
    return NextResponse.json({ error: 'Property not found' }, { status: 404 });
  }

  const { data, error } = await client
    .from('cadenza_property_price_history')
    .select('id, field, old_value, new_value, source, batch_id, changed_by, note, created_at')
    .eq('company_id', caller.companyId)
    .eq('property_id', propertyId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit + 1);

  if (error) {
    if (isSchemaPendingError(error)) return schemaPendingResponse();
    console.error('GET price-history failed:', error.message);
    return NextResponse.json({ error: 'Failed to load price history' }, { status: 500 });
  }

  const rows = (data ?? []) as unknown as Array<Record<string, unknown>>;
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;

  // Actor display names (same company only).
  const actorIds = [...new Set(page.map((r) => r.changed_by).filter((v): v is string => typeof v === 'string'))];
  const names = new Map<string, string>();
  if (actorIds.length > 0) {
    const { data: actors } = await client
      .from('cadenza_profiles')
      .select('id, full_name')
      .eq('company_id', caller.companyId)
      .in('id', actorIds);
    for (const actor of (actors ?? []) as unknown as Array<{ id: string; full_name: string | null }>) {
      if (actor.full_name) names.set(actor.id, actor.full_name);
    }
  }

  return NextResponse.json({
    data: page.map((r) => ({
      id: r.id,
      field: r.field,
      old_value: r.old_value ?? null,
      new_value: r.new_value ?? null,
      source: r.source,
      batch_id: r.batch_id ?? null,
      changed_by: r.changed_by ?? null,
      changed_by_name: typeof r.changed_by === 'string' ? (names.get(r.changed_by) ?? null) : null,
      note: r.note ?? null,
      created_at: r.created_at,
    })),
    has_more: hasMore,
  });
}
