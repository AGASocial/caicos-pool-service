/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { POST as preview } from '../preview/route';
import { POST as apply } from '../apply/route';
import { createFakeSupabase, type FakeDb } from '@/test-utils/fake-supabase';
import { amountOf, makePriceBulkRpc, makePricingDb, PR } from '@/test-utils/pricing-fixtures';

jest.mock('@/lib/supabase-server', () => ({ createAuthenticatedRouteClient: jest.fn() }));

import { createAuthenticatedRouteClient } from '@/lib/supabase-server';

const mockAuth = createAuthenticatedRouteClient as jest.Mock;

function signIn(userId: string | null, opts: Parameters<typeof createFakeSupabase>[1] = {}) {
  const db: FakeDb = makePricingDb();
  const bulk = makePriceBulkRpc(db, userId);
  mockAuth.mockResolvedValue({
    supabase: userId ? createFakeSupabase(db, { rpc: bulk.rpc, ...opts }) : {},
    user: userId ? { id: userId } : null,
  });
  return { db, rpcCalls: bulk.calls };
}

const req = (path: string, body: unknown) =>
  new NextRequest(`http://localhost/api/properties/price-bulk/${path}`, { method: 'POST', body: JSON.stringify(body) });
const doPreview = (body: unknown) => preview(req('preview', body));
const doApply = (body: unknown) => apply(req('apply', body));

const add50 = { field: 'customer_price', match_value: 120, mode: 'add', amount: 0.5 };
const ids = (items: Array<{ id: string }>) => items.map((i) => i.id).sort();

const snapshot = (db: FakeDb) => JSON.stringify([db.cadenza_properties, db.cadenza_property_price_history]);

describe('POST /api/properties/price-bulk/preview (KAN-156)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('AC-5: 401 when unauthenticated', async () => {
    signIn(null);
    expect((await doPreview(add50)).status).toBe(401);
  });

  it('AC-1: a technician gets 403', async () => {
    signIn(PR.techA);
    expect((await doPreview(add50)).status).toBe(403);
  });

  it.each([PR.ownerA, PR.adminA, PR.opsA])('office user %s may preview', async (userId) => {
    signIn(userId);
    expect((await doPreview(add50)).status).toBe(200);
  });

  it('AC-3: "price is $120, add $0.50" lists the matching active properties and writes nothing', async () => {
    const { db, rpcCalls } = signIn(PR.adminA);
    const before = snapshot(db);
    const res = await doPreview(add50);
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.count).toBe(2);
    expect(ids(body.items)).toEqual([PR.p120a, PR.p120b].sort());
    expect(body.items.find((i: { id: string }) => i.id === PR.p120a)).toEqual({
      id: PR.p120a,
      customer_name: 'QA Billing A',
      address: 'QA Billing A Address',
      current: 120,
      next: 120.5,
    });
    expect(body.preview_token).toMatch(/^[0-9a-f]{64}$/);
    expect(snapshot(db)).toBe(before);
    expect(rpcCalls).toHaveLength(0);
  });

  it('AC-4: never includes another company\'s properties with the same amount', async () => {
    signIn(PR.adminA);
    const body = await (await doPreview(add50)).json();
    expect(body.items.map((i: { id: string }) => i.id)).not.toContain(PR.foreign120);
    expect(JSON.stringify(body)).not.toContain('Foreign');
  });

  it('inactive properties are excluded unless include_inactive is true', async () => {
    signIn(PR.adminA);
    const withInactive = await (await doPreview({ ...add50, include_inactive: true })).json();
    expect(ids(withInactive.items)).toEqual([PR.p120a, PR.p120b, PR.p120inactive].sort());
  });

  it('null match means unset, not 0', async () => {
    signIn(PR.adminA);
    const body = await (await doPreview({ field: 'customer_price', match_value: null, mode: 'set', amount: 99 })).json();
    expect(ids(body.items)).toEqual([PR.pUnset]);
    expect(body.items[0]).toMatchObject({ current: null, next: 99 });
    const zero = await (await doPreview({ field: 'customer_price', match_value: 0, mode: 'set', amount: 5 })).json();
    expect(ids(zero.items)).toEqual([PR.pZero]);
  });

  it('works on technician_pay too', async () => {
    signIn(PR.adminA);
    const body = await (await doPreview({ field: 'technician_pay', match_value: 80, mode: 'set', amount: 85 })).json();
    expect(ids(body.items)).toEqual([PR.p120a]);
  });

  it('AC-5: a result that would be negative is 400', async () => {
    const { rpcCalls } = signIn(PR.adminA);
    const res = await doPreview({ field: 'customer_price', match_value: 100, mode: 'add', amount: -100.01 });
    expect(res.status).toBe(400);
    expect(rpcCalls).toHaveLength(0);
  });

  it.each([
    { ...add50, field: 'price' },
    { ...add50, amount: 0.505 },
    { ...add50, mode: 'set', amount: -1 },
    { field: 'customer_price', mode: 'add', amount: 1 },
  ])('AC-5: invalid body %# is 400', async (body) => {
    signIn(PR.adminA);
    expect((await doPreview(body)).status).toBe(400);
  });

  it('503 SCHEMA_PENDING when the columns do not exist yet', async () => {
    signIn(PR.adminA, { missingColumns: ['customer_price', 'technician_pay'] });
    const res = await doPreview(add50);
    expect(res.status).toBe(503);
    expect((await res.json()).code).toBe('SCHEMA_PENDING');
  });
});

describe('POST /api/properties/price-bulk/apply (KAN-156)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  async function previewToken(body: Record<string, unknown> = add50) {
    return (await (await doPreview(body)).json()).preview_token as string;
  }

  it('AC-5: 401 when unauthenticated', async () => {
    signIn(null);
    expect((await doApply({ ...add50, preview_token: 'x' })).status).toBe(401);
  });

  it('AC-1: a technician gets 403 and nothing is written', async () => {
    const { db, rpcCalls } = signIn(PR.techA);
    const before = snapshot(db);
    expect((await doApply({ ...add50, preview_token: 'x' })).status).toBe(403);
    expect(snapshot(db)).toBe(before);
    expect(rpcCalls).toHaveLength(0);
  });

  it('requires a preview token', async () => {
    const { db } = signIn(PR.adminA);
    const before = snapshot(db);
    expect((await doApply(add50)).status).toBe(400);
    expect(snapshot(db)).toBe(before);
  });

  it('AC-4: applies to the caller\'s matches only and writes one bulk history row per property with one batch id', async () => {
    const { db, rpcCalls } = signIn(PR.opsA);
    const token = await previewToken();
    const res = await doApply({ ...add50, preview_token: token });
    expect(res.status).toBe(200);
    const { batch_id, updated_count } = await res.json();
    expect(updated_count).toBe(2);
    expect(batch_id).toBeTruthy();
    expect(rpcCalls).toHaveLength(1);

    expect(amountOf(db, PR.p120a, 'customer_price')).toBe(120.5);
    expect(amountOf(db, PR.p120b, 'customer_price')).toBe(120.5);
    // Untouched: inactive, other amounts, and the other company's identical $120.
    expect(amountOf(db, PR.p120inactive, 'customer_price')).toBe(120);
    expect(amountOf(db, PR.p100, 'customer_price')).toBe(100);
    expect(amountOf(db, PR.foreign120, 'customer_price')).toBe(120);

    const rows = db.cadenza_property_price_history;
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.property_id).sort()).toEqual([PR.p120a, PR.p120b].sort());
    for (const row of rows) {
      expect(row).toMatchObject({
        company_id: PR.companyA,
        field: 'customer_price',
        old_value: 120,
        new_value: 120.5,
        source: 'bulk',
        batch_id,
        changed_by: PR.opsA,
      });
    }
  });

  it('AC-4: a company B user applying the same filter only touches company B', async () => {
    const { db } = signIn(PR.officeB);
    const token = await previewToken();
    const res = await doApply({ ...add50, preview_token: token });
    expect(res.status).toBe(200);
    expect((await res.json()).updated_count).toBe(1);
    expect(amountOf(db, PR.foreign120, 'customer_price')).toBe(120.5);
    expect(amountOf(db, PR.p120a, 'customer_price')).toBe(120);
    expect(db.cadenza_property_price_history.every((r) => r.company_id === PR.companyB)).toBe(true);
  });

  it('can fill unset amounts with "set" (and include inactive when asked)', async () => {
    const { db } = signIn(PR.adminA);
    const body = { field: 'technician_pay', match_value: null, mode: 'set', amount: 70, include_inactive: true };
    const res = await doApply({ ...body, preview_token: await previewToken(body) });
    expect(res.status).toBe(200);
    expect(amountOf(db, PR.p120b, 'technician_pay')).toBe(70);
    expect(amountOf(db, PR.p120inactive, 'technician_pay')).toBe(70);
    expect(amountOf(db, PR.p120a, 'technician_pay')).toBe(80);
    expect(amountOf(db, PR.foreignUnset, 'technician_pay')).toBeNull();
  });

  it('AC-3: a stale preview (a matching property was edited since) is 409 and writes nothing', async () => {
    const { db, rpcCalls } = signIn(PR.adminA);
    const token = await previewToken();
    db.cadenza_properties.find((p) => p.id === PR.p120b)!.customer_price = 130; // someone else edits
    const before = snapshot(db);

    const res = await doApply({ ...add50, preview_token: token });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('STALE_PREVIEW');
    expect(snapshot(db)).toBe(before);
    expect(rpcCalls).toHaveLength(0);
  });

  it('AC-3: a property newly matching the filter since the preview is also 409', async () => {
    const { db } = signIn(PR.adminA);
    const token = await previewToken();
    db.cadenza_properties.find((p) => p.id === PR.p100)!.customer_price = 120;
    const before = snapshot(db);
    expect((await doApply({ ...add50, preview_token: token })).status).toBe(409);
    expect(snapshot(db)).toBe(before);
  });

  it('AC-3: a different filter than the one previewed is 409', async () => {
    const { db } = signIn(PR.adminA);
    const token = await previewToken();
    const before = snapshot(db);
    expect((await doApply({ ...add50, match_value: 100, preview_token: token })).status).toBe(409);
    expect(snapshot(db)).toBe(before);
  });

  it('a set that changes between the route check and the transaction is still 409 (RPC guard)', async () => {
    const { db } = signIn(PR.adminA, {
      rpc: async () => ({ data: null, error: { code: 'P0001', message: 'PRICE_BULK_STALE' } }),
    });
    const token = await previewToken();
    const before = snapshot(db);
    const res = await doApply({ ...add50, preview_token: token });
    expect(res.status).toBe(409);
    expect(snapshot(db)).toBe(before);
  });

  it('AC-5: a result that would go negative is 400 and nothing is written', async () => {
    const { db, rpcCalls } = signIn(PR.adminA);
    const body = { field: 'customer_price', match_value: 100, mode: 'add', amount: -100.01 };
    const before = snapshot(db);
    // The token only fingerprints the matching set, so a safe preview of the same set is valid here.
    const realToken = (await (await doPreview({ ...body, amount: -50 })).json()).preview_token;
    const negative = await doApply({ ...body, preview_token: realToken });
    expect(negative.status).toBe(400);
    expect(snapshot(db)).toBe(before);
    expect(rpcCalls).toHaveLength(0);
  });

  it('AC-5: the transaction refuses negatives too (RPC guard)', async () => {
    signIn(PR.adminA, {
      rpc: async () => ({ data: null, error: { code: 'P0001', message: 'PRICE_BULK_NEGATIVE' } }),
    });
    const res = await doApply({ ...add50, preview_token: await previewToken() });
    expect(res.status).toBe(400);
  });

  it('AC-5: invalid amounts are 400 and nothing is written', async () => {
    const { db } = signIn(PR.adminA);
    const before = snapshot(db);
    expect((await doApply({ ...add50, amount: 0.505, preview_token: 'x' })).status).toBe(400);
    expect((await doApply({ ...add50, mode: 'set', amount: -3, preview_token: 'x' })).status).toBe(400);
    expect(snapshot(db)).toBe(before);
  });

  it('applying an empty match is 409 (nothing to apply)', async () => {
    const { db } = signIn(PR.adminA);
    const body = { field: 'customer_price', match_value: 999, mode: 'add', amount: 1 };
    const before = snapshot(db);
    expect((await doApply({ ...body, preview_token: await previewToken(body) })).status).toBe(409);
    expect(snapshot(db)).toBe(before);
  });

  it('503 SCHEMA_PENDING when the RPC is not installed yet', async () => {
    signIn(PR.adminA, {
      rpc: async () => ({ data: null, error: { code: 'PGRST202', message: 'function not found' } }),
    });
    const res = await doApply({ ...add50, preview_token: await previewToken() });
    expect(res.status).toBe(503);
    expect((await res.json()).code).toBe('SCHEMA_PENDING');
  });
});
