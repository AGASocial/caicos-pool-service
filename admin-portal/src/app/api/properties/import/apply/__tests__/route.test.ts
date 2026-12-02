/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';

const mockCreateAuthenticatedRouteClient = jest.fn();
const mockGetCompanyAccessMode = jest.fn();

jest.mock('@/lib/supabase-server', () => ({
  createAuthenticatedRouteClient: () => mockCreateAuthenticatedRouteClient(),
}));

jest.mock('@/lib/company-access', () => ({
  getCompanyAccessMode: (...args: unknown[]) => mockGetCompanyAccessMode(...args),
}));

import { POST } from '../route';

const VALID_BODY = {
  preview_token: 'a'.repeat(64),
  rows: [
    {
      property_id: '11111111-1111-1111-1111-111111111111',
      patch: { customer_price: 50 },
    },
  ],
};

function makeJsonRequest(body: unknown) {
  return new NextRequest('http://localhost/api/properties/import/apply', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function makeClient(opts: {
  role?: string;
  companyId?: string;
  rpcResult?: { data: unknown; error: { code?: string; message?: string } | null };
}) {
  const rpc = jest.fn(async () => opts.rpcResult ?? { data: null, error: null });
  const chain: Record<string, jest.Mock> = {};
  chain.select = jest.fn(() => chain);
  chain.eq = jest.fn(() => chain);
  chain.maybeSingle = jest.fn(async () => ({
    data: opts.companyId ? { company_id: opts.companyId, role: opts.role } : null,
    error: null,
  }));

  return {
    supabase: {
      from: jest.fn(() => chain),
      rpc,
    },
    rpc,
  };
}

describe('POST /api/properties/import/apply', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetCompanyAccessMode.mockResolvedValue({ mode: 'full' });
  });

  it('returns 401 when unauthenticated', async () => {
    mockCreateAuthenticatedRouteClient.mockResolvedValue({ supabase: {}, user: null });
    const res = await POST(makeJsonRequest(VALID_BODY));
    expect(res.status).toBe(401);
  });

  it('returns 403 for technician role', async () => {
    const { supabase } = makeClient({ role: 'technician', companyId: 'co-1' });
    mockCreateAuthenticatedRouteClient.mockResolvedValue({ supabase, user: { id: 'u-1' } });
    const res = await POST(makeJsonRequest(VALID_BODY));
    expect(res.status).toBe(403);
  });

  it('returns 403 when company is read-only', async () => {
    const { supabase } = makeClient({ role: 'owner', companyId: 'co-1' });
    mockCreateAuthenticatedRouteClient.mockResolvedValue({ supabase, user: { id: 'u-1' } });
    mockGetCompanyAccessMode.mockResolvedValue({ mode: 'read_only' });
    const res = await POST(makeJsonRequest(VALID_BODY));
    expect(res.status).toBe(403);
  });

  it('returns 400 when rows is empty or preview_token is missing', async () => {
    const { supabase } = makeClient({ role: 'owner', companyId: 'co-1' });
    mockCreateAuthenticatedRouteClient.mockResolvedValue({ supabase, user: { id: 'u-1' } });
    const res = await POST(makeJsonRequest({ preview_token: 'abc', rows: [] }));
    expect(res.status).toBe(400);
  });

  it('AC-9: maps IMPORT_STALE to 409 STALE_PREVIEW', async () => {
    const { supabase } = makeClient({
      role: 'owner',
      companyId: 'co-1',
      rpcResult: { data: null, error: { code: 'P0001', message: 'IMPORT_STALE' } },
    });
    mockCreateAuthenticatedRouteClient.mockResolvedValue({ supabase, user: { id: 'u-1' } });
    const res = await POST(makeJsonRequest(VALID_BODY));
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('STALE_PREVIEW');
  });

  it('AC-11: maps missing RPC (42883 / PGRST202) to 503 SCHEMA_PENDING', async () => {
    const { supabase } = makeClient({
      role: 'owner',
      companyId: 'co-1',
      rpcResult: { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } },
    });
    mockCreateAuthenticatedRouteClient.mockResolvedValue({ supabase, user: { id: 'u-1' } });
    const res = await POST(makeJsonRequest(VALID_BODY));
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.code).toBe('SCHEMA_PENDING');
  });

  it('AC-7: calls apply_property_spreadsheet_import RPC and returns batch_id + updated_count', async () => {
    const batchId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    const { supabase, rpc } = makeClient({
      role: 'admin',
      companyId: 'co-1',
      rpcResult: { data: [{ out_batch_id: batchId, out_updated_count: 1 }], error: null },
    });
    mockCreateAuthenticatedRouteClient.mockResolvedValue({ supabase, user: { id: 'u-1' } });
    const res = await POST(makeJsonRequest(VALID_BODY));
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(rpc).toHaveBeenCalledWith('apply_property_spreadsheet_import', {
      p_rows: VALID_BODY.rows,
      p_expected_token: VALID_BODY.preview_token,
    });
    expect(await res.json()).toEqual({ batch_id: batchId, updated_count: 1 });
  });
});
