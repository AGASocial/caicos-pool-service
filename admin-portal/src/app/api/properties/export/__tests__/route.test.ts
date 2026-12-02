/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';

const mockCreateAuthenticatedRouteClient = jest.fn();

jest.mock('@/lib/supabase-server', () => ({
  createAuthenticatedRouteClient: () => mockCreateAuthenticatedRouteClient(),
}));

import { GET } from '../route';

function makeClient(opts: {
  role?: string | null;
  companyId?: string;
  rows?: Array<Record<string, unknown>>;
}) {
  const eqCalls: Array<[string, unknown]> = [];
  const queryResult = { data: opts.rows ?? [], error: null };

  const chain: Record<string, jest.Mock> = {};
  chain.select = jest.fn(() => chain);
  chain.eq = jest.fn((col: string, val: unknown) => {
    eqCalls.push([col, val]);
    return chain;
  });
  chain.order = jest.fn(() => chain);
  chain.range = jest.fn(async () => queryResult);
  chain.maybeSingle = jest.fn(async () => ({
    data: opts.companyId ? { company_id: opts.companyId, role: opts.role } : null,
    error: null,
  }));

  const supabase = {
    from: jest.fn(() => chain),
  };

  return { supabase, eqCalls };
}

describe('GET /api/properties/export', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns 401 when unauthenticated', async () => {
    mockCreateAuthenticatedRouteClient.mockResolvedValue({ supabase: {}, user: null });
    const res = await GET(new NextRequest('http://localhost/api/properties/export'));
    expect(res.status).toBe(401);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('returns 403 for technician role', async () => {
    const { supabase } = makeClient({ role: 'technician', companyId: 'co-1' });
    mockCreateAuthenticatedRouteClient.mockResolvedValue({ supabase, user: { id: 'u-1' } });
    const res = await GET(new NextRequest('http://localhost/api/properties/export'));
    expect(res.status).toBe(403);
  });

  it('returns 400 for invalid format or active_only query params', async () => {
    const { supabase } = makeClient({ role: 'owner', companyId: 'co-1' });
    mockCreateAuthenticatedRouteClient.mockResolvedValue({ supabase, user: { id: 'u-1' } });
    const res = await GET(new NextRequest('http://localhost/api/properties/export?format=pdf'));
    expect(res.status).toBe(400);
  });

  it('defaults to xlsx, includes inactive, and scopes by company_id (allowed when read-only)', async () => {
    const { supabase, eqCalls } = makeClient({
      role: 'admin',
      companyId: 'co-1',
      rows: [
        {
          id: '11111111-1111-1111-1111-111111111111',
          customer_name: 'QA Property A',
          address: '100 QA Way',
          is_active: false,
          customer_price: 55,
          technician_pay: 25,
        },
      ],
    });
    mockCreateAuthenticatedRouteClient.mockResolvedValue({ supabase, user: { id: 'u-1' } });
    const res = await GET(new NextRequest('http://localhost/api/properties/export'));
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('Content-Type')).toContain('spreadsheetml.sheet');
    expect(res.headers.get('Content-Disposition')).toMatch(/attachment; filename="properties_\d{4}-\d{2}-\d{2}\.xlsx"/);
    expect(eqCalls).toContainEqual(['company_id', 'co-1']);
    expect(eqCalls).not.toContainEqual(['is_active', true]);
  });

  it('supports format=csv and active_only=true', async () => {
    const { supabase, eqCalls } = makeClient({
      role: 'operations',
      companyId: 'co-1',
      rows: [
        {
          id: '11111111-1111-1111-1111-111111111111',
          customer_name: 'QA Property A',
          address: '100 QA Way',
          is_active: true,
          customer_price: 55,
          technician_pay: null,
        },
      ],
    });
    mockCreateAuthenticatedRouteClient.mockResolvedValue({ supabase, user: { id: 'u-1' } });
    const res = await GET(
      new NextRequest('http://localhost/api/properties/export?format=csv&active_only=true'),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/csv');
    expect(eqCalls).toContainEqual(['is_active', true]);
    const bytes = Buffer.from(await res.arrayBuffer());
    expect(bytes.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
    expect(bytes.toString('utf8')).toContain('QA Property A');
  });
});
