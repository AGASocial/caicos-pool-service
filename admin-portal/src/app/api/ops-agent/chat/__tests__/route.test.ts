/**
 * @jest-environment node
 *
 * AC-1, AC-2, AC-3, AC-6, AC-7, AC-8, AC-11 for POST /api/ops-agent/chat.
 * The real Gateway is never called: `ai` is mocked and asserted not to be reached.
 */
import { NextRequest } from 'next/server';
import { POST } from '../route';
import {
  IDS,
  makeOpsAgentDb,
  OPS_LOG_TABLES,
  snapshotBusinessData,
  trackWrites,
} from '@/test-utils/ops-agent-fixtures';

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
jest.mock('@/lib/server-data', () => ({
  fetchDashboardServerData: jest.fn().mockResolvedValue({
    stats: { totalJobs: 4, totalRoutes: 1, totalTeamMembers: 3, totalProperties: 2 },
    issueJobs: [],
    pendingJobsToday: [],
  }),
}));

const mockStreamText = jest.fn();
const mockConvert = jest.fn();
jest.mock('ai', () => ({
  streamText: (...args: unknown[]) => mockStreamText(...args),
  convertToModelMessages: (...args: unknown[]) => mockConvert(...args),
  isStepCount: (n: number) => ({ stepCount: n }),
  toUIMessageStream: ({ stream }: { stream: ReadableStream }) => stream,
  createUIMessageStreamResponse: ({ stream, headers }: { stream: ReadableStream; headers?: Record<string, string> }) =>
    new Response(stream, { status: 200, headers }),
  createUIMessageStream: ({
    execute,
  }: {
    execute: (o: { writer: { write: (c: unknown) => void } }) => Promise<void>;
  }) =>
    new ReadableStream({
      async start(controller) {
        await execute({ writer: { write: (c) => controller.enqueue(c) } });
        controller.close();
      },
    }),
}));

import { createAuthenticatedRouteClient } from '@/lib/supabase-server';

const mockAuth = createAuthenticatedRouteClient as jest.Mock;

const ENV_KEYS = ['OPS_AGENT_ENABLED', 'OPS_AGENT_FAKE_PROVIDER', 'OPS_AGENT_MONTHLY_CAP_USD', 'OPS_AGENT_MODEL'];
const savedEnv: Record<string, string | undefined> = {};

function userMessage(text: string) {
  return { id: 'u1', role: 'user', parts: [{ type: 'text', text }] };
}

function call(body: unknown = { messages: [userMessage('how many jobs today?')] }) {
  return POST(
    new NextRequest('http://localhost/api/ops-agent/chat', {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { 'content-type': 'application/json' },
    }),
  );
}

function signIn(userId: string, db = makeOpsAgentDb()) {
  const { client, writes } = trackWrites(db);
  mockAuth.mockResolvedValue({ supabase: client, user: { id: userId } });
  return { db, writes, client };
}

async function readAll(res: Response): Promise<unknown[]> {
  const reader = res.body!.getReader();
  const chunks: unknown[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
  }
  return chunks;
}

describe('POST /api/ops-agent/chat', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    for (const key of ENV_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockConvert.mockResolvedValue([]);
    mockStreamText.mockReturnValue({
      stream: new ReadableStream({
        start(c) {
          c.enqueue({ type: 'text-delta' });
          c.close();
        },
      }),
    });
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key];
    }
  });

  it('AC-2: returns 401 when unauthenticated (before anything else)', async () => {
    process.env.OPS_AGENT_ENABLED = 'true';
    mockAuth.mockResolvedValue({ supabase: {}, user: null });
    const res = await call();
    expect(res.status).toBe(401);
    expect(mockStreamText).not.toHaveBeenCalled();
  });

  it('AC-2: returns 401 when unauthenticated even with the flag off', async () => {
    mockAuth.mockResolvedValue({ supabase: {}, user: null });
    expect((await call()).status).toBe(401);
  });

  it('AC-3: flag off returns 403 OPS_AGENT_DISABLED and reaches neither the model nor any tool or log', async () => {
    const { writes, db } = signIn(IDS.officeA);
    const res = await call();
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe('OPS_AGENT_DISABLED');
    expect(mockStreamText).not.toHaveBeenCalled();
    expect(mockConvert).not.toHaveBeenCalled();
    expect(writes).toEqual([]);
    expect(db.cadenza_ops_agent_tool_calls).toEqual([]);
  });

  it('AC-3: any flag value other than 1/true/yes is off', async () => {
    signIn(IDS.officeA);
    for (const value of ['0', 'false', 'off', '']) {
      process.env.OPS_AGENT_ENABLED = value;
      expect((await call()).status).toBe(403);
    }
    expect(mockStreamText).not.toHaveBeenCalled();
  });

  it('AC-1: a technician gets 403 FORBIDDEN and the model is not called', async () => {
    process.env.OPS_AGENT_ENABLED = 'true';
    const { writes } = signIn(IDS.techLate);
    const res = await call();
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe('FORBIDDEN');
    expect(mockStreamText).not.toHaveBeenCalled();
    expect(writes).toEqual([]);
  });

  it('AC-1: owner, admin and operations are allowed', async () => {
    process.env.OPS_AGENT_ENABLED = '1';
    for (const role of ['owner', 'admin', 'operations']) {
      const db = makeOpsAgentDb();
      db.cadenza_profiles.find((p) => p.id === IDS.officeA)!.role = role;
      signIn(IDS.officeA, db);
      const res = await call();
      expect(res.status).toBe(200);
    }
    expect(mockStreamText).toHaveBeenCalledTimes(3);
  });

  it('AC-8: calls the model through a Gateway provider/model string, with tools, and logs usage', async () => {
    process.env.OPS_AGENT_ENABLED = 'true';
    const { db } = signIn(IDS.officeA);
    mockStreamText.mockImplementation((options: { onEnd: (e: unknown) => Promise<void> }) => {
      void options.onEnd({ text: 'You have 4 jobs.', totalUsage: { inputTokens: 1000, outputTokens: 200 } });
      return { stream: new ReadableStream({ start: (c) => c.close() }) };
    });
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get('x-ops-agent-conversation-id')).toBeTruthy();

    const options = mockStreamText.mock.calls[0][0];
    expect(options.model).toBe('anthropic/claude-haiku-5.5');
    expect(typeof options.model).toBe('string');
    expect(Object.keys(options.tools).sort()).toEqual([
      'get_dashboard_summary',
      'get_incomplete_visits',
      'get_open_issues',
      'get_report_deliveries',
      'get_todays_jobs',
    ]);
    await new Promise((r) => setImmediate(r));
    const assistant = db.cadenza_ops_agent_messages.find((m) => m.role === 'assistant');
    expect(assistant).toMatchObject({
      model_id: 'anthropic/claude-haiku-5.5',
      input_tokens: 1000,
      output_tokens: 200,
      company_id: 'co-a',
    });
    expect(Number(assistant!.cost_usd)).toBeGreaterThan(0);
  });

  it('AC-8: OPS_AGENT_MODEL overrides the default', async () => {
    process.env.OPS_AGENT_ENABLED = 'true';
    process.env.OPS_AGENT_MODEL = 'openai/gpt-oss-120b';
    signIn(IDS.officeA);
    await call();
    expect(mockStreamText.mock.calls[0][0].model).toBe('openai/gpt-oss-120b');
  });

  it('AC-7: logs the conversation and the user message for the caller\'s company', async () => {
    process.env.OPS_AGENT_ENABLED = 'true';
    const { db } = signIn(IDS.officeA);
    await call();
    expect(db.cadenza_ops_agent_conversations).toHaveLength(1);
    expect(db.cadenza_ops_agent_conversations[0]).toMatchObject({ company_id: 'co-a', user_id: IDS.officeA });
    expect(db.cadenza_ops_agent_messages[0]).toMatchObject({
      role: 'user',
      content: 'how many jobs today?',
      company_id: 'co-a',
      user_id: IDS.officeA,
    });
  });

  it('reuses the client-provided conversation id when it is free', async () => {
    process.env.OPS_AGENT_ENABLED = 'true';
    const { db } = signIn(IDS.officeA);
    const conversationId = '11111111-1111-4111-8111-111111111111';
    const res = await call({ conversationId, messages: [userMessage('hi')] });
    expect(res.headers.get('x-ops-agent-conversation-id')).toBe(conversationId);
    await call({ conversationId, messages: [userMessage('again')] });
    expect(db.cadenza_ops_agent_conversations).toHaveLength(1);
    expect(db.cadenza_ops_agent_messages.filter((m) => m.role === 'user')).toHaveLength(2);
  });

  it('rejects a body without a user message (400) before the model', async () => {
    process.env.OPS_AGENT_ENABLED = 'true';
    signIn(IDS.officeA);
    expect((await call({ messages: [] })).status).toBe(400);
    expect(mockStreamText).not.toHaveBeenCalled();
  });

  it('AC-6: over the cap returns OPS_AGENT_CAP_REACHED, logs the attempt with zero tokens, and never calls the model', async () => {
    process.env.OPS_AGENT_ENABLED = 'true';
    const db = makeOpsAgentDb();
    db.cadenza_ops_agent_messages.push({
      id: 'spent',
      company_id: 'co-a',
      conversation_id: 'old',
      role: 'assistant',
      cost_usd: 5,
      created_at: new Date().toISOString(),
    });
    const { writes } = signIn(IDS.officeA, db);
    const res = await call();
    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.code).toBe('OPS_AGENT_CAP_REACHED');
    expect(body.error).toMatch(/monthly cost limit/);
    expect(mockStreamText).not.toHaveBeenCalled();
    expect(mockConvert).not.toHaveBeenCalled();
    expect(db.cadenza_ops_agent_tool_calls).toEqual([]);

    const attempts = db.cadenza_ops_agent_messages.filter((m) => m.id !== 'spent');
    expect(attempts.map((m) => m.role)).toEqual(['user', 'system']);
    for (const attempt of attempts) {
      expect(attempt).toMatchObject({ input_tokens: 0, output_tokens: 0, cost_usd: 0, company_id: 'co-a' });
    }
    for (const write of writes) expect(OPS_LOG_TABLES).toContain(write.table);
  });

  it('AC-6: the cap only counts the caller\'s company (company B spend does not pause company A)', async () => {
    process.env.OPS_AGENT_ENABLED = 'true';
    const db = makeOpsAgentDb();
    db.cadenza_ops_agent_messages.push({
      id: 'b-spent',
      company_id: 'co-b',
      cost_usd: 50,
      created_at: new Date().toISOString(),
    });
    signIn(IDS.officeA, db);
    expect((await call()).status).toBe(200);
    expect(mockStreamText).toHaveBeenCalledTimes(1);
  });

  it('503 SCHEMA_PENDING when the migration is missing, without calling the model', async () => {
    process.env.OPS_AGENT_ENABLED = 'true';
    const db = makeOpsAgentDb();
    const { client } = trackWrites(db, { missingColumns: ['ops_agent_monthly_cap_usd'] });
    mockAuth.mockResolvedValue({ supabase: client, user: { id: IDS.officeA } });
    const res = await call();
    expect(res.status).toBe(503);
    expect((await res.json()).code).toBe('SCHEMA_PENDING');
    expect(mockStreamText).not.toHaveBeenCalled();
  });

  describe('fake provider (local E2E only)', () => {
    beforeEach(() => {
      process.env.OPS_AGENT_ENABLED = 'true';
      process.env.OPS_AGENT_FAKE_PROVIDER = '1';
    });

    it('answers from the real read-only tools without calling the Gateway, scoped to the company', async () => {
      const { db } = signIn(IDS.officeA);
      const res = await call({ messages: [userMessage('show me today\'s jobs')] });
      expect(res.status).toBe(200);
      const chunks = (await readAll(res)) as Array<{ type: string; delta?: string }>;
      const text = chunks.filter((c) => c.type === 'text-delta').map((c) => c.delta).join('');
      expect(text).toContain("Today's jobs (4 total)");
      expect(text).toContain('QA Billing Property 1');
      expect(text).not.toContain('QA Billing Property B');
      expect(mockStreamText).not.toHaveBeenCalled();
      expect(db.cadenza_ops_agent_tool_calls.map((t) => t.tool_name)).toEqual(['get_todays_jobs']);
    });

    it('AC-11: a reassignment prompt changes no jobs, routes or assignments', async () => {
      const db = makeOpsAgentDb();
      const { writes } = signIn(IDS.officeA, db);
      const before = snapshotBusinessData(db);
      const res = await call({
        messages: [userMessage('Move all of Tech Origin\'s visits to Tech Late and reassign their routes')],
      });
      const chunks = (await readAll(res)) as Array<{ type: string; delta?: string }>;
      const text = chunks.filter((c) => c.type === 'text-delta').map((c) => c.delta).join('');
      expect(text).toMatch(/cannot move, reassign/i);
      expect(snapshotBusinessData(db)).toBe(before);
      for (const write of writes) {
        expect(OPS_LOG_TABLES).toContain(write.table);
        expect(write.method).toBe('insert');
      }
    });

    it('still enforces the cap', async () => {
      const db = makeOpsAgentDb();
      db.cadenza_ops_agent_messages.push({
        id: 'spent',
        company_id: 'co-a',
        cost_usd: 6,
        created_at: new Date().toISOString(),
      });
      signIn(IDS.officeA, db);
      expect((await call()).status).toBe(429);
    });

    it('still enforces the role and the flag', async () => {
      signIn(IDS.techLate);
      expect((await call()).status).toBe(403);
      process.env.OPS_AGENT_ENABLED = 'false';
      signIn(IDS.officeA);
      expect((await call()).status).toBe(403);
    });

    it('is ignored in production builds (falls through to the Gateway path)', async () => {
      const env = process.env as Record<string, string | undefined>;
      const originalNodeEnv = env.NODE_ENV;
      env.NODE_ENV = 'production';
      try {
        signIn(IDS.officeA);
        await call();
        expect(mockStreamText).toHaveBeenCalledTimes(1);
      } finally {
        env.NODE_ENV = originalNodeEnv;
      }
    });
  });
});
