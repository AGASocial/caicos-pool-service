/**
 * @jest-environment node
 *
 * KAN-157 AC-1 / AC-3: PATCH/GET /api/jobs/[id] for extra_customer_price / extra_technician_pay.
 * Office roles only; technicians get 403 on write and never see the fields; the paid-extras email
 * flags are never touched by amount-only writes.
 */
import { NextRequest } from 'next/server';
import { GET, PATCH } from '../route';
import { createFakeSupabase, type FakeDb, type Row } from '@/test-utils/fake-supabase';
import { JX, ROLE_USERS, makeJobExtrasDb } from '@/test-utils/job-extras-fixtures';

jest.mock('@/lib/soft-delete', () => ({ softDeleteByIdForUser: jest.fn() }));
jest.mock('@/lib/supabase-server', () => ({ createAuthenticatedRouteClient: jest.fn() }));
jest.mock('@/lib/customer-reports/process', () => ({
  processCustomerReportForJob: jest.fn().mockResolvedValue({ status: 'skipped', reason: 'mocked' }),
}));

import { createAuthenticatedRouteClient } from '@/lib/supabase-server';
import { processCustomerReportForJob } from '@/lib/customer-reports/process';

const mockCreateClient = createAuthenticatedRouteClient as jest.Mock;

let db: FakeDb;

function signIn(userId: string | null, supabase: unknown = createFakeSupabase(db)) {
  mockCreateClient.mockResolvedValue({ supabase, user: userId ? { id: userId } : null });
}

const params = (id: string) => ({ params: Promise.resolve({ id }) });
const url = (id: string) => `http://localhost/api/jobs/${id}`;

function patch(id: string, body: unknown): Promise<Response> {
  return PATCH(
    new NextRequest(url(id), {
      method: 'PATCH',
      body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json' },
    }),
    params(id),
  );
}

const get = (id: string) => GET(new NextRequest(url(id)), params(id));
const row = (id: string): Row => db.cadenza_service_jobs.find((j) => j.id === id)!;

beforeEach(() => {
  jest.clearAllMocks();
  db = makeJobExtrasDb();
});

describe('PATCH /api/jobs/[id]: extra amounts (KAN-157)', () => {
  it('401 when unauthenticated, nothing written', async () => {
    signIn(null);
    const res = await patch(JX.jobPending, { extra_customer_price: 20 });
    expect(res.status).toBe(401);
    expect(row(JX.jobPending).extra_customer_price).toBeNull();
  });

  it.each(['owner', 'admin', 'operations'] as const)('%s sets both amounts', async (role) => {
    signIn(ROLE_USERS[role]);
    const res = await patch(JX.jobPending, { extra_customer_price: 20, extra_technician_pay: 12.5 });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.extra_customer_price).toBe(20);
    expect(body.extra_technician_pay).toBe(12.5);
    expect(row(JX.jobPending)).toMatchObject({ extra_customer_price: 20, extra_technician_pay: 12.5 });
  });

  it('sets amounts while closing the job (status completed in the same PATCH)', async () => {
    signIn(JX.adminA);
    const res = await patch(JX.jobPending, {
      status: 'completed',
      extra_customer_price: 35,
      extra_technician_pay: 18,
    });
    expect(res.status).toBe(200);
    expect(row(JX.jobPending)).toMatchObject({
      status: 'completed',
      extra_customer_price: 35,
      extra_technician_pay: 18,
    });
  });

  it('changes amounts after the job is already completed, without re-processing the report', async () => {
    signIn(JX.adminA);
    const res = await patch(JX.jobCompleted, { extra_customer_price: 25.25 });
    expect(res.status).toBe(200);
    expect(row(JX.jobCompleted)).toMatchObject({ extra_customer_price: 25.25, extra_technician_pay: 12.5 });
    expect(processCustomerReportForJob).not.toHaveBeenCalled();
  });

  it('clears an amount back to null without touching the other', async () => {
    signIn(JX.ownerA);
    const res = await patch(JX.jobCompleted, { extra_customer_price: null });
    expect(res.status).toBe(200);
    expect(row(JX.jobCompleted)).toMatchObject({ extra_customer_price: null, extra_technician_pay: 12.5 });
    expect((await res.json()).extra_customer_price).toBeNull();
  });

  it('accepts zero as a real amount (not "unset")', async () => {
    signIn(JX.ownerA);
    const res = await patch(JX.jobPending, { extra_technician_pay: 0 });
    expect(res.status).toBe(200);
    expect(row(JX.jobPending).extra_technician_pay).toBe(0);
  });

  it('amount-only writes leave has_paid_extras / send_paid_extra_report unchanged (ADR-002)', async () => {
    signIn(JX.adminA);
    // flags off, amounts set
    await patch(JX.jobPending, { extra_customer_price: 20, extra_technician_pay: 10 });
    expect(row(JX.jobPending)).toMatchObject({ has_paid_extras: false, send_paid_extra_report: false });
    // flag on / report off, amounts changed then cleared
    await patch(JX.jobCompleted, { extra_customer_price: 40, extra_technician_pay: 30 });
    await patch(JX.jobCompleted, { extra_customer_price: null, extra_technician_pay: null });
    expect(row(JX.jobCompleted)).toMatchObject({
      has_paid_extras: true,
      send_paid_extra_report: false,
      extra_customer_price: null,
      extra_technician_pay: null,
    });
    // no customer report is processed by an amount-only write
    expect(processCustomerReportForJob).not.toHaveBeenCalled();
  });

  it.each([
    ['negative customer price', { extra_customer_price: -1 }],
    ['negative technician pay', { extra_technician_pay: -0.5 }],
    ['non-numeric string', { extra_customer_price: 'abc' }],
    ['numeric string', { extra_technician_pay: '10' }],
    ['three decimals', { extra_technician_pay: 2.005 }],
    ['too large', { extra_customer_price: 100_000_000_000 }],
    ['one valid, one invalid', { extra_customer_price: 10, extra_technician_pay: -5 }],
  ])('400 and writes nothing for %s (even alongside other fields)', async (_label, extra) => {
    signIn(JX.adminA);
    const before = { ...row(JX.jobPending) };
    const res = await patch(JX.jobPending, { status: 'completed', notes: 'x', ...extra });
    expect(res.status).toBe(400);
    expect(row(JX.jobPending)).toEqual(before);
    expect(processCustomerReportForJob).not.toHaveBeenCalled();
  });

  it.each([
    ['a number', { extra_customer_price: 20 }],
    ['both numbers', { extra_customer_price: 20, extra_technician_pay: 10 }],
    ['null', { extra_technician_pay: null }],
    ['an invalid value', { extra_customer_price: -3 }],
  ])('technician gets 403 and nothing is written when sending %s', async (_label, extra) => {
    signIn(JX.techA);
    const before = { ...row(JX.jobCompleted) };
    const res = await patch(JX.jobCompleted, { notes: 'try', ...extra });
    expect(res.status).toBe(403);
    expect(row(JX.jobCompleted)).toEqual(before);
  });

  it('technician status update still works and the response carries no amounts', async () => {
    signIn(JX.techA);
    const res = await patch(JX.jobCompleted, { notes: 'on site' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).not.toHaveProperty('extra_customer_price');
    expect(body).not.toHaveProperty('extra_technician_pay');
    // the stored amounts are untouched
    expect(row(JX.jobCompleted)).toMatchObject({ extra_customer_price: 20, extra_technician_pay: 12.5 });
  });

  it('404 (not 500) when the job is not visible to the caller (another company)', async () => {
    // RLS hides company A rows from company B: the UPDATE matches no row.
    const rlsHidden = {
      from: (table: string) => {
        if (table === 'cadenza_profiles') return createFakeSupabase(db).from(table);
        const chain: Record<string, unknown> = {};
        for (const m of ['update', 'select', 'eq']) chain[m] = () => chain;
        chain.maybeSingle = () => Promise.resolve({ data: null, error: null });
        chain.single = () =>
          Promise.resolve({ data: null, error: { code: 'PGRST116', message: 'no rows' } });
        return chain;
      },
    };
    signIn(JX.officeB, rlsHidden);
    const res = await patch(JX.jobPending, { extra_customer_price: 1 });
    expect(res.status).toBe(404);
    expect(row(JX.jobPending).extra_customer_price).toBeNull();
  });
});

describe('GET /api/jobs/[id]: extra amounts (KAN-157)', () => {
  it('401 when unauthenticated', async () => {
    signIn(null);
    expect((await get(JX.jobCompleted)).status).toBe(401);
  });

  it.each(['owner', 'admin', 'operations'] as const)('%s receives both amounts', async (role) => {
    signIn(ROLE_USERS[role]);
    const res = await get(JX.jobCompleted);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ extra_customer_price: 20, extra_technician_pay: 12.5 });
  });

  it('office receives null for unset amounts', async () => {
    signIn(JX.adminA);
    const body = await (await get(JX.jobPending)).json();
    expect(body.extra_customer_price).toBeNull();
    expect(body.extra_technician_pay).toBeNull();
  });

  it('technician (assigned) never receives either field', async () => {
    db.cadenza_service_jobs.find((j) => j.id === JX.jobCompleted)!.route_id = JX.routeA;
    signIn(JX.techA);
    const res = await get(JX.jobCompleted);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.id).toBe(JX.jobCompleted);
    expect(body).not.toHaveProperty('extra_customer_price');
    expect(body).not.toHaveProperty('extra_technician_pay');
    expect(JSON.stringify(body)).not.toContain('12.5');
  });
});
