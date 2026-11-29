/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET, PUT } from '../route';
import { createFakeSupabase, type FakeDb } from '@/test-utils/fake-supabase';
import { amountOf, makePricingDb, PR } from '@/test-utils/pricing-fixtures';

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

const call = (id: string) => ({ params: Promise.resolve({ id }) });
const get = (id: string) => GET(new NextRequest(`http://localhost/api/properties/${id}`), call(id));
const put = (id: string, body: unknown) =>
  PUT(new NextRequest(`http://localhost/api/properties/${id}`, { method: 'PUT', body: JSON.stringify(body) }), call(id));

const base = { customer_name: 'QA Billing A', address: '1 Test Pool Lane' };
const history = (db: FakeDb) => db.cadenza_property_price_history;

describe('GET /api/properties/[id] amounts (KAN-156, AC-1)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it.each([PR.ownerA, PR.adminA, PR.opsA])('office user %s sees both amounts', async (userId) => {
    signIn(userId);
    const body = await (await get(PR.p120a)).json();
    expect(body).toMatchObject({ customer_price: 120, technician_pay: 80 });
  });

  it('a technician never receives either amount', async () => {
    signIn(PR.techA);
    const res = await get(PR.p120a);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.customer_name).toBe('QA Billing A');
    expect(body).not.toHaveProperty('customer_price');
    expect(body).not.toHaveProperty('technician_pay');
  });

  it('is 404 for another company\'s property, with no amounts leaked', async () => {
    signIn(PR.ownerA);
    const res = await get(PR.foreign120);
    expect(res.status).toBe(404);
    expect(JSON.stringify(await res.json())).not.toMatch(/120|Foreign/);
  });
});

describe('PUT /api/properties/[id] amounts (KAN-156)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('AC-5: 401 when unauthenticated', async () => {
    signIn(null);
    expect((await put(PR.p120a, { ...base, customer_price: 130 })).status).toBe(401);
  });

  it('AC-1: office can set, change and clear both amounts', async () => {
    const db = signIn(PR.adminA);

    const set = await put(PR.pUnset, { ...base, customer_price: 150, technician_pay: 90.5 });
    expect(set.status).toBe(200);
    expect(await set.json()).toMatchObject({ customer_price: 150, technician_pay: 90.5 });
    expect(amountOf(db, PR.pUnset, 'customer_price')).toBe(150);

    expect((await put(PR.pUnset, { ...base, customer_price: 155 })).status).toBe(200);
    expect(amountOf(db, PR.pUnset, 'customer_price')).toBe(155);
    expect(amountOf(db, PR.pUnset, 'technician_pay')).toBe(90.5); // omitted => untouched

    expect((await put(PR.pUnset, { ...base, customer_price: null, technician_pay: null })).status).toBe(200);
    expect(amountOf(db, PR.pUnset, 'customer_price')).toBeNull();
    expect(amountOf(db, PR.pUnset, 'technician_pay')).toBeNull();
  });

  it('AC-2: every real change writes one manual history row (set, change, clear)', async () => {
    const db = signIn(PR.adminA);
    await put(PR.pUnset, { ...base, customer_price: 150 });
    await put(PR.pUnset, { ...base, customer_price: 155 });
    await put(PR.pUnset, { ...base, customer_price: null });

    expect(history(db).map((h) => [h.field, h.old_value, h.new_value])).toEqual([
      ['customer_price', null, 150],
      ['customer_price', 150, 155],
      ['customer_price', 155, null],
    ]);
    for (const row of history(db)) {
      expect(row).toMatchObject({
        company_id: PR.companyA,
        property_id: PR.pUnset,
        source: 'manual',
        batch_id: null,
        changed_by: PR.adminA,
      });
      expect(row.created_at).toBeTruthy();
    }
  });

  it('AC-2: one request changing both amounts writes two rows', async () => {
    const db = signIn(PR.opsA);
    await put(PR.pUnset, { ...base, customer_price: 100, technician_pay: 60 });
    expect(history(db).map((h) => h.field).sort()).toEqual(['customer_price', 'technician_pay']);
  });

  it('AC-2: sending the stored amounts again is a no-op (200, no history)', async () => {
    const db = signIn(PR.adminA);
    const res = await put(PR.p120a, { ...base, customer_price: 120, technician_pay: 80.0 });
    expect(res.status).toBe(200);
    expect(history(db)).toHaveLength(0);
    expect(amountOf(db, PR.p120a, 'customer_price')).toBe(120);
  });

  it('editing other fields without amounts never writes history or touches amounts', async () => {
    const db = signIn(PR.adminA);
    expect((await put(PR.p120a, base)).status).toBe(200);
    expect(history(db)).toHaveLength(0);
    expect(amountOf(db, PR.p120a, 'customer_price')).toBe(120);
    expect(amountOf(db, PR.p120a, 'technician_pay')).toBe(80);
  });

  it.each([
    ['negative', -1],
    ['3 decimals', 10.005],
    ['a string', '12'],
  ])('AC-5: %s amount is 400 and nothing is written', async (_label, value) => {
    const db = signIn(PR.adminA);
    const res = await put(PR.p120a, { ...base, customer_price: value });
    expect(res.status).toBe(400);
    expect(amountOf(db, PR.p120a, 'customer_price')).toBe(120);
    expect(history(db)).toHaveLength(0);
  });

  it('AC-1: a technician sending an amount gets 403 and nothing is written', async () => {
    const db = signIn(PR.techA);
    for (const body of [{ customer_price: 1 }, { technician_pay: 1 }, { technician_pay: null }]) {
      const res = await put(PR.p120a, { ...base, ...body });
      expect(res.status).toBe(403);
    }
    expect(amountOf(db, PR.p120a, 'customer_price')).toBe(120);
    expect(amountOf(db, PR.p120a, 'technician_pay')).toBe(80);
    expect(history(db)).toHaveLength(0);
    expect(db.cadenza_properties.find((p) => p.id === PR.p120a)?.customer_name).toBe('QA Billing A');
  });

  it('AC-5: another company\'s property is 404, with no write and no history', async () => {
    const db = signIn(PR.ownerA);
    const res = await put(PR.foreign120, { ...base, customer_price: 1 });
    expect(res.status).toBe(404);
    expect(amountOf(db, PR.foreign120, 'customer_price')).toBe(120);
    expect(history(db)).toHaveLength(0);
  });

  it('AC-5: a malformed property id is 404, not a server error', async () => {
    signIn(PR.ownerA);
    expect((await put('not-a-uuid', { ...base, customer_price: 1 })).status).toBe(404);
  });

  it('fails clearly (503 SCHEMA_PENDING) when the migration is not applied', async () => {
    const db = signIn(PR.adminA, { missingColumns: ['customer_price', 'technician_pay'] });
    const res = await put(PR.p120a, { ...base, customer_price: 130 });
    expect(res.status).toBe(503);
    expect((await res.json()).code).toBe('SCHEMA_PENDING');
    expect(history(db)).toHaveLength(0);
  });

  it('plain edits still work before the migration (no amounts in the request)', async () => {
    signIn(PR.adminA, { missingColumns: ['customer_price', 'technician_pay'] });
    expect((await put(PR.p120a, base)).status).toBe(200);
  });

  it('reverts the amount when the history row cannot be written', async () => {
    const db = signIn(PR.adminA, { missingTables: ['cadenza_property_price_history'] });
    const res = await put(PR.p120a, { ...base, customer_price: 130 });
    expect(res.status).toBe(503);
    expect(amountOf(db, PR.p120a, 'customer_price')).toBe(120);
  });
});
