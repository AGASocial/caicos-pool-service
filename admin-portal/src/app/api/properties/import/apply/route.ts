import { NextRequest, NextResponse } from 'next/server';
import { createAuthenticatedRouteClient } from '@/lib/supabase-server';
import type { CadenzaSupabaseClient } from '@/lib/supabase-cadenza';
import { getCompanyAccessMode } from '@/lib/company-access';
import {
  isSchemaPendingError,
  loadCallerProfile,
  schemaPendingResponse,
} from '@/lib/property-pricing-server';
import { parseApplyPayload } from '@/lib/property-import';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };
const STALE_MESSAGE =
  'Some properties changed since the preview. Run Preview again before applying.';

/**
 * POST /api/properties/import/apply — JSON `{ preview_token, rows }`.
 * Office roles only; blocked (403) when read-only. Executes transactional RPC
 * `apply_property_spreadsheet_import`.
 */
export async function POST(request: NextRequest) {
  const { supabase, user } = await createAuthenticatedRouteClient();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE_HEADERS });
  }

  const client = supabase as unknown as CadenzaSupabaseClient;
  const caller = await loadCallerProfile(client, user.id);
  if (!caller || !caller.isOffice) {
    return NextResponse.json(
      { error: 'Only office roles can import properties' },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  const access = await getCompanyAccessMode(supabase, user.id);
  if (access.mode === 'read_only') {
    return NextResponse.json(
      { error: 'Importing is disabled while the company is in read-only mode', code: 'READ_ONLY' },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON body' },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const parsed = parseApplyPayload(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400, headers: NO_STORE_HEADERS });
  }

  const { data, error } = await client.rpc('apply_property_spreadsheet_import', {
    p_rows: parsed.rows,
    p_expected_token: parsed.preview_token,
  });

  if (error) {
    const message = error.message ?? '';
    if (message.includes('IMPORT_STALE')) {
      return NextResponse.json(
        { error: STALE_MESSAGE, code: 'STALE_PREVIEW' },
        { status: 409, headers: NO_STORE_HEADERS },
      );
    }
    if (message.includes('IMPORT_INVALID')) {
      return NextResponse.json(
        { error: 'Invalid import payload' },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }
    if (message.includes('IMPORT_UNAUTHENTICATED')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE_HEADERS });
    }
    if (message.includes('IMPORT_FORBIDDEN')) {
      return NextResponse.json(
        { error: 'Only office roles can import properties' },
        { status: 403, headers: NO_STORE_HEADERS },
      );
    }
    if (isSchemaPendingError(error) || error.code === '23514') {
      return schemaPendingResponse();
    }
    console.error('POST /api/properties/import/apply rpc failed:', error.message);
    return NextResponse.json(
      { error: 'Failed to apply property import' },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }

  const row = (Array.isArray(data) ? data[0] : data) as
    | { out_batch_id?: string; out_updated_count?: number }
    | null
    | undefined;

  if (!row?.out_batch_id) {
    console.error('POST /api/properties/import/apply: unexpected rpc result');
    return NextResponse.json(
      { error: 'Failed to apply property import' },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }

  return NextResponse.json(
    { batch_id: row.out_batch_id, updated_count: row.out_updated_count ?? 0 },
    { status: 200, headers: NO_STORE_HEADERS },
  );
}
