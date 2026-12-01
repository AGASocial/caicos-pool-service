/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET } from '../route';

jest.mock('@/lib/supabase-server', () => ({ createAuthenticatedRouteClient: jest.fn() }));
import { createAuthenticatedRouteClient } from '@/lib/supabase-server';
const mockCreate = createAuthenticatedRouteClient as jest.Mock;

const TECH_A = '11111111-1111-1111-1111-111111111111';
const ROUTE_A = '33333333-3333-3333-3333-333333333333';
const FOREIGN = '99999999-9999-9999-9999-999999999999';

function chain(result: unknown, opts?: { errorOnce?: unknown }) {
  const c: Record<string, jest.Mock> = {};
  let errorConsumed = false;
  for (const m of ['select', 'eq', 'gte', 'lte', 'not', 'order', 'in']) {
    c[m] = jest.fn(() => c);
  }
  c.single = jest.fn().mockImplementation(() => Promise.resolve(result));
  c.range = jest.fn().mockImplementation(() => {
    if (opts?.errorOnce && !errorConsumed) {
      errorConsumed = true;
      return Promise.resolve({ data: null, error: opts.errorOnce });
    }
    return Promise.resolve(result);
  });
  return c;
}

function jobRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'j1',
    scheduled_date: '2026-10-01',
    technician_id: TECH_A,
    property_id: 'p1',
    route_id: ROUTE_A,
    technician: { full_name: 'Tech' },
    route: { name: 'Route A' },
    property: {
      customer_name: 'Cust',
      address: '1 A St',
      customer_price: 40,
      technician_pay: 25,
    },
    reports: [{ departure_time: '2026-10-01T15:00:00Z', is_deleted: false }],
    ...overrides,
  };
}

describe('GET /api/reports/jobs/payroll', () => {
  beforeEach(() => jest.clearAllMocks());

  it('401 when unauthenticated', async () => {
    mockCreate.mockResolvedValue({ supabase: {}, user: null });
    const res = await GET(new NextRequest('http://x/api/reports/jobs/payroll'));
    expect(res.status).toBe(401);
  });

  it('403 for technician role', async () => {
    const profile = chain({ data: { company_id: 'c1', role: 'technician' }, error: null });
    mockCreate.mockResolvedValue({
      supabase: { from: jest.fn(() => profile), rpc: jest.fn() },
      user: { id: 'u' },
    });
    const res = await GET(
      new NextRequest('http://x/api/reports/jobs/payroll?date_from=2026-10-01&date_to=2026-10-07'),
    );
    expect(res.status).toBe(403);
  });

  it('400 on bad range', async () => {
    const profile = chain({ data: { company_id: 'c1', role: 'admin' }, error: null });
    mockCreate.mockResolvedValue({
      supabase: { from: jest.fn(() => profile), rpc: jest.fn() },
      user: { id: 'u' },
    });
    const res = await GET(
      new NextRequest('http://x/api/reports/jobs/payroll?date_from=2026-10-10&date_to=2026-10-01'),
    );
    expect(res.status).toBe(400);
  });

  it('400 on malformed technician_id', async () => {
    const profile = chain({ data: { company_id: 'c1', role: 'admin' }, error: null });
    mockCreate.mockResolvedValue({
      supabase: { from: jest.fn(() => profile), rpc: jest.fn() },
      user: { id: 'u' },
    });
    const res = await GET(
      new NextRequest(
        'http://x/api/reports/jobs/payroll?date_from=2026-10-01&date_to=2026-10-07&technician_id=not-a-uuid',
      ),
    );
    expect(res.status).toBe(400);
  });

  it('404 for foreign technician_id', async () => {
    const profile = chain({ data: { company_id: 'c1', role: 'admin' }, error: null });
    const techVerify = chain({ data: null, error: { code: 'PGRST116', message: 'not found' } });
    // First from() is profile for auth; subsequent profiles lookups are verify
    let profileCalls = 0;
    const fromSmart = jest.fn((t: string) => {
      if (t === 'cadenza_profiles') {
        profileCalls += 1;
        return profileCalls === 1 ? profile : techVerify;
      }
      return chain({ data: [], error: null });
    });
    mockCreate.mockResolvedValue({
      supabase: { from: fromSmart, rpc: jest.fn() },
      user: { id: 'u' },
    });
    const res = await GET(
      new NextRequest(
        `http://x/api/reports/jobs/payroll?date_from=2026-10-01&date_to=2026-10-07&technician_id=${FOREIGN}`,
      ),
    );
    expect(res.status).toBe(404);
  });

  it('returns BOM CSV scoped to company with new money columns', async () => {
    const profile = chain({ data: { company_id: 'c1', role: 'admin' }, error: null });
    const jobs = chain({ data: [jobRow()], error: null });
    const history = chain({ data: [], error: null });
    const from = jest.fn((t: string) => {
      if (t === 'cadenza_profiles') return profile;
      if (t === 'cadenza_service_jobs') return jobs;
      if (t === 'cadenza_property_price_history') return history;
      return chain({ data: [], error: null });
    });
    const rpc = jest.fn().mockResolvedValue({
      data: { byTechnician: [{ technicianId: TECH_A, fullName: 'Tech', total: 1, completed: 1 }] },
      error: null,
    });
    mockCreate.mockResolvedValue({ supabase: { from, rpc }, user: { id: 'u' } });
    const res = await GET(
      new NextRequest('http://x/api/reports/jobs/payroll?date_from=2026-10-01&date_to=2026-10-07'),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/csv');
    const buf = new Uint8Array(await res.arrayBuffer());
    expect([buf[0], buf[1], buf[2]]).toEqual([0xef, 0xbb, 0xbf]);
    const text = new TextDecoder().decode(buf);
    expect(text).toContain('Technician,Date,Customer,Address,Completed Time,Route,');
    expect(text).toContain('Tech,2026-10-01,Cust,1 A St,2026-10-01 10:00,Route A,40.00,25.00');
    expect(jobs.eq).toHaveBeenCalledWith('company_id', 'c1');
    expect(rpc).toHaveBeenCalledWith('get_job_report_stats', {
      p_company_id: 'c1',
      p_date_from: '2026-10-01',
      p_date_to: '2026-10-07',
    });
    expect(res.headers.get('x-payroll-rows')).toBe('1');
    expect(res.headers.get('x-payroll-completed')).toBe('1');
    expect(text.trim().split('\r\n')).toHaveLength(2);
  });

  it('filters by technician_id and route_id', async () => {
    const profile = chain({ data: { company_id: 'c1', role: 'admin' }, error: null });
    const techOk = chain({ data: { id: TECH_A }, error: null });
    const routeOk = chain({ data: { id: ROUTE_A }, error: null });
    const jobs = chain({ data: [jobRow()], error: null });
    const history = chain({ data: [], error: null });
    let profileCalls = 0;
    const from = jest.fn((t: string) => {
      if (t === 'cadenza_profiles') {
        profileCalls += 1;
        return profileCalls === 1 ? profile : techOk;
      }
      if (t === 'cadenza_routes') return routeOk;
      if (t === 'cadenza_service_jobs') return jobs;
      if (t === 'cadenza_property_price_history') return history;
      return chain({ data: [], error: null });
    });
    const rpc = jest.fn().mockResolvedValue({
      data: { byTechnician: [{ technicianId: TECH_A, fullName: 'Tech', total: 1, completed: 1 }] },
      error: null,
    });
    mockCreate.mockResolvedValue({ supabase: { from, rpc }, user: { id: 'u' } });
    const res = await GET(
      new NextRequest(
        `http://x/api/reports/jobs/payroll?date_from=2026-10-01&date_to=2026-10-07&technician_id=${TECH_A}&route_id=${ROUTE_A}&format=json`,
      ),
    );
    expect(res.status).toBe(200);
    expect(jobs.eq).toHaveBeenCalledWith('technician_id', TECH_A);
    expect(jobs.eq).toHaveBeenCalledWith('route_id', ROUTE_A);
    const body = await res.json();
    expect(body.filters).toEqual({ technicianId: TECH_A, routeId: ROUTE_A });
    expect(body.rowCount).toBe(1);
    expect(body.rows[0].jobId).toBe('j1');
    expect(body.technicianTotals[0].technicianTotal).toBe(25);
  });

  it('localizes CSV headers for es', async () => {
    const profile = chain({ data: { company_id: 'c1', role: 'admin' }, error: null });
    const jobs = chain({ data: [], error: null });
    const history = chain({ data: [], error: null });
    const from = jest.fn((t: string) => {
      if (t === 'cadenza_profiles') return profile;
      if (t === 'cadenza_service_jobs') return jobs;
      if (t === 'cadenza_property_price_history') return history;
      return chain({ data: [], error: null });
    });
    const rpc = jest.fn().mockResolvedValue({ data: { byTechnician: [] }, error: null });
    mockCreate.mockResolvedValue({ supabase: { from, rpc }, user: { id: 'u' } });
    const res = await GET(
      new NextRequest(
        'http://x/api/reports/jobs/payroll?date_from=2026-10-01&date_to=2026-10-07&locale=es',
      ),
    );
    const text = await res.text();
    expect(text).toContain('Técnico,Fecha,Cliente,Dirección,Hora de finalización,Ruta,');
  });

  it('retries without extras on Postgres 42703 and warns', async () => {
    const profile = chain({ data: { company_id: 'c1', role: 'admin' }, error: null });
    const jobs = chain(
      { data: [jobRow()], error: null },
      { errorOnce: { code: '42703', message: 'column extra_customer_price does not exist' } },
    );
    const history = chain({ data: [], error: null });
    const from = jest.fn((t: string) => {
      if (t === 'cadenza_profiles') return profile;
      if (t === 'cadenza_service_jobs') return jobs;
      if (t === 'cadenza_property_price_history') return history;
      return chain({ data: [], error: null });
    });
    const rpc = jest.fn().mockResolvedValue({
      data: { byTechnician: [{ technicianId: TECH_A, fullName: 'Tech', total: 1, completed: 1 }] },
      error: null,
    });
    mockCreate.mockResolvedValue({ supabase: { from, rpc }, user: { id: 'u' } });
    const res = await GET(
      new NextRequest(
        'http://x/api/reports/jobs/payroll?date_from=2026-10-01&date_to=2026-10-07&format=json',
      ),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.warnings).toContain('extras_unavailable');
    expect(body.rows[0].extra_customer_price).toBeNull();
    expect(jobs.range).toHaveBeenCalledTimes(2);
  });

  it('returns xlsx content type and filename', async () => {
    const profile = chain({ data: { company_id: 'c1', role: 'admin' }, error: null });
    const jobs = chain({ data: [jobRow()], error: null });
    const history = chain({ data: [], error: null });
    const from = jest.fn((t: string) => {
      if (t === 'cadenza_profiles') return profile;
      if (t === 'cadenza_service_jobs') return jobs;
      if (t === 'cadenza_property_price_history') return history;
      return chain({ data: [], error: null });
    });
    const rpc = jest.fn().mockResolvedValue({
      data: { byTechnician: [{ technicianId: TECH_A, fullName: 'Tech', total: 1, completed: 1 }] },
      error: null,
    });
    mockCreate.mockResolvedValue({ supabase: { from, rpc }, user: { id: 'u' } });
    const res = await GET(
      new NextRequest(
        'http://x/api/reports/jobs/payroll?date_from=2026-10-01&date_to=2026-10-07&format=xlsx',
      ),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(res.headers.get('content-disposition')).toContain('payroll_2026-10-01_2026-10-07.xlsx');
    const buf = Buffer.from(await res.arrayBuffer());
    expect(buf.byteLength).toBeGreaterThan(100);
  });

  it('returns 422 when more than MAX_ROWS would be returned', async () => {
    const profile = chain({ data: { company_id: 'c1', role: 'admin' }, error: null });
    const page = Array.from({ length: 1000 }, (_, i) =>
      jobRow({ id: `j${i}`, technician_id: TECH_A }),
    );
    let ranges = 0;
    const jobsChain: Record<string, jest.Mock> = {};
    for (const m of ['select', 'eq', 'gte', 'lte', 'not', 'order', 'in']) {
      jobsChain[m] = jest.fn(() => jobsChain);
    }
    jobsChain.range = jest.fn().mockImplementation(() => {
      ranges += 1;
      // 51 full pages → 51000 rows
      return Promise.resolve({ data: page, error: null });
    });
    const history = chain({ data: [], error: null });
    const from = jest.fn((t: string) => {
      if (t === 'cadenza_profiles') return profile;
      if (t === 'cadenza_service_jobs') return jobsChain;
      if (t === 'cadenza_property_price_history') return history;
      return chain({ data: [], error: null });
    });
    const rpc = jest.fn().mockResolvedValue({ data: { byTechnician: [] }, error: null });
    mockCreate.mockResolvedValue({ supabase: { from, rpc }, user: { id: 'u' } });
    const res = await GET(
      new NextRequest('http://x/api/reports/jobs/payroll?date_from=2026-10-01&date_to=2026-10-07'),
    );
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error).toBe('PAYROLL_TOO_LARGE');
    expect(ranges).toBeGreaterThan(50);
  });

  it('does not call write methods on the supabase client', async () => {
    const profile = chain({ data: { company_id: 'c1', role: 'admin' }, error: null });
    const jobs = chain({ data: [], error: null });
    const history = chain({ data: [], error: null });
    const insert = jest.fn();
    const update = jest.fn();
    const del = jest.fn();
    const from = jest.fn((t: string) => {
      const base =
        t === 'cadenza_profiles' ? profile : t === 'cadenza_service_jobs' ? jobs : history;
      return Object.assign(base, { insert, update, delete: del });
    });
    const rpc = jest.fn().mockResolvedValue({ data: { byTechnician: [] }, error: null });
    mockCreate.mockResolvedValue({ supabase: { from, rpc }, user: { id: 'u' } });
    await GET(
      new NextRequest('http://x/api/reports/jobs/payroll?date_from=2026-10-01&date_to=2026-10-07'),
    );
    expect(insert).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(del).not.toHaveBeenCalled();
  });
});
