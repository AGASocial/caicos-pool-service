/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET } from '../route';

jest.mock('@/lib/supabase-server', () => ({ createAuthenticatedRouteClient: jest.fn() }));
import { createAuthenticatedRouteClient } from '@/lib/supabase-server';
const mockCreate = createAuthenticatedRouteClient as jest.Mock;

function chain(result: unknown) {
  const c: Record<string, jest.Mock> = {};
  for (const m of ['select', 'eq', 'gte', 'lte', 'not', 'order', 'in']) c[m] = jest.fn(() => c);
  c.single = jest.fn().mockResolvedValue(result);
  c.range = jest.fn().mockResolvedValue(result);
  return c;
}

describe('GET /api/reports/jobs/payroll', () => {
  beforeEach(() => jest.clearAllMocks());

  it('401 when unauthenticated', async () => {
    mockCreate.mockResolvedValue({ supabase: {}, user: null });
    const res = await GET(new NextRequest('http://x/api/reports/jobs/payroll'));
    expect(res.status).toBe(401);
  });

  it('400 on bad range', async () => {
    const profile = chain({ data: { company_id: 'c1', role: 'admin' }, error: null });
    mockCreate.mockResolvedValue({ supabase: { from: jest.fn(() => profile), rpc: jest.fn() }, user: { id: 'u' } });
    const res = await GET(new NextRequest('http://x/api/reports/jobs/payroll?date_from=2026-10-10&date_to=2026-10-01'));
    expect(res.status).toBe(400);
  });

  it('returns BOM CSV scoped to company', async () => {
    const profile = chain({ data: { company_id: 'c1', role: 'admin' }, error: null });
    const jobs = chain({
      data: [{ id: 'j', scheduled_date: '2026-10-01', technician_id: 't', technician: { full_name: 'Tech' },
        property: { customer_name: 'Cust', address: '1 A St' }, reports: [{ departure_time: '2026-10-01T15:00:00Z' }] }],
      error: null,
    });
    const from = jest.fn((t: string) => (t === 'cadenza_profiles' ? profile : jobs));
    const rpc = jest.fn().mockResolvedValue({ data: { byTechnician: [{ technicianId: 't', fullName: 'Tech', total: 1, completed: 1 }] }, error: null });
    mockCreate.mockResolvedValue({ supabase: { from, rpc }, user: { id: 'u' } });
    const res = await GET(new NextRequest('http://x/api/reports/jobs/payroll?date_from=2026-10-01&date_to=2026-10-07'));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/csv');
    const buf = new Uint8Array(await res.arrayBuffer());
    expect([buf[0], buf[1], buf[2]]).toEqual([0xef, 0xbb, 0xbf]);
    const text = new TextDecoder().decode(buf);
    expect(text).toContain('Tech,2026-10-01,Cust,1 A St,2026-10-01 10:00');
    expect(jobs.eq).toHaveBeenCalledWith('company_id', 'c1');
    expect(rpc).toHaveBeenCalledWith('get_job_report_stats', { p_company_id: 'c1', p_date_from: '2026-10-01', p_date_to: '2026-10-07' });
    // Row count matches the Reports "completed" figure; no trailing totals block.
    expect(res.headers.get('x-payroll-rows')).toBe('1');
    expect(res.headers.get('x-payroll-completed')).toBe('1');
    expect(text.trim().split('\r\n')).toHaveLength(2);
  });

  it('localizes CSV headers for es', async () => {
    const profile = chain({ data: { company_id: 'c1', role: 'admin' }, error: null });
    const jobs = chain({ data: [], error: null });
    const from = jest.fn((t: string) => (t === 'cadenza_profiles' ? profile : jobs));
    const rpc = jest.fn().mockResolvedValue({ data: { byTechnician: [] }, error: null });
    mockCreate.mockResolvedValue({ supabase: { from, rpc }, user: { id: 'u' } });
    const res = await GET(new NextRequest('http://x/api/reports/jobs/payroll?date_from=2026-10-01&date_to=2026-10-07&locale=es'));
    const text = await res.text();
    expect(text).toContain('Técnico,Fecha,Cliente,Dirección,Hora de finalización');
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
      expect(selected).toContain('extra_customer_price');
      expect(selected).toContain('extra_technician_pay');
      // ADR-003: property rates are never part of payroll.
      const propertyEmbed = /cadenza_properties\s*\(([^)]*)\)/.exec(selected)?.[1] ?? '';
      expect(propertyEmbed).not.toMatch(/customer_price|technician_pay/);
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

    it('CSV appends two columns after the existing ones; unset is an empty cell', async () => {
      setup();
      const res = await GET(new NextRequest(url()));
      expect(res.status).toBe(200);
      const lines = (await res.text()).replace(/^\uFEFF/, '').split('\r\n').filter(Boolean);
      expect(lines[0]).toBe(
        'Technician,Date,Customer,Address,Completed Time,Extra Customer Price,Extra Technician Pay',
      );
      expect(lines[1]).toBe('Tech,2026-10-02,Cust,1 A St,2026-10-02 10:00,20.00,12.50');
      expect(lines[2]).toBe('Tech,2026-10-03,Other,2 B St,2026-10-03 10:00,,');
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
