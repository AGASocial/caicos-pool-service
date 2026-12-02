import { NextRequest, NextResponse } from 'next/server';
import { createAuthenticatedRouteClient } from '@/lib/supabase-server';
import type { CadenzaSupabaseClient } from '@/lib/supabase-cadenza';
import { getCompanyAccessMode } from '@/lib/company-access';
import {
  isSchemaPendingError,
  loadCallerProfile,
  schemaPendingResponse,
} from '@/lib/property-pricing-server';
import {
  detectSpreadsheetFormat,
  extractCandidatePropertyIds,
  MAX_IMPORT_FILE_BYTES,
  normalizeStoredProperty,
  parseSpreadsheetBuffer,
  PROPERTIES_SELECT_COLUMNS,
  SpreadsheetParseError,
  validateAndPlanImport,
  type StoredPropertyRow,
} from '@/lib/property-import';

const CHUNK_SIZE = 200;
const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

/**
 * POST /api/properties/import/preview — multipart `file` (.xlsx or .csv).
 * Read-only: zero writes or RPC calls. Office roles only; blocked (403) when read-only.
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

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: 'Expected multipart/form-data with a file field' },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const file = formData.get('file');
  if (!file || typeof file === 'string') {
    return NextResponse.json(
      { error: 'Missing file in form data' },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  if (file.size > MAX_IMPORT_FILE_BYTES) {
    return NextResponse.json(
      { error: 'File exceeds the 2 MB size limit' },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const format = detectSpreadsheetFormat(file.name ?? '', file.type ?? '');
  if (!format) {
    return NextResponse.json(
      { error: 'Unsupported file type. Upload an .xlsx or .csv file.' },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  let parsed;
  try {
    parsed = await parseSpreadsheetBuffer(buffer, format);
  } catch (err) {
    if (err instanceof SpreadsheetParseError) {
      return NextResponse.json({ error: err.message }, { status: 400, headers: NO_STORE_HEADERS });
    }
    return NextResponse.json(
      { error: 'Failed to parse spreadsheet file' },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const candidateIds = extractCandidatePropertyIds(parsed.rows);
  const existingById = new Map<string, StoredPropertyRow>();

  for (let i = 0; i < candidateIds.length; i += CHUNK_SIZE) {
    const chunk = candidateIds.slice(i, i + CHUNK_SIZE);
    const { data, error } = await client
      .from('cadenza_properties')
      .select(PROPERTIES_SELECT_COLUMNS)
      .eq('company_id', caller.companyId)
      .in('id', chunk);

    if (error) {
      if (isSchemaPendingError(error)) return schemaPendingResponse();
      console.error('POST /api/properties/import/preview query failed:', error.message);
      return NextResponse.json(
        { error: 'Failed to load properties for preview' },
        { status: 500, headers: NO_STORE_HEADERS },
      );
    }

    const rows = (data ?? []) as unknown as Array<Record<string, unknown>>;
    for (const row of rows) {
      const normalized = normalizeStoredProperty(row);
      existingById.set(normalized.id.toLowerCase(), normalized);
    }
  }

  const preview = validateAndPlanImport(parsed, existingById);
  return NextResponse.json(preview, { status: 200, headers: NO_STORE_HEADERS });
}
