/**
 * KAN-291 — accuracy: tool totals match fixture ground truth; truncation flagged.
 */
jest.mock('@/lib/supabase-server', () => ({ createAuthenticatedRouteClient: jest.fn(), createRouteClient: jest.fn() }));
jest.mock('@/lib/supabase-admin', () => ({
  supabaseAdmin: new Proxy({}, { get() { throw new Error('no admin'); } }),
}));
jest.mock('@/lib/server-data', () => ({ fetchDashboardServerData: jest.fn() }));

import { fetchDashboardServerData } from '@/lib/server-data';
import { IDS, makeOpsAgentDb, TODAY, trackWrites } from '@/test-utils/ops-agent-fixtures';
import { createOpsAgentTools, MAX_TOOL_ROWS } from '../tools';
import { buildOpsAgentInstructions } from '../prompt';
import { countJobsInRange } from '@/lib/jobs-list';
import type { CadenzaSupabaseClient } from '@/lib/supabase-cadenza';

const mockDashboard = fetchDashboardServerData as jest.Mock;

function setup(extraJobs = 0) {
  const db = makeOpsAgentDb();
  for (let i = 0; i < extraJobs; i += 1) {
    db.cadenza_service_jobs.push({
      id: `extra-${i}`,
      company_id: 'co-a',
      property_id: IDS.prop1,
      technician_id: IDS.techOrigin,
      route_id: null,
      is_deleted: false,
      status: 'pending',
      scheduled_date: TODAY,
      scheduled_time: null,
      job_source: 'ad_hoc',
      visit_kind_id: null,
    });
  }
  const { client } = trackWrites(db);
  const tools = createOpsAgentTools({
    client,
    companyId: 'co-a',
    userId: IDS.officeA,
    role: 'admin',
    today: TODAY,
    conversationId: undefined,
  });
  return { db, client, tools };
}

const run = (tool: { execute: (input: never) => Promise<unknown> }, input: unknown = {}) =>
  tool.execute(input as never) as Promise<Record<string, unknown>>;

describe('KAN-291 accuracy', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockDashboard.mockResolvedValue({
      stats: { totalJobs: 4, totalRoutes: 1, totalTeamMembers: 3, totalProperties: 2 },
      issueJobs: [],
      pendingJobsToday: [],
    });
  });

  it('get_todays_jobs total_count matches exact count over fixtures', async () => {
    const { tools, client } = setup();
    const expected = await countJobsInRange(client as unknown as CadenzaSupabaseClient, 'co-a', {
      dateFrom: TODAY,
      dateTo: TODAY,
    });
    const result = await run(tools.get_todays_jobs);
    expect(result.total_count).toBe(expected);
    expect(result.total).toBe(expected);
    expect(result.truncated).toBe(false);
    expect(result.by_status).toEqual({ pending: 1, in_progress: 1, completed: 1, cancelled: 1 });
  });

  it('get_todays_jobs sets truncated when more than MAX_TOOL_ROWS match', async () => {
    const { tools } = setup(MAX_TOOL_ROWS + 5);
    const result = await run(tools.get_todays_jobs);
    expect(result.total_count).toBeGreaterThan(MAX_TOOL_ROWS);
    expect((result.jobs as unknown[]).length).toBe(MAX_TOOL_ROWS);
    expect(result.truncated).toBe(true);
  });

  it('get_incomplete_visits total_count ignores completed/cancelled', async () => {
    const { tools, client } = setup();
    const expected = await countJobsInRange(client as unknown as CadenzaSupabaseClient, 'co-a', {
      dateFrom: TODAY,
      dateTo: TODAY,
      excludeStatuses: ['completed', 'cancelled'],
    });
    const result = await run(tools.get_incomplete_visits);
    expect(result.total_count).toBe(expected);
    expect(result.total_count).toBe(2);
    expect(result.truncated).toBe(false);
  });

  it('technician filter narrows total_count', async () => {
    const { tools } = setup();
    const all = await run(tools.get_todays_jobs);
    const filtered = await run(tools.get_todays_jobs, { technician_id: IDS.techOrigin });
    expect(filtered.total_count).toBeLessThan(all.total_count as number);
    expect(filtered.total_count).toBe(2); // pending + completed for techOrigin
  });

  it('system prompt requires honesty when truncated', () => {
    const text = buildOpsAgentInstructions(TODAY);
    expect(text).toMatch(/truncated/i);
    expect(text).toMatch(/partial/i);
    expect(text).toMatch(/total_count/i);
  });

  it('report deliveries expose total_count and truncated', async () => {
    const { tools } = setup();
    const result = await run(tools.get_report_deliveries);
    expect(result.total_count).toBe(1);
    expect(result.truncated).toBe(false);
  });
});
