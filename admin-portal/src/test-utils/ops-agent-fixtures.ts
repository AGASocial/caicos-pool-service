/** Shared fixtures for KAN-202 ops-agent tests (generic QA labels only). */
import type { SupabaseClient } from '@supabase/supabase-js';
import { formatLocalYmd } from '@/lib/date-week';
import { createFakeSupabase, type FakeDb } from './fake-supabase';
import { IDS, makeOpenIssueDb } from './open-issues-fixtures';

/** Local calendar date, matching the chat route's "today" when the client omits localDate. */
export const TODAY = formatLocalYmd(new Date());
export { IDS };

export function makeOpsAgentDb(): FakeDb {
  const db = makeOpenIssueDb();
  const job = (
    id: string,
    company: string,
    property: string,
    tech: string | null,
    status: string,
    date = TODAY,
  ) => ({
    id,
    company_id: company,
    property_id: property,
    technician_id: tech,
    route_id: null,
    is_deleted: false,
    status,
    scheduled_date: date,
    scheduled_time: null,
    job_source: 'route',
    visit_kind_id: null,
  });

  db.cadenza_service_jobs.push(
    job('today-pending', 'co-a', IDS.prop1, IDS.techOrigin, 'pending'),
    job('today-progress', 'co-a', IDS.prop2, IDS.techLate, 'in_progress'),
    job('today-done', 'co-a', IDS.prop1, IDS.techOrigin, 'completed'),
    job('today-cancelled', 'co-a', IDS.prop2, IDS.techLate, 'cancelled'),
    job('today-company-b', 'co-b', IDS.propB, null, 'pending'),
  );
  db.cadenza_companies = [
    { id: 'co-a', ops_agent_monthly_cap_usd: 5 },
    { id: 'co-b', ops_agent_monthly_cap_usd: 5 },
  ];
  db.customer_report_deliveries = [
    {
      id: 'del-a-1',
      company_id: 'co-a',
      job_id: 'today-done',
      property_id: IDS.prop1,
      recipient: 'customer-a@example.test',
      status: 'failed',
      reason: 'bounced',
      attempt_count: 2,
      trigger_source: 'auto',
      triggered_by: null,
      created_at: '2026-11-28T10:00:00Z',
      updated_at: '2026-11-28T10:00:00Z',
    },
    {
      id: 'del-b-1',
      company_id: 'co-b',
      job_id: 'today-company-b',
      property_id: IDS.propB,
      recipient: 'customer-b@example.test',
      status: 'sent',
      reason: null,
      attempt_count: 1,
      trigger_source: 'auto',
      triggered_by: null,
      created_at: '2026-11-28T11:00:00Z',
      updated_at: '2026-11-28T11:00:00Z',
    },
  ];
  db.cadenza_ops_agent_conversations = [];
  db.cadenza_ops_agent_messages = [];
  db.cadenza_ops_agent_tool_calls = [];
  return db;
}

export type WriteRecord = { table: string; method: string };

/**
 * Wraps a fake client so every write (`insert` / `update` / `delete` / `upsert`) is recorded by
 * table. The ops agent may only write its own log tables.
 */
export function trackWrites(db: FakeDb, opts: Parameters<typeof createFakeSupabase>[1] = {}) {
  const base = createFakeSupabase(db, opts);
  const writes: WriteRecord[] = [];
  const client = {
    ...base,
    from: (table: string) => {
      const builder = base.from(table);
      return new Proxy(builder, {
        get(target, prop, receiver) {
          const value = Reflect.get(target, prop, receiver);
          if (typeof prop === 'string' && ['insert', 'update', 'delete', 'upsert'].includes(prop)) {
            return (...args: unknown[]) => {
              writes.push({ table, method: prop });
              return (value as (...a: unknown[]) => unknown).apply(target, args);
            };
          }
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
    },
  };
  return { client: client as unknown as SupabaseClient, writes };
}

export const OPS_LOG_TABLES = [
  'cadenza_ops_agent_conversations',
  'cadenza_ops_agent_messages',
  'cadenza_ops_agent_tool_calls',
];

/** Snapshot the business tables so tests can prove nothing else changed. */
export function snapshotBusinessData(db: FakeDb): string {
  const copy: FakeDb = {};
  for (const [table, rows] of Object.entries(db)) {
    if (!OPS_LOG_TABLES.includes(table)) copy[table] = rows;
  }
  return JSON.stringify(copy);
}

/** KAN-217: mentionable profiles (UUID ids, generic QA names; one foreign company). */
export const MENTION_IDS = {
  juanTech: '11111111-1111-4111-8111-111111111111',
  dupTech: '22222222-2222-4222-8222-222222222222',
  dupOps: '33333333-3333-4333-8333-333333333333',
  inactiveTech: '44444444-4444-4444-8444-444444444444',
  leavingSoon: '55555555-5555-4555-8555-555555555555',
  foreign: '99999999-9999-4999-8999-999999999999',
} as const;

const FUTURE = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();

/** Ops-agent db plus mentionable profiles for company A and one in company B. */
export function makeMentionDb(): FakeDb {
  const db = makeOpsAgentDb();
  for (const existing of db.cadenza_profiles) existing.is_active = true;
  const profile = (id: string, company: string, role: string, name: string, extra: Record<string, unknown> = {}) => ({
    id,
    company_id: company,
    role,
    full_name: name,
    is_active: true,
    avatar_url: null,
    scheduled_deactivation_at: null,
    phone: '+1 555 0100',
    ...extra,
  });
  db.cadenza_profiles.push(
    profile(MENTION_IDS.juanTech, 'co-a', 'technician', 'QA Juan Tech', { avatar_url: 'https://example.test/a.jpg' }),
    profile(MENTION_IDS.dupTech, 'co-a', 'technician', 'QA Duplicate Name'),
    profile(MENTION_IDS.dupOps, 'co-a', 'operations', 'QA Duplicate Name'),
    profile(MENTION_IDS.inactiveTech, 'co-a', 'technician', 'QA Aaron Inactive', { is_active: false }),
    profile(MENTION_IDS.leavingSoon, 'co-a', 'technician', 'QA Leaving Soon', { scheduled_deactivation_at: FUTURE }),
    profile(MENTION_IDS.foreign, 'co-b', 'technician', 'QA Juan Foreign'),
  );
  return db;
}
