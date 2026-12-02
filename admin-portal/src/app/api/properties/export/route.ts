import { NextRequest, NextResponse } from 'next/server';
import { createAuthenticatedRouteClient } from '@/lib/supabase-server';
import type { CadenzaSupabaseClient } from '@/lib/supabase-cadenza';
import {
  isSchemaPendingError,
  loadCallerProfile,
  schemaPendingResponse,
} from '@/lib/property-pricing-server';
import {
  normalizeStoredProperty,
  PROPERTIES_SELECT_COLUMNS,
  type StoredPropertyRow,
} from '@/lib/property-import';
import { buildPropertiesCsv, buildPropertiesXlsx } from '@/lib/property-export';

const PAGE_SIZE = 1000;
const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

/**
 * GET /api/properties/export?format=xlsx|csv&active_only=true|false
 * Office roles only (allowed when company is read-only). Company-scoped via user JWT + explicit company_id.
 */
export async function GET(request: NextRequest) {
  const { supabase, user } = await createAuthenticatedRouteClient();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE_HEADERS });
  }

  const client = supabase as unknown as CadenzaSupabaseClient;
  const caller = await loadCallerProfile(client, user.id);
  if (!caller || !caller.isOffice) {
    return NextResponse.json(
      { error: 'Only office roles can export properties' },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  const { searchParams } = new URL(request.url);
  const formatParam = (searchParams.get('format') ?? 'xlsx').toLowerCase();
  if (formatParam !== 'xlsx' && formatParam !== 'csv') {
    return NextResponse.json(
      { error: 'format must be xlsx or csv' },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const activeOnlyParam = (searchParams.get('active_only') ?? 'false').toLowerCase();
  if (activeOnlyParam !== 'true' && activeOnlyParam !== 'false') {
    return NextResponse.json(
      { error: 'active_only must be true or false' },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }
  const activeOnly = activeOnlyParam === 'true';

  const properties: StoredPropertyRow[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    let query = client
      .from('cadenza_properties')
      .select(PROPERTIES_SELECT_COLUMNS)
      .eq('company_id', caller.companyId);

    if (activeOnly) {
      query = query.eq('is_active', true);
    }

    const { data, error } = await query
      .order('customer_name', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) {
      if (isSchemaPendingError(error)) return schemaPendingResponse();
      console.error('GET /api/properties/export failed:', error.message);
      return NextResponse.json(
        { error: 'Failed to export properties' },
        { status: 500, headers: NO_STORE_HEADERS },
      );
    }

    const rows = (data ?? []) as unknown as Array<Record<string, unknown>>;
    for (const row of rows) {
      properties.push(normalizeStoredProperty(row));
    }
    if (rows.length < PAGE_SIZE) break;
  }

  const dateStamp = new Date().toISOString().slice(0, 10);

  if (formatParam === 'csv') {
    const csv = buildPropertiesCsv(properties);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="properties_${dateStamp}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  const buffer = await buildPropertiesXlsx(properties);
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="properties_${dateStamp}.xlsx"`,
      'Cache-Control': 'no-store',
    },
  });
}
