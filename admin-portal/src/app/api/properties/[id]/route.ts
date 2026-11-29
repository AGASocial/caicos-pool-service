import { NextRequest, NextResponse } from 'next/server';
import { createAuthenticatedRouteClient } from '@/lib/supabase-server';
import type { CadenzaSupabaseClient } from '@/lib/supabase-cadenza';
import { parseIsSharedInput } from '@/lib/shared-property';
import {
  diffPriceChanges,
  parsePricingInput,
  PRICE_FIELDS,
  sanitizeForRole,
  type PriceField,
} from '@/lib/property-pricing';
import {
  buildManualHistoryRows,
  isSchemaPendingError,
  loadCallerProfile,
  PRICE_SELECT,
  schemaPendingResponse,
  UUID_RE,
} from '@/lib/property-pricing-server';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const { supabase, user } = await createAuthenticatedRouteClient();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const client = supabase as unknown as CadenzaSupabaseClient;
  const caller = await loadCallerProfile(client, user.id);

  let query = client.from('cadenza_properties').select('*').eq('id', id);
  if (caller) query = query.eq('company_id', caller.companyId);
  const { data, error } = await query.single();

  if (error || !data) {
    if (error?.code === 'PGRST116') {
      return NextResponse.json({ error: 'Property not found' }, { status: 404 });
    }
    return NextResponse.json({ error: error?.message || 'Not found' }, { status: 500 });
  }

  // `select('*')` carries the KAN-156 amounts: only office roles may receive them.
  return NextResponse.json(sanitizeForRole(data as Record<string, unknown>, caller?.role ?? null));
}

/**
 * Update a property. Caller must belong to the same company (enforced by RLS).
 */
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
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
      { error: 'User profile or company not found.' },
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
    const providedFields = PRICE_FIELDS.filter((f) => pricing.provided[f] !== undefined);

    const client = supabase as unknown as CadenzaSupabaseClient;

    // Amounts in the request: compare with the stored row first (same company only), so an
    // unchanged amount is a no-op and a real change gets exactly one history row.
    let priceChanges: ReturnType<typeof diffPriceChanges> = [];
    let previousAmounts: Partial<Record<PriceField, unknown>> = {};
    if (providedFields.length > 0) {
      if (!UUID_RE.test(id)) {
        return NextResponse.json({ error: 'Property not found' }, { status: 404 });
      }
      const { data: current, error: currentError } = await client
        .from('cadenza_properties')
        .select(`id, ${PRICE_SELECT}`)
        .eq('id', id)
        .eq('company_id', profile.company_id)
        .maybeSingle();
      if (currentError) {
        if (isSchemaPendingError(currentError)) return schemaPendingResponse();
        console.error('Supabase error loading property amounts:', currentError);
        return NextResponse.json({ error: currentError.message }, { status: 500 });
      }
      if (!current) {
        return NextResponse.json({ error: 'Property not found' }, { status: 404 });
      }
      previousAmounts = current as unknown as Record<PriceField, unknown>;
      priceChanges = diffPriceChanges(current as unknown as Record<string, unknown>, pricing.provided);
    }
    const changedAmounts = Object.fromEntries(priceChanges.map((c) => [c.field, c.new_value]));

    const { data, error } = await client
      .from('cadenza_properties')
      .update({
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
        ...changedAmounts,
      })
      .eq('id', id)
      .eq('company_id', profile.company_id)
      .select(
        `id, customer_name, address, city, is_active, is_shared, updated_at${
          providedFields.length > 0 ? `, ${PRICE_SELECT}` : ''
        }`,
      )
      .single();

    if (error?.code === 'PGRST116') {
      // No row matched this id within the caller's company (missing or another company's).
      return NextResponse.json({ error: 'Property not found' }, { status: 404 });
    }

    if (error) {
      if (providedFields.length > 0 && isSchemaPendingError(error)) return schemaPendingResponse();
      console.error('Supabase error updating property:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    if (!data) {
      return NextResponse.json({ error: 'Property not found' }, { status: 404 });
    }

    if (priceChanges.length > 0) {
      const { error: historyError } = await client
        .from('cadenza_property_price_history')
        .insert(
          buildManualHistoryRows(priceChanges, {
            companyId: profile.company_id as string,
            propertyId: id,
            userId: user.id,
          }),
        );
      if (historyError) {
        console.error('Supabase error writing price history:', historyError);
        // Never keep a changed amount without its history row: put the previous values back.
        await client
          .from('cadenza_properties')
          .update(Object.fromEntries(priceChanges.map((c) => [c.field, previousAmounts[c.field] ?? null])))
          .eq('id', id)
          .eq('company_id', profile.company_id);
        return isSchemaPendingError(historyError)
          ? schemaPendingResponse()
          : NextResponse.json({ error: 'Failed to record price history' }, { status: 500 });
      }
    }

    return NextResponse.json(data);
  } catch (e) {
    console.error('PUT /api/properties/[id] error:', e);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
