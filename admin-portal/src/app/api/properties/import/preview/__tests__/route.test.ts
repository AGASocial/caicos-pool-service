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

function makeRequestWithFile(name: string, content: string | Buffer, type = 'text/csv') {
  const form = new FormData();
  const blob = new Blob([content], { type });
  form.append('file', blob, name);
  return new NextRequest('http://localhost/api/properties/import/preview', {
    method: 'POST',
    body: form,
  });
}

function makeClient(opts: {
  role?: string;
  companyId?: string;
  rows?: Array<Record<string, unknown>>;
}) {
  const writeSpy = jest.fn();
  const rpcSpy = jest.fn();
  const eqCalls: Array<[string, unknown]> = [];

  const chain: Record<string, jest.Mock> = {};
  chain.select = jest.fn(() => chain);
  chain.eq = jest.fn((col: string, val: unknown) => {
    eqCalls.push([col, val]);
    return chain;
  });
  chain.in = jest.fn(async () => ({ data: opts.rows ?? [], error: null }));
  chain.maybeSingle = jest.fn(async () => ({
    data: opts.companyId ? { company_id: opts.companyId, role: opts.role } : null,
    error: null,
  }));
  chain.insert = writeSpy;
  chain.update = writeSpy;
  chain.delete = writeSpy;

  const supabase = {
    from: jest.fn(() => chain),
    rpc: rpcSpy,
  };

  return { supabase, writeSpy, rpcSpy, eqCalls };
}

describe('POST /api/properties/import/preview', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetCompanyAccessMode.mockResolvedValue({ mode: 'full' });
  });

  it('returns 401 when unauthenticated', async () => {
    mockCreateAuthenticatedRouteClient.mockResolvedValue({ supabase: {}, user: null });
    const res = await POST(makeRequestWithFile('test.csv', 'property_id\n'));
    expect(res.status).toBe(401);
  });

  it('returns 403 for technician role', async () => {
    const { supabase } = makeClient({ role: 'technician', companyId: 'co-1' });
    mockCreateAuthenticatedRouteClient.mockResolvedValue({ supabase, user: { id: 'u-1' } });
    const res = await POST(makeRequestWithFile('test.csv', 'property_id\n'));
    expect(res.status).toBe(403);
  });

  it('returns 403 when company is read-only', async () => {
    const { supabase } = makeClient({ role: 'owner', companyId: 'co-1' });
    mockCreateAuthenticatedRouteClient.mockResolvedValue({ supabase, user: { id: 'u-1' } });
    mockGetCompanyAccessMode.mockResolvedValue({ mode: 'read_only' });
    const res = await POST(makeRequestWithFile('test.csv', 'property_id\n'));
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.code).toBe('READ_ONLY');
  });

  it('returns 400 for unsupported file extension or missing property_id header', async () => {
    const { supabase } = makeClient({ role: 'owner', companyId: 'co-1' });
    mockCreateAuthenticatedRouteClient.mockResolvedValue({ supabase, user: { id: 'u-1' } });

    const badExt = await POST(makeRequestWithFile('test.txt', 'hello', 'text/plain'));
    expect(badExt.status).toBe(400);

    const missingHeader = await POST(makeRequestWithFile('test.csv', 'customer_name\nQA A\n'));
    expect(missingHeader.status).toBe(400);
  });

  it('AC-6: performs zero writes/RPCs and returns preview_token, changes, and errors', async () => {
    const propId = '11111111-1111-1111-1111-111111111111';
    const foreignId = '99999999-9999-9999-9999-999999999999';
    const { supabase, writeSpy, rpcSpy, eqCalls } = makeClient({
      role: 'owner',
      companyId: 'co-1',
      rows: [
        {
          id: propId,
          customer_name: 'QA Property A',
          address: '100 QA Way',
          is_active: true,
          customer_price: 45,
          technician_pay: 20,
        },
      ],
    });
    mockCreateAuthenticatedRouteClient.mockResolvedValue({ supabase, user: { id: 'u-1' } });

    const csv = [
      'property_id,customer_price,extra_col',
      `${propId},50.00,abc`,
      `${foreignId},60.00,def`,
    ].join('\n');

    const res = await POST(makeRequestWithFile('import.csv', csv));
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(writeSpy).not.toHaveBeenCalled();
    expect(rpcSpy).not.toHaveBeenCalled();
    expect(eqCalls).toContainEqual(['company_id', 'co-1']);

    const body = await res.json();
    expect(body.preview_token).toMatch(/^[0-9a-f]{64}$/);
    expect(body.summary).toEqual({
      totalRows: 2,
      validChangesCount: 1,
      errorRowsCount: 1,
      unchangedCount: 0,
    });
    expect(body.warnings.unknownColumns).toEqual(['extra_col']);
    expect(body.errors[0]).toMatchObject({
      row: 3,
      property_id: foreignId,
      code: 'UNKNOWN_PROPERTY',
      message: 'Unknown property',
    });
    expect(body.plannedRows).toEqual([{ property_id: propId, patch: { customer_price: 50 } }]);
  });
});
