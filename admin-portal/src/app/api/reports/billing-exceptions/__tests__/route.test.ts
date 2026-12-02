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
  for (const m of ['select', 'eq', 'gte', 'lte', 'not', 'order', 'in']) {
    c[m] = jest.fn(() => c);
  }
  c.insert = jest.fn(() => {
    throw new Error('Unexpected write: insert');
  });
  c.update = jest.fn(() => {
    throw new Error('Unexpected write: update');
  });
  c.delete = jest.fn(() => {
    throw new Error('Unexpected write: delete');
  });
  c.upsert = jest.fn(() => {
    throw new Error('Unexpected write: upsert');
  });
  c.single = jest.fn().mockResolvedValue(result);
  c.range = jest.fn().mockResolvedValue(result);
  return c;
}

describe('GET /api/reports/billing-exceptions', () => {
  beforeEach(() => jest.clearAllMocks());

  it('401 when unauthenticated', async () => {
    mockCreate.mockResolvedValue({ supabase: {}, user: null });
    const res = await GET(
      new NextRequest('http://x/api/reports/billing-exceptions?date_from=2026-10-05&date_to=2026-10-11'),
    );
    expect(res.status).toBe(401);
  });

  it('404 when profile has no company_id', async () => {
    const profile = chain({ data: null, error: { message: 'not found' } });
    mockCreate.mockResolvedValue({
      supabase: { from: jest.fn(() => profile) },
      user: { id: 'u1' },
    });
    const res = await GET(
      new NextRequest('http://x/api/reports/billing-exceptions?date_from=2026-10-05&date_to=2026-10-11'),
    );
    expect(res.status).toBe(404);
  });

  it('403 for technician role', async () => {
    const profile = chain({ data: { company_id: 'c1', role: 'technician' }, error: null });
    mockCreate.mockResolvedValue({
      supabase: { from: jest.fn(() => profile) },
      user: { id: 'u-tech' },
    });
    const res = await GET(
      new NextRequest('http://x/api/reports/billing-exceptions?date_from=2026-10-05&date_to=2026-10-11'),
    );
    expect(res.status).toBe(403);
  });

  it.each([
    ['missing dates', 'http://x/api/reports/billing-exceptions'],
    ['malformed date', 'http://x/api/reports/billing-exceptions?date_from=2026-13-01&date_to=2026-10-11'],
    ['reversed range', 'http://x/api/reports/billing-exceptions?date_from=2026-10-12&date_to=2026-10-05'],
    ['span > 93 days', 'http://x/api/reports/billing-exceptions?date_from=2026-01-01&date_to=2026-05-01'],
    ['invalid type', 'http://x/api/reports/billing-exceptions?date_from=2026-10-05&date_to=2026-10-11&type=bogus'],
  ])('400 on %s', async (_label, url) => {
    const profile = chain({ data: { company_id: 'c1', role: 'admin' }, error: null });
    mockCreate.mockResolvedValue({
      supabase: { from: jest.fn(() => profile) },
      user: { id: 'u-admin' },
    });
    const res = await GET(new NextRequest(url));
    expect(res.status).toBe(400);
  });

  it('200 with all types, explicit company_id filters, zero writes, and Cache-Control: no-store', async () => {
    const profile = chain({ data: { company_id: 'co-1', role: 'owner' }, error: null });
    const propsChain = chain({
      data: [
        {
          id: 'p1',
          company_id: 'co-1',
          customer_name: 'QA Property A',
          address: '10 Oak St',
          city: 'QA City',
          state: 'TX',
          zip: '00000',
          is_active: true,
          customer_price: null,
          technician_pay: 40,
        },
        {
          id: 'p2',
          company_id: 'co-1',
          customer_name: 'QA Property D',
          address: '40 Cedar St',
          is_active: false,
          customer_price: 100,
          technician_pay: 40,
        },
      ],
      error: null,
    });
    const jobsChain = chain({
      data: [
        {
          id: 'j1',
          company_id: 'co-1',
          property_id: 'p1',
          route_id: null,
          status: 'completed',
          is_deleted: false,
          scheduled_date: '2026-10-06',
        },
        {
          id: 'j2',
          company_id: 'co-1',
          property_id: 'p2',
          route_id: null,
          status: 'completed',
          is_deleted: false,
          scheduled_date: '2026-10-07',
        },
      ],
      error: null,
    });
    const routesChain = chain({ data: [], error: null });
    const histChain = chain({ data: [], error: null });

    const from = jest.fn((table: string) => {
      if (table === 'cadenza_profiles') return profile;
      if (table === 'cadenza_properties') return propsChain;
      if (table === 'cadenza_service_jobs') return jobsChain;
      if (table === 'cadenza_routes') return routesChain;
      if (table === 'cadenza_property_price_history') return histChain;
      return chain({ data: [], error: null });
    });

    mockCreate.mockResolvedValue({ supabase: { from }, user: { id: 'u-owner' } });

    const res = await GET(
      new NextRequest('http://x/api/reports/billing-exceptions?date_from=2026-10-05&date_to=2026-10-11'),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');

    const body = await res.json();
    expect(body.dateFrom).toBe('2026-10-05');
    expect(body.dateTo).toBe('2026-10-11');
    expect(body.previousDateFrom).toBe('2026-09-28');
    expect(body.previousDateTo).toBe('2026-10-04');
    expect(body.type).toBeNull();
    expect(body.counts).toEqual({
      unpricedService: 1,
      pricedNoService: 0,
      inactiveServiced: 1,
      wowVariance: 2,
      total: 4,
    });
    expect(body.unpricedService).toHaveLength(1);
    expect(body.inactiveServiced).toHaveLength(1);

    // Explicit company_id filter on every company-scoped table
    expect(propsChain.eq).toHaveBeenCalledWith('company_id', 'co-1');
    expect(jobsChain.eq).toHaveBeenCalledWith('company_id', 'co-1');
    expect(routesChain.eq).toHaveBeenCalledWith('company_id', 'co-1');
    expect(histChain.eq).toHaveBeenCalledWith('company_id', 'co-1');
  });

  it('200 with single type filter populates only requested list while keeping all four counts', async () => {
    const profile = chain({ data: { company_id: 'co-1', role: 'operations' }, error: null });
    const propsChain = chain({
      data: [
        {
          id: 'p1',
          company_id: 'co-1',
          customer_name: 'QA Property A',
          address: '10 Oak St',
          is_active: true,
          customer_price: null,
          technician_pay: 40,
        },
        {
          id: 'p2',
          company_id: 'co-1',
          customer_name: 'QA Property D',
          address: '40 Cedar St',
          is_active: false,
          customer_price: 100,
          technician_pay: 40,
        },
      ],
      error: null,
    });
    const jobsChain = chain({
      data: [
        {
          id: 'j1',
          company_id: 'co-1',
          property_id: 'p1',
          route_id: null,
          status: 'completed',
          is_deleted: false,
          scheduled_date: '2026-10-06',
        },
        {
          id: 'j2',
          company_id: 'co-1',
          property_id: 'p2',
          route_id: null,
          status: 'completed',
          is_deleted: false,
          scheduled_date: '2026-10-07',
        },
      ],
      error: null,
    });

    const from = jest.fn((table: string) => {
      if (table === 'cadenza_profiles') return profile;
      if (table === 'cadenza_properties') return propsChain;
      if (table === 'cadenza_service_jobs') return jobsChain;
      return chain({ data: [], error: null });
    });

    mockCreate.mockResolvedValue({ supabase: { from }, user: { id: 'u-ops' } });

    const res = await GET(
      new NextRequest(
        'http://x/api/reports/billing-exceptions?date_from=2026-10-05&date_to=2026-10-11&type=inactive_serviced',
      ),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.type).toBe('inactive_serviced');
    expect(body.counts.unpricedService).toBe(1);
    expect(body.counts.inactiveServiced).toBe(1);
    expect(body.unpricedService).toEqual([]);
    expect(body.inactiveServiced).toHaveLength(1);
  });
});
