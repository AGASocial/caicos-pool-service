import { NextRequest, NextResponse } from 'next/server';
import { createAuthenticatedRouteClient } from '@/lib/supabase-server';
import type { CadenzaSupabaseClient } from '@/lib/supabase-cadenza';
import {
  buildPaginatedResponse,
  decodeCursor,
  parsePaginationParams,
} from '@/lib/pagination';
import { entitlementError, hasEntitlement } from '@/lib/entitlements';
import { resolveTechnicianScope } from '@/lib/technician-scope';
import { logError } from '@/lib/observability/log-error';

type RouteRow = { id: string; name: string; technician_id: string; stops?: unknown[] };

function routeSortKey(row: RouteRow): string {
  return `${row.name}|${row.id}`;
}

export async function GET(request: NextRequest) {
  const { supabase, user } = await createAuthenticatedRouteClient();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const { limit, cursor } = parsePaginationParams(searchParams);

  const client = supabase as unknown as CadenzaSupabaseClient;
  const { data: profile } = await client
    .from('cadenza_profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();

  if (!hasEntitlement(profile?.role as string | undefined, 'route', 'view')) {
    return NextResponse.json(entitlementError('route', 'view'), { status: 403 });
  }

  const technicianScope = profile
    ? await resolveTechnicianScope(client, user.id, profile.role as string)
    : null;

  if (technicianScope && !technicianScope.hasAssignedRoutes) {
    return NextResponse.json(buildPaginatedResponse([], limit, routeSortKey));
  }

  let query = client
    .from('cadenza_routes')
    .select(`
      id,
      name,
      technician_id,
      day_of_week,
      is_active,
      created_at,
      technician:cadenza_profiles!technician_id(id, full_name),
      stops:cadenza_route_stops(id)
    `)
    .order('name', { ascending: true })
    .order('id', { ascending: true });

  if (technicianScope) {
    query = query.in('id', technicianScope.routeIds);
  }

  if (cursor) {
    const decoded = decodeCursor(cursor);
    if (decoded) {
      const [cursorName, cursorId] = decoded.sortKey.split('|');
      const id = cursorId || decoded.id;
      query = query.or(
        `name.gt.${cursorName},and(name.eq.${cursorName},id.gt.${id})`,
      );
    }
  }

  query = query.limit(limit + 1);

  const { data: routes, error } = await query;

  if (error) {
    logError('Supabase error fetching routes:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const withCount = (routes || []).map((r: RouteRow) => ({
    ...r,
    stop_count: Array.isArray(r.stops) ? r.stops.length : 0,
    stops: undefined,
  }));

  return NextResponse.json(
    buildPaginatedResponse(withCount as RouteRow[], limit, routeSortKey),
  );
}

export async function POST(request: NextRequest) {
  const { supabase, user } = await createAuthenticatedRouteClient();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { name, technician_id } = body;

    if (!name || !technician_id) {
      return NextResponse.json(
        { error: 'name and technician_id are required' },
        { status: 400 }
      );
    }

    const { data: profile, error: profileError } = await (supabase as unknown as CadenzaSupabaseClient)
      .from('cadenza_profiles')
      .select('company_id')
      .eq('id', user.id)
      .single();

    if (profileError || !profile?.company_id) {
      return NextResponse.json(
        { error: 'User profile or company not found. Sign up with a Cadenza company first.' },
        { status: 403 }
      );
    }

    const { data, error } = await (supabase as unknown as CadenzaSupabaseClient)
      .from('cadenza_routes')
      .insert({
        company_id: profile.company_id,
        name: String(name).trim(),
        technician_id,
        is_active: true,
      })
      .select('id, name, technician_id, day_of_week, is_active, created_at')
      .single();

    if (error) {
      logError('Supabase error creating route:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(data);
  } catch (e) {
    logError('POST /api/routes error:', e);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
