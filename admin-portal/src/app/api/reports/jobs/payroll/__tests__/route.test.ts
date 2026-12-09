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
  describe('KAN-157 priced extras', () => {
    const jobRows = [
      {
        id: 'j1', scheduled_date: '2026-10-02', technician_id: 't',
        extra_customer_price: 20, extra_technician_pay: '12.50',
        technician: { full_name: 'Tech' }, property: { customer_name: 'Cust', address: '1 A St' },
        reports: [{ departure_time: '2026-10-02T15:00:00Z' }],
      },
      {
        id: 'j2', scheduled_date: '2026-10-03', technician_id: 't',
        extra_customer_price: null, extra_technician_pay: null,
        technician: { full_name: 'Tech' }, property: { customer_name: 'Other', address: '2 B St' },
        reports: [{ departure_time: '2026-10-03T15:00:00Z' }],
      },
    ];

    function setup(role = 'admin', rows: unknown[] = jobRows) {
      const profile = chain({ data: { company_id: 'c1', role }, error: null });
      const jobs = chain({ data: rows, error: null });
      const from = jest.fn((t: string) => (t === 'cadenza_profiles' ? profile : jobs));
      const rpc = jest.fn().mockResolvedValue({
        data: { byTechnician: [{ technicianId: 't', fullName: 'Tech', total: rows.length, completed: rows.length }] },
        error: null,
      });
      mockCreate.mockResolvedValue({ supabase: { from, rpc }, user: { id: 'u' } });
      return { jobs };
    }
    const url = (extra = '') =>
      `http://x/api/reports/jobs/payroll?date_from=2026-10-01&date_to=2026-10-07${extra}`;

    it('selects the two job columns and filters by scheduled_date, company, completed, assigned', async () => {
      const { jobs } = setup();
      await GET(new NextRequest(url('&format=json')));
      const selected = String(jobs.select.mock.calls[0][0]);
      // ADR-003: extras come from the job columns (KAN-158 may also select property rates).
      expect(selected).toContain('extra_customer_price');
      expect(selected).toContain('extra_technician_pay');
      expect(jobs.eq).toHaveBeenCalledWith('company_id', 'c1');
      expect(jobs.eq).toHaveBeenCalledWith('status', 'completed');
      expect(jobs.eq).toHaveBeenCalledWith('is_deleted', false);
      expect(jobs.gte).toHaveBeenCalledWith('scheduled_date', '2026-10-01');
      expect(jobs.lte).toHaveBeenCalledWith('scheduled_date', '2026-10-07');
      expect(jobs.not).toHaveBeenCalledWith('technician_id', 'is', null);
    });

    it('JSON rows include both amounts for the job date; unset is null', async () => {
      setup();
      const res = await GET(new NextRequest(url('&format=json')));
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.rows).toHaveLength(2);
      expect(body.rows[0]).toMatchObject({
        date: '2026-10-02', customer: 'Cust', extra_customer_price: 20, extra_technician_pay: 12.5,
      });
      expect(body.rows[1]).toMatchObject({
        date: '2026-10-03', extra_customer_price: null, extra_technician_pay: null,
      });
    });

    it('CSV includes the two extra columns; unset is an empty cell', async () => {
      setup();
      const res = await GET(new NextRequest(url()));
      expect(res.status).toBe(200);
      const lines = (await res.text()).replace(/^\uFEFF/, '').split('\r\n').filter(Boolean);
      expect(lines[0]).toContain('Extra Customer Price');
      expect(lines[0]).toContain('Extra Technician Pay');
      // Extra columns sit after property rates (KAN-158); totals follow.
      expect(lines[0]).toMatch(
        /Extra Customer Price,Extra Technician Pay,Customer Total,Technician Total$/,
      );
      expect(lines[1]).toContain('Tech,2026-10-02,Cust,1 A St,2026-10-02 10:00');
      expect(lines[1]).toContain(',20.00,12.50,');
      expect(lines[2]).toContain('Tech,2026-10-03,Other,2 B St,2026-10-03 10:00');
      // Unset extras → empty cells between property rates and totals.
      expect(lines[2]).toMatch(/,,,0\.00,0\.00$/);
    });

    it('403 for a technician (report:view), no job query', async () => {
      const { jobs } = setup('technician');
      const res = await GET(new NextRequest(url('&format=json')));
      expect(res.status).toBe(403);
      expect(jobs.select).not.toHaveBeenCalled();
    });

    it('401 when unauthenticated (json and csv)', async () => {
      mockCreate.mockResolvedValue({ supabase: {}, user: null });
      expect((await GET(new NextRequest(url('&format=json')))).status).toBe(401);
      expect((await GET(new NextRequest(url()))).status).toBe(401);
    });
  });
});
