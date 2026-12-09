/**
 * @jest-environment node
 *
 * KAN-157 AC-1 / AC-3: POST /api/jobs accepts extra_customer_price / extra_technician_pay for
 * office roles only, validates them, and never touches the paid-extras email flags.
 */
import { NextRequest } from 'next/server';
import { GET, POST } from '../route';
import { createFakeSupabase, type FakeDb, type Row } from '@/test-utils/fake-supabase';
import { JX, ROLE_USERS, makeJobExtrasDb } from '@/test-utils/job-extras-fixtures';

jest.mock('@/lib/supabase-server', () => ({
  createAuthenticatedRouteClient: jest.fn(),
}));

import { createAuthenticatedRouteClient } from '@/lib/supabase-server';

const mockCreateClient = createAuthenticatedRouteClient as jest.Mock;

let db: FakeDb;

function signIn(userId: string | null) {
  mockCreateClient.mockResolvedValue({
    supabase: createFakeSupabase(db),
    user: userId ? { id: userId } : null,
  });
}

function post(body: unknown): Promise<Response> {
  return POST(
    new NextRequest('http://localhost/api/jobs', {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

const baseBody = { property_id: JX.propA, scheduled_date: '2026-12-01', job_source: 'ad_hoc' };
const jobs = (): Row[] => db.cadenza_service_jobs;

beforeEach(() => {
  jest.clearAllMocks();
  db = makeJobExtrasDb();
});

describe('POST /api/jobs: extra amounts (KAN-157)', () => {
  it('401 when unauthenticated, nothing written', async () => {
    signIn(null);
    const before = jobs().length;
    const res = await post({ ...baseBody, extra_customer_price: 20 });
    expect(res.status).toBe(401);
    expect(jobs()).toHaveLength(before);
  });

  it.each(['owner', 'admin', 'operations'] as const)('%s creates an ad-hoc job with both amounts', async (role) => {
    signIn(ROLE_USERS[role]);
    const res = await post({ ...baseBody, extra_customer_price: 20, extra_technician_pay: 12.5 });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.extra_customer_price).toBe(20);
    expect(body.extra_technician_pay).toBe(12.5);
    const stored = jobs().find((j) => j.id === body.id)!;
    expect(stored.company_id).toBe(JX.companyA);
    expect(stored.extra_customer_price).toBe(20);
    expect(stored.extra_technician_pay).toBe(12.5);
  });

  it('accepts one amount only, zero, and explicit null', async () => {
    signIn(JX.adminA);
    const one = await (await post({ ...baseBody, extra_customer_price: 15 })).json();
    expect(jobs().find((j) => j.id === one.id)).toMatchObject({ extra_customer_price: 15 });
    expect(jobs().find((j) => j.id === one.id)!.extra_technician_pay).toBeUndefined();

    const zero = await (await post({ ...baseBody, extra_technician_pay: 0 })).json();
    expect(jobs().find((j) => j.id === zero.id)).toMatchObject({ extra_technician_pay: 0 });

    const nulls = await (await post({ ...baseBody, extra_customer_price: null, extra_technician_pay: null })).json();
    expect(jobs().find((j) => j.id === nulls.id)).toMatchObject({
      extra_customer_price: null,
      extra_technician_pay: null,
    });
  });

  it('creating without amounts leaves both unset', async () => {
    signIn(JX.adminA);
    const res = await post(baseBody);
    expect(res.status).toBe(200);
    const created = await res.json();
    const stored = jobs().find((j) => j.id === created.id)!;
    expect(stored.extra_customer_price).toBeUndefined();
    expect(stored.extra_technician_pay).toBeUndefined();
  });

  it('does not set has_paid_extras / send_paid_extra_report when amounts are set (ADR-002)', async () => {
    signIn(JX.ownerA);
    const res = await post({ ...baseBody, extra_customer_price: 20, extra_technician_pay: 10 });
    const created = await res.json();
    const stored = jobs().find((j) => j.id === created.id)!;
    expect(stored.has_paid_extras).toBeUndefined();
    expect(stored.send_paid_extra_report).toBeUndefined();
  });

  it.each([
    ['negative customer price', { extra_customer_price: -1 }],
    ['negative technician pay', { extra_technician_pay: -0.01 }],
    ['non-numeric string', { extra_customer_price: 'abc' }],
    ['numeric string', { extra_technician_pay: '12' }],
    ['three decimals', { extra_customer_price: 1.234 }],
    ['too large', { extra_customer_price: 100_000_000_000 }],
    ['boolean', { extra_technician_pay: true }],
    ['one valid, one invalid', { extra_customer_price: 10, extra_technician_pay: -5 }],
  ])('400 and writes nothing for %s', async (_label, extra) => {
    signIn(JX.adminA);
    const before = jobs().length;
    const res = await post({ ...baseBody, ...extra });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toEqual(expect.any(String));
    expect(jobs()).toHaveLength(before);
  });

  it.each([
    ['a number', { extra_customer_price: 20 }],
    ['both numbers', { extra_customer_price: 20, extra_technician_pay: 10 }],
    ['null', { extra_technician_pay: null }],
    ['an invalid value', { extra_customer_price: -3 }],
  ])('technician gets 403 and nothing is written when sending %s', async (_label, extra) => {
    signIn(JX.techA);
    const before = jobs().length;
    const res = await post({ ...baseBody, ...extra });
    expect(res.status).toBe(403);
    expect(jobs()).toHaveLength(before);
  });

  it('technician can still create a job without amounts and never gets them back', async () => {
    signIn(JX.techA);
    const res = await post(baseBody);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).not.toHaveProperty('extra_customer_price');
    expect(body).not.toHaveProperty('extra_technician_pay');
  });

  it('stores the job in the caller company only', async () => {
    signIn(JX.officeB);
    const res = await post({ ...baseBody, property_id: JX.propB, extra_customer_price: 5 });
    const created = await res.json();
    const stored = jobs().find((j) => j.id === created.id)!;
    expect(stored.company_id).toBe(JX.companyB);
  });
});

describe('GET /api/jobs list: extra amounts are never selected (KAN-157)', () => {
  it.each(['list', 'detail'])('the %s select does not include the extra columns', async (fields) => {
    const select = jest.fn().mockReturnThis();
    const query = {
      select,
      order: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      or: jest.fn().mockReturnThis(),
      then: (resolve: (v: unknown) => void) => Promise.resolve({ data: [], error: null }).then(resolve),
    };
    const profile = {
      select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: { role: 'admin' }, error: null }) }) }),
    };
    mockCreateClient.mockResolvedValue({
      supabase: { from: (t: string) => (t === 'cadenza_profiles' ? profile : query) },
      user: { id: JX.adminA },
    });
    const res = await GET(new NextRequest(`http://localhost/api/jobs?fields=${fields}`));
    expect(res.status).toBe(200);
    const selected = select.mock.calls.map((c) => String(c[0])).join('\n');
    expect(selected).not.toContain('extra_customer_price');
    expect(selected).not.toContain('extra_technician_pay');
  });
});
