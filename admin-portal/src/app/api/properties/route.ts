import { NextRequest, NextResponse } from 'next/server';
import { createAuthenticatedRouteClient } from '@/lib/supabase-server';
import type { CadenzaSupabaseClient } from '@/lib/supabase-cadenza';
import {
  buildPaginatedResponse,
  decodeCursor,
  parsePaginationParams,
} from '@/lib/pagination';
import { resolveTechnicianScope } from '@/lib/technician-scope';
import { isMissingColumnError } from '@/lib/customer-reports/delivery-log';
import { isOfficeRole } from '@/lib/entitlements';
import { parseIsSharedInput } from '@/lib/shared-property';
import { diffPriceChanges, parsePricingInput, PRICE_FIELDS, sanitizeForRole } from '@/lib/property-pricing';
import {
  buildManualHistoryRows,
  isSchemaPendingError,
  PRICE_SELECT,
  schemaPendingResponse,
} from '@/lib/property-pricing-server';

const PROPERTY_BASE_FIELDS =
  'id, customer_name, customer_email, customer_phone, address, city, state, zip, gate_code, pool_type, pool_surface, notes, is_active, is_shared, created_at';

/**
 * Column lists to try, most complete first. KAN-156 amounts are office-only; KAN-155 `is_shared`
 * and the KAN-156 columns may not exist yet (migrations pending), so fall back instead of failing.
 */
function propertyFieldVariants(isOffice: boolean): string[] {
  const withoutShared = PROPERTY_BASE_FIELDS.replace(' is_shared,', '');
  return [
    ...(isOffice ? [`${PROPERTY_BASE_FIELDS}, ${PRICE_SELECT}`] : []),
    PROPERTY_BASE_FIELDS,
    withoutShared,
  ];
}

function attachRouteFromStopRow(row: Record<string, unknown>): Record<string, unknown> {
  const stops = row.cadenza_route_stops ?? row.stops;
  const rest = { ...row };
  delete rest.cadenza_route_stops;
  delete rest.stops;
  let stop: Record<string, unknown> | undefined;
  if (Array.isArray(stops)) {
    stop = stops[0] as Record<string, unknown> | undefined;
  } else if (stops && typeof stops === 'object') {
    stop = stops as Record<string, unknown>;
  }
  let route: { id: string; name: string } | null = null;
  if (stop) {
    const nested = stop.cadenza_routes ?? stop.route;
    const routeObj = Array.isArray(nested)
      ? (nested[0] as Record<string, unknown> | undefined)
      : (nested as Record<string, unknown> | undefined);
    if (routeObj?.id != null && routeObj?.name != null) {
      route = { id: String(routeObj.id), name: String(routeObj.name) };
    }
  }
  return { ...rest, route };
}

type PropertyRow = { id: string; customer_name: string };

function propertySortKey(row: PropertyRow): string {
  return `${row.customer_name}|${row.id}`;
}

/**
 * List properties for the current user's company.
 * Query: active_only, include_route, unassigned, limit, cursor
 */
export async function GET(request: NextRequest) {
  const { supabase, user } = await createAuthenticatedRouteClient();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const activeOnly = searchParams.get('active_only') !== 'false';
  const includeRoute =
    searchParams.get('include_route') === '1' || searchParams.get('include_route') === 'true';
  const unassignedOnly =
    searchParams.get('unassigned') === '1' || searchParams.get('unassigned') === 'true';
  const { limit, cursor } = parsePaginationParams(searchParams);

  const client = supabase as unknown as CadenzaSupabaseClient;
  const { data: profile } = await client
    .from('cadenza_profiles')
    .select('role, company_id')
    .eq('id', user.id)
    .maybeSingle();

  const technicianScope = profile
    ? await resolveTechnicianScope(client, user.id, profile.role as string)
    : null;
  const callerRole = (profile?.role as string | undefined) ?? null;
  const isOffice = isOfficeRole(callerRole);

  if (technicianScope && !technicianScope.hasAssignedRoutes) {
    return NextResponse.json(buildPaginatedResponse([], limit, propertySortKey));
  }

  if (technicianScope && technicianScope.propertyIds.length === 0) {
    return NextResponse.json(buildPaginatedResponse([], limit, propertySortKey));
  }

  const decodedCursor = cursor ? decodeCursor(cursor) : null;

  const runQuery = (baseFields: string) => {
    const select = includeRoute
      ? `${baseFields}, stops:cadenza_route_stops!left(route_id, cadenza_routes(id, name))`
      : unassignedOnly
        ? `${baseFields}, stops:cadenza_route_stops!left(id)`
        : baseFields;

    let query = client
      .from('cadenza_properties')
      .select(select)
      .order('customer_name', { ascending: true })
      .order('id', { ascending: true });

    // Explicit company filter on top of RLS (amounts are sensitive).
    if (profile?.company_id) {
      query = query.eq('company_id', profile.company_id as string);
    }

    if (technicianScope) {
      query = query.in('id', technicianScope.propertyIds);
    }

    if (activeOnly) {
      query = query.eq('is_active', true);
    }

    if (unassignedOnly) {
      query = query.is('stops', null);
    }

    if (decodedCursor) {
      const [cursorName, cursorId] = decodedCursor.sortKey.split('|');
      const id = cursorId || decodedCursor.id;
      query = query.or(
        `customer_name.gt.${cursorName},and(customer_name.eq.${cursorName},id.gt.${id})`,
      );
    }

    return query.limit(limit + 1);
  };

  let data: unknown;
  let error: { code?: string; message: string } | null = null;
  for (const variant of propertyFieldVariants(isOffice)) {
    ({ data, error } = await runQuery(variant));
    if (!error || !isMissingColumnError(error)) break;
  }

  if (error) {
    console.error('Supabase error fetching properties:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Amounts are office-only: strip them for every other role even if a row carried them.
  const rows = ((data ?? []) as unknown as Record<string, unknown>[]).map((r) =>
    sanitizeForRole(r, callerRole) as Record<string, unknown>,
  );
  const mapped = includeRoute
    ? rows.map((r) => attachRouteFromStopRow(r))
    : rows.map((r) => {
        const copy = { ...r };
        delete copy.stops;
        return copy;
      });

  return NextResponse.json(
    buildPaginatedResponse(mapped as PropertyRow[], limit, propertySortKey),
  );
}

/**
 * Create a property for the current user's company.
 */
export async function POST(request: NextRequest) {
  const { supabase, user } = await createAuthenticatedRouteClient();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data: profile, error: profileError } = await (supabase as unknown as CadenzaSupabaseClient)
    .from('cadenza_profiles')
    .select('company_id, role')
    .eq('id', user.id)
    .single();

  if (profileError || !profile?.company_id) {
    return NextResponse.json(
      { error: 'User profile or company not found. Sign up with a Cadenza company first.' },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const {
      customer_name,
      address,
      customer_email,
      customer_phone,
      city,
      state,
      zip,
      gate_code,
      pool_type,
      pool_surface,
      equipment_notes,
      notes,
      is_active,
    } = body;

    if (!customer_name || !address) {
      return NextResponse.json(
        { error: 'customer_name and address are required' },
        { status: 400 }
      );
    }

    const shared = parseIsSharedInput(body, profile.role as string | null);
    if (!shared.ok) {
      return NextResponse.json({ error: shared.error }, { status: shared.status });
    }

    const pricing = parsePricingInput(body, profile.role as string | null);
    if (!pricing.ok) {
      return NextResponse.json({ error: pricing.error }, { status: pricing.status });
    }
    const pricingFields = PRICE_FIELDS.filter((f) => pricing.provided[f] !== undefined);

    const client = supabase as unknown as CadenzaSupabaseClient;
    const { data, error } = await client
      .from('cadenza_properties')
      .insert({
        company_id: profile.company_id,
        customer_name: String(customer_name).trim(),
        address: String(address).trim(),
        customer_email: customer_email ? String(customer_email).trim() : null,
        customer_phone: customer_phone ? String(customer_phone).trim() : null,
        city: city ? String(city).trim() : null,
        state: state ? String(state).trim() : null,
        zip: zip ? String(zip).trim() : null,
        gate_code: gate_code ? String(gate_code).trim() : null,
        pool_type: ['residential', 'commercial', 'spa', 'other'].includes(pool_type) ? pool_type : null,
        pool_surface: ['plaster', 'pebble', 'tile', 'vinyl', 'fiberglass', 'other'].includes(pool_surface) ? pool_surface : null,
        equipment_notes: equipment_notes ? String(equipment_notes).trim() : null,
        notes: notes ? String(notes).trim() : null,
        is_active: is_active !== false,
        ...(shared.provided ? { is_shared: shared.value } : {}),
        ...pricing.provided,
      })
      .select(
        `id, customer_name, address, city, is_active, is_shared, created_at${
          pricingFields.length > 0 ? `, ${PRICE_SELECT}` : ''
        }`,
      )
      .single();

    if (error) {
      if (pricingFields.length > 0 && isSchemaPendingError(error)) return schemaPendingResponse();
      console.error('Supabase error creating property:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Setting an amount on a new property is a change from "not set": record it in the history.
    const created = data as unknown as Record<string, unknown>;
    const changes = diffPriceChanges({}, pricing.provided);
    if (changes.length > 0) {
      const { error: historyError } = await client
        .from('cadenza_property_price_history')
        .insert(
          buildManualHistoryRows(changes, {
            companyId: profile.company_id as string,
            propertyId: String(created.id),
            userId: user.id,
          }),
        );
      if (historyError) {
        console.error('Supabase error writing price history:', historyError);
        // Do not leave an amount without its history row: clear it again.
        await client
          .from('cadenza_properties')
          .update({ customer_price: null, technician_pay: null })
          .eq('id', String(created.id))
          .eq('company_id', profile.company_id as string);
        return isSchemaPendingError(historyError)
          ? schemaPendingResponse()
          : NextResponse.json({ error: 'Failed to record price history' }, { status: 500 });
      }
    }

    return NextResponse.json(created);
  } catch (e) {
    console.error('POST /api/properties error:', e);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
