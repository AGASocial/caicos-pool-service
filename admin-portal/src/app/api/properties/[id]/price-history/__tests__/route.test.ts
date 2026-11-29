/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET } from '../route';
import { createFakeSupabase, type FakeDb } from '@/test-utils/fake-supabase';
import { makePricingDb, PR } from '@/test-utils/pricing-fixtures';

jest.mock('@/lib/supabase-server', () => ({ createAuthenticatedRouteClient: jest.fn() }));

import { createAuthenticatedRouteClient } from '@/lib/supabase-server';

const mockAuth = createAuthenticatedRouteClient as jest.Mock;

const row = (id: string, property: string, company: string, createdAt: string, extra: Record<string, unknown> = {}) => ({
  id,
  company_id: company,
  property_id: property,
  field: 'customer_price',
  old_value: 100,
  new_value: 110,
  source: 'manual',
  batch_id: null,
  changed_by: PR.adminA,
  note: null,
  created_at: createdAt,
  ...extra,
});

function signIn(userId: string | null, opts: Parameters<typeof createFakeSupabase>[1] = {}): FakeDb {
  const db = makePricingDb();
  db.cadenza_property_price_history = [
    row('h1', PR.p120a, PR.companyA, '2026-11-01T10:00:00Z'),
    row('h2', PR.p120a, PR.companyA, '2026-11-03T10:00:00Z', {
      source: 'bulk',
      batch_id: '11111111-1111-4111-8111-111111111111',
      old_value: 110,
      new_value: 120,
      changed_by: PR.opsA,
    }),
    row('h3', PR.p120a, PR.companyA, '2026-11-02T10:00:00Z', { field: 'technician_pay', old_value: null, new_value: 80 }),
    row('h4', PR.p100, PR.companyA, '2026-11-04T10:00:00Z'),
    row('h-foreign', PR.foreign120, PR.companyB, '2026-11-05T10:00:00Z', { changed_by: PR.officeB }),
  ];
  mockAuth.mockResolvedValue({
    supabase: userId ? createFakeSupabase(db, opts) : {},
    user: userId ? { id: userId } : null,
  });
  return db;
}

const get = (id: string, qs = '') =>
  GET(new NextRequest(`http://localhost/api/properties/${id}/price-history${qs}`), { params: Promise.resolve({ id }) });

describe('GET /api/properties/[id]/price-history (KAN-156)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('AC-5: 401 when unauthenticated', async () => {
    signIn(null);
    expect((await get(PR.p120a)).status).toBe(401);
  });

  it('AC-1: a technician gets 403 and no rows', async () => {
    signIn(PR.techA);
    const res = await get(PR.p120a);
    expect(res.status).toBe(403);
    expect(JSON.stringify(await res.json())).not.toMatch(/old_value|new_value/);
  });

  it('AC-2: returns this property\'s rows newest first, with source, batch id and actor', async () => {
    signIn(PR.opsA);
    const res = await get(PR.p120a);
    expect(res.status).toBe(200);
    const { data, has_more } = await res.json();
    expect(has_more).toBe(false);
    expect(data.map((r: { id: string }) => r.id)).toEqual(['h2', 'h3', 'h1']);
    expect(data[0]).toMatchObject({
      source: 'bulk',
      batch_id: '11111111-1111-4111-8111-111111111111',
      old_value: 110,
      new_value: 120,
      changed_by: PR.opsA,
      changed_by_name: 'Ops A',
    });
    expect(data[2]).toMatchObject({ source: 'manual', batch_id: null, changed_by_name: 'Admin A' });
  });

  it('AC-2: honours limit and reports has_more', async () => {
    signIn(PR.adminA);
    const { data, has_more } = await (await get(PR.p120a, '?limit=2')).json();
    expect(data).toHaveLength(2);
    expect(has_more).toBe(true);
  });

  it('AC-5: another company\'s property is 404 and none of its history is returned', async () => {
    signIn(PR.ownerA);
    const res = await get(PR.foreign120);
    expect(res.status).toBe(404);
    expect(JSON.stringify(await res.json())).not.toMatch(/h-foreign|old_value/);
  });

  it('AC-5: unknown or malformed property ids are 404', async () => {
    signIn(PR.ownerA);
    expect((await get('00000000-0000-4000-8000-00000000ffff')).status).toBe(404);
    expect((await get('nope')).status).toBe(404);
  });

  it('fails clearly (503 SCHEMA_PENDING) when the history table is missing', async () => {
    signIn(PR.adminA, { missingTables: ['cadenza_property_price_history'] });
    const res = await get(PR.p120a);
    expect(res.status).toBe(503);
    expect((await res.json()).code).toBe('SCHEMA_PENDING');
  });
});
