/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET, POST } from '../route';
import { createFakeSupabase, type FakeDb } from '@/test-utils/fake-supabase';
import { makePricingDb, PR } from '@/test-utils/pricing-fixtures';

jest.mock('@/lib/supabase-server', () => ({ createAuthenticatedRouteClient: jest.fn() }));

import { createAuthenticatedRouteClient } from '@/lib/supabase-server';

const mockAuth = createAuthenticatedRouteClient as jest.Mock;

function signIn(userId: string | null, opts: Parameters<typeof createFakeSupabase>[1] = {}): FakeDb {
  const db = makePricingDb();
  mockAuth.mockResolvedValue({
    supabase: userId ? createFakeSupabase(db, opts) : {},
    user: userId ? { id: userId } : null,
  });
  return db;
}

const list = () => GET(new NextRequest('http://localhost/api/properties?active_only=false'));
const post = (body: unknown) =>
  POST(new NextRequest('http://localhost/api/properties', { method: 'POST', body: JSON.stringify(body) }));
const base = { customer_name: 'QA Billing New', address: '1 Test Pool Lane' };

describe('/api/properties amounts (KAN-156)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('AC-1: office list rows carry both amounts, for their own company only', async () => {
    signIn(PR.opsA);
    const { data } = await (await list()).json();
    const row = data.find((p: { id: string }) => p.id === PR.p120a);
    expect(row).toMatchObject({ customer_price: 120, technician_pay: 80 });
    expect(data.map((p: { id: string }) => p.id)).not.toContain(PR.foreign120);
  });

  it('AC-1: technician list rows carry no amounts', async () => {
    const db = signIn(PR.techA);
    db.cadenza_routes = [{ id: 'route-1', company_id: PR.companyA, technician_id: PR.techA }];
    db.cadenza_route_stops = [{ id: 'stop-1', route_id: 'route-1', property_id: PR.p120a }];
    const res = await list();
    expect(res.status).toBe(200);
    const { data } = await res.json();
    expect(data.map((p: { id: string }) => p.id)).toEqual([PR.p120a]);
    expect(JSON.stringify(data)).not.toMatch(/customer_price|technician_pay/);
  });

  it('list falls back (no amounts) while the migration is pending', async () => {
    signIn(PR.adminA, { missingColumns: ['customer_price', 'technician_pay'] });
    const res = await list();
    expect(res.status).toBe(200);
    expect((await res.json()).data.length).toBeGreaterThan(0);
  });

  it('POST: 401 when unauthenticated', async () => {
    signIn(null);
    expect((await post({ ...base, customer_price: 10 })).status).toBe(401);
  });

  it('AC-1/AC-2: office creates a property with amounts and a history row per amount', async () => {
    const db = signIn(PR.adminA);
    const res = await post({ ...base, customer_price: 125, technician_pay: 70 });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ customer_price: 125, technician_pay: 70 });
    const created = db.cadenza_properties.find((p) => p.customer_name === 'QA Billing New')!;
    expect(created).toMatchObject({ company_id: PR.companyA, customer_price: 125, technician_pay: 70 });
    expect(db.cadenza_property_price_history).toHaveLength(2);
    expect(db.cadenza_property_price_history[0]).toMatchObject({
      property_id: created.id,
      company_id: PR.companyA,
      old_value: null,
      source: 'manual',
      changed_by: PR.adminA,
    });
  });

  it('creating without amounts (or with null) writes no history and works pre-migration', async () => {
    const db = signIn(PR.adminA, { missingColumns: ['customer_price', 'technician_pay'] });
    expect((await post(base)).status).toBe(200);
    expect(db.cadenza_property_price_history).toHaveLength(0);
  });

  it('AC-5: negative / 3-decimal amounts are 400 and nothing is created', async () => {
    const db = signIn(PR.adminA);
    const before = db.cadenza_properties.length;
    expect((await post({ ...base, customer_price: -1 })).status).toBe(400);
    expect((await post({ ...base, technician_pay: 1.234 })).status).toBe(400);
    expect(db.cadenza_properties).toHaveLength(before);
  });

  it('AC-1: a technician cannot create a property with amounts (403, nothing written)', async () => {
    const db = signIn(PR.techA);
    const before = db.cadenza_properties.length;
    expect((await post({ ...base, customer_price: 10 })).status).toBe(403);
    expect(db.cadenza_properties).toHaveLength(before);
    expect(db.cadenza_property_price_history).toHaveLength(0);
  });
});
