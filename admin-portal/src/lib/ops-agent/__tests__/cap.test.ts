import { createFakeSupabase, type FakeDb } from '@/test-utils/fake-supabase';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  getOpsAgentCapStatus,
  isOverMonthlyCap,
  monthStartUtc,
  OpsAgentSchemaPendingError,
} from '../cap';

const NOW = new Date('2026-11-29T18:00:00Z');

function client(db: FakeDb, opts: Parameters<typeof createFakeSupabase>[1] = {}) {
  return createFakeSupabase(db, opts) as unknown as SupabaseClient;
}

function db(extra: Partial<FakeDb> = {}): FakeDb {
  return {
    cadenza_companies: [
      { id: 'co-a', ops_agent_monthly_cap_usd: 5 },
      { id: 'co-b', ops_agent_monthly_cap_usd: 5 },
    ],
    cadenza_ops_agent_messages: [],
    ...extra,
  };
}

describe('ops-agent monthly cap (AC-6)', () => {
  const originalOverride = process.env.OPS_AGENT_MONTHLY_CAP_USD;
  afterEach(() => {
    if (originalOverride === undefined) delete process.env.OPS_AGENT_MONTHLY_CAP_USD;
    else process.env.OPS_AGENT_MONTHLY_CAP_USD = originalOverride;
  });

  it('uses the UTC calendar month', () => {
    expect(monthStartUtc(new Date('2026-12-01T00:30:00Z'))).toBe('2026-12-01T00:00:00.000Z');
    expect(monthStartUtc(new Date('2026-11-30T23:59:59Z'))).toBe('2026-11-01T00:00:00.000Z');
  });

  it('treats a cost exactly equal to the cap as over cap', () => {
    expect(isOverMonthlyCap(4.99, 5)).toBe(false);
    expect(isOverMonthlyCap(5, 5)).toBe(true);
    expect(isOverMonthlyCap(5.01, 5)).toBe(true);
  });

  it('sums this month for the company only and ignores earlier months', async () => {
    const status = await getOpsAgentCapStatus(
      client(
        db({
          cadenza_ops_agent_messages: [
            { id: 'm1', company_id: 'co-a', cost_usd: 1.5, created_at: '2026-11-02T10:00:00Z' },
            { id: 'm2', company_id: 'co-a', cost_usd: '2.25', created_at: '2026-11-20T10:00:00Z' },
            { id: 'm3', company_id: 'co-a', cost_usd: null, created_at: '2026-11-21T10:00:00Z' },
            { id: 'm4', company_id: 'co-a', cost_usd: 99, created_at: '2026-10-31T23:59:00Z' },
            { id: 'm5', company_id: 'co-b', cost_usd: 99, created_at: '2026-11-05T10:00:00Z' },
          ],
        }),
      ),
      'co-a',
      NOW,
    );
    expect(status).toMatchObject({ monthToDateUsd: 3.75, capUsd: 5, overCap: false });
  });

  it('is over cap at exactly the company cap', async () => {
    const status = await getOpsAgentCapStatus(
      client(
        db({
          cadenza_ops_agent_messages: [
            { id: 'm1', company_id: 'co-a', cost_usd: 5, created_at: '2026-11-02T10:00:00Z' },
          ],
        }),
      ),
      'co-a',
      NOW,
    );
    expect(status.overCap).toBe(true);
  });

  it('defaults to a $5 cap when the company row has no value', async () => {
    const status = await getOpsAgentCapStatus(client({ cadenza_companies: [{ id: 'co-a' }] }), 'co-a', NOW);
    expect(status.capUsd).toBe(5);
  });

  it('honours OPS_AGENT_MONTHLY_CAP_USD as an override', async () => {
    process.env.OPS_AGENT_MONTHLY_CAP_USD = '0';
    const status = await getOpsAgentCapStatus(client(db()), 'co-a', NOW);
    expect(status).toMatchObject({ capUsd: 0, overCap: true });
  });

  it('throws SCHEMA_PENDING when the migration is missing', async () => {
    await expect(
      getOpsAgentCapStatus(client(db(), { missingColumns: ['ops_agent_monthly_cap_usd'] }), 'co-a', NOW),
    ).rejects.toBeInstanceOf(OpsAgentSchemaPendingError);
    await expect(
      getOpsAgentCapStatus(client(db(), { missingTables: ['cadenza_ops_agent_messages'] }), 'co-a', NOW),
    ).rejects.toBeInstanceOf(OpsAgentSchemaPendingError);
  });
});
