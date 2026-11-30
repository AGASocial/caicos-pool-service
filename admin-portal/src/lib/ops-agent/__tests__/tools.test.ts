/**
 * AC-4 (five read-only tools), AC-5 (user JWT client, never the service role),
 * AC-7 (tool-call log), AC-11 (zero writes), AC-10 (company scope, unit level).
 */
jest.mock('@/lib/supabase-server', () => ({ createAuthenticatedRouteClient: jest.fn(), createRouteClient: jest.fn() }));
jest.mock('@/lib/supabase-admin', () => ({
  supabaseAdmin: new Proxy(
    {},
    {
      get() {
        throw new Error('supabaseAdmin must not be used on the ops-agent path');
      },
    },
  ),
}));
jest.mock('@/lib/server-data', () => ({ fetchDashboardServerData: jest.fn() }));

import { fetchDashboardServerData } from '@/lib/server-data';
import {
  IDS,
  makeOpsAgentDb,
  OPS_LOG_TABLES,
  snapshotBusinessData,
  TODAY,
  trackWrites,
} from '@/test-utils/ops-agent-fixtures';
import { createOpsAgentTools, OPS_AGENT_TOOL_NAMES } from '../tools';

const mockDashboard = fetchDashboardServerData as jest.Mock;

function setup(opts: { companyId?: string; role?: string; conversationId?: string | null } = {}) {
  const db = makeOpsAgentDb();
  const { client, writes } = trackWrites(db);
  const companyId = opts.companyId ?? 'co-a';
  const conversationId = opts.conversationId === null ? undefined : (opts.conversationId ?? 'conv-1');
  if (conversationId) {
    db.cadenza_ops_agent_conversations.push({ id: conversationId, company_id: companyId, user_id: IDS.officeA });
  }
  const tools = createOpsAgentTools({
    client,
    companyId,
    userId: companyId === 'co-a' ? IDS.officeA : IDS.officeB,
    role: opts.role ?? 'admin',
    today: TODAY,
    conversationId,
    getMessageId: () => 'msg-1',
  });
  return { db, client, writes, tools };
}

const run = (tool: { execute: (input: never) => Promise<unknown> }, input: unknown = {}) =>
  tool.execute(input as never) as Promise<Record<string, unknown>>;

describe('ops-agent tools', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('AC-4: exposes exactly the five read-only tools (no write tools)', () => {
    const { tools } = setup();
    expect(Object.keys(tools).sort()).toEqual([...OPS_AGENT_TOOL_NAMES].sort());
    expect(OPS_AGENT_TOOL_NAMES).toHaveLength(5);
    for (const name of Object.keys(tools)) expect(name).toMatch(/^get_/);
  });

  it("AC-4: today's jobs lists the company's jobs for the local date", async () => {
    const { tools } = setup();
    const result = await run(tools.get_todays_jobs);
    expect(result.date).toBe(TODAY);
    expect(result.total).toBe(4);
    expect(result.by_status).toEqual({ pending: 1, in_progress: 1, completed: 1, cancelled: 1 });
    expect(JSON.stringify(result)).not.toContain('QA Billing Property B');
  });

  it('AC-4: incomplete visits excludes completed and cancelled; defaults to today', async () => {
    const { tools } = setup();
    const result = await run(tools.get_incomplete_visits);
    expect(result.total).toBe(2);
    const statuses = (result.visits as Array<{ status: string }>).map((v) => v.status).sort();
    expect(statuses).toEqual(['in_progress', 'pending']);
  });

  it('AC-4: incomplete visits accepts a date range', async () => {
    const { tools } = setup();
    // Seeded jobs on 2026-11-27 are pending (company A) and outside today.
    const wide = await run(tools.get_incomplete_visits, { date_from: '2026-11-27', date_to: TODAY });
    expect(wide.total).toBe(4);
    const earlier = await run(tools.get_incomplete_visits, { date_from: '2026-11-20', date_to: '2026-11-20' });
    expect(earlier.total).toBe(0);
  });

  it('AC-4: open issues returns the company queue oldest first with days open', async () => {
    const { tools } = setup();
    const result = await run(tools.get_open_issues);
    expect(result.total).toBe(3);
    const issues = result.issues as Array<{
      days_open: number;
      property: string | null;
      job_id: string;
      href: string;
    }>;
    expect(issues.map((i) => i.days_open)).toEqual([20, 10, 5]);
    expect(issues[0].property).toBe('QA Billing Property 1');
    for (const issue of issues) {
      expect(issue.job_id).toMatch(/\S/);
      expect(issue.href).toBe(`/jobs/${issue.job_id}`);
    }
    expect(JSON.stringify(result)).not.toContain('Other company');
  });

  it('AC-4: open issues min_days filters', async () => {
    const { tools } = setup();
    const result = await run(tools.get_open_issues, { min_days: 14 });
    expect(result.total).toBe(1);
  });

  it('AC-4: report deliveries are scoped to the company and filterable', async () => {
    const { tools } = setup();
    const all = await run(tools.get_report_deliveries);
    const deliveries = all.deliveries as Array<{ property: string; status: string }>;
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0]).toMatchObject({ property: 'QA Billing Property 1', status: 'failed' });
    const sent = await run(tools.get_report_deliveries, { status: 'sent' });
    expect(sent.deliveries).toEqual([]);
  });

  it('AC-4: dashboard summary wraps the shared dashboard helper', async () => {
    mockDashboard.mockResolvedValue({
      stats: { totalJobs: 4, totalRoutes: 1, totalTeamMembers: 3, totalProperties: 2 },
      issueJobs: [],
      pendingJobsToday: [
        {
          scheduled_date: TODAY,
          scheduled_time: null,
          status: 'pending',
          property: { customer_name: 'QA Billing Property 1' },
          technician: { full_name: 'Tech Origin' },
        },
      ],
    });
    const { tools } = setup();
    const result = await run(tools.get_dashboard_summary);
    expect(result.stats).toMatchObject({ totalJobs: 4 });
    expect((result.pending_jobs_today as unknown[]).length).toBe(1);
  });

  it('AC-5: the dashboard helper receives the caller\'s user-scoped client, not the service role', async () => {
    mockDashboard.mockResolvedValue({ stats: {}, issueJobs: [], pendingJobsToday: [] });
    const { tools, client } = setup();
    await run(tools.get_dashboard_summary);
    expect(mockDashboard).toHaveBeenCalledTimes(1);
    expect(mockDashboard.mock.calls[0][0]).toBe(client);
  });

  it('AC-5: every tool works on the user client while supabaseAdmin throws if touched', async () => {
    mockDashboard.mockResolvedValue({ stats: {}, issueJobs: [], pendingJobsToday: [] });
    const { tools } = setup();
    for (const name of OPS_AGENT_TOOL_NAMES) {
      const result = await run(tools[name]);
      expect(result).not.toEqual({ error: expect.stringContaining('could not be loaded') });
    }
  });

  it('AC-10: company B only sees company B data through the same tools', async () => {
    const { tools } = setup({ companyId: 'co-b', conversationId: null });
    const jobs = await run(tools.get_todays_jobs);
    expect(jobs.total).toBe(1);
    expect(JSON.stringify(jobs)).toContain('QA Billing Property B');
    expect(JSON.stringify(jobs)).not.toContain('QA Billing Property 1');
    const issues = await run(tools.get_open_issues);
    expect(JSON.stringify(issues)).not.toContain('Motor hums');
    const deliveries = await run(tools.get_report_deliveries);
    expect(JSON.stringify(deliveries)).not.toContain('customer-a@example.test');
  });

  it('AC-7: logs each tool call with name, arguments, summary and status, linked to the message', async () => {
    const { tools, db } = setup();
    await run(tools.get_incomplete_visits, { date_from: TODAY });
    expect(db.cadenza_ops_agent_tool_calls).toHaveLength(1);
    expect(db.cadenza_ops_agent_tool_calls[0]).toMatchObject({
      conversation_id: 'conv-1',
      message_id: 'msg-1',
      company_id: 'co-a',
      user_id: IDS.officeA,
      tool_name: 'get_incomplete_visits',
      status: 'ok',
      arguments: { date_from: TODAY },
      result_summary: { total: 2 },
    });
  });

  it('AC-7: a failing tool is logged as error and returns a safe message (no throw)', async () => {
    mockDashboard.mockRejectedValue(new Error('boom'));
    const { tools, db } = setup();
    const result = await run(tools.get_dashboard_summary);
    expect(result.error).toEqual(expect.stringContaining('could not be loaded'));
    expect(db.cadenza_ops_agent_tool_calls[0]).toMatchObject({ tool_name: 'get_dashboard_summary', status: 'error' });
  });

  it('AC-11: running every tool performs no writes outside the ops-agent log tables', async () => {
    mockDashboard.mockResolvedValue({ stats: {}, issueJobs: [], pendingJobsToday: [] });
    const { tools, db, writes } = setup();
    const before = snapshotBusinessData(db);
    for (const name of OPS_AGENT_TOOL_NAMES) await run(tools[name]);
    expect(snapshotBusinessData(db)).toBe(before);
    expect(writes.length).toBeGreaterThan(0);
    for (const write of writes) {
      expect(OPS_LOG_TABLES).toContain(write.table);
      expect(write.method).toBe('insert');
    }
  });
});
