/**
 * @jest-environment node
 *
 * AC-1, AC-2, AC-3, AC-6, AC-7, AC-8, AC-11 for POST /api/ops-agent/chat, plus the KAN-217 mention
 * ACs (AC-2, AC-5, AC-6, AC-7, AC-8, AC-9, AC-10 of specs/KAN-217-ops-agent-mentions/spec.md).
 * The real Gateway is never called: `ai` is mocked and asserted not to be reached.
 */
import { NextRequest } from 'next/server';
import { POST } from '../route';
import {
  IDS,
  makeMentionDb,
  MENTION_IDS,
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

  describe('KAN-217 mentions', () => {
    const token = (name: string, id: string) => `@[${name}](user:${id})`;
    const J = MENTION_IDS;

    beforeEach(() => {
      process.env.OPS_AGENT_ENABLED = 'true';
    });

    const userRow = (db: ReturnType<typeof makeMentionDb>) =>
      db.cadenza_ops_agent_messages.find((m) => m.role === 'user')!;
    const instructions = () => mockStreamText.mock.calls[0][0].instructions as string;

    it('AC-5: a valid token is persisted on the user message (database name, role, is_active) and injected into the instructions', async () => {
      const { db } = signIn(IDS.officeA, makeMentionDb());
      const text = `reassign tomorrow's visits to ${token('Client Typed Name', J.juanTech)}`;
      expect((await call({ messages: [userMessage(text)] })).status).toBe(200);

      expect(userRow(db).mentions).toEqual([
        { user_id: J.juanTech, display_name: 'QA Juan Tech', role: 'technician', is_active: true },
      ]);
      // The logged text is normalised to the database name, never the client's.
      expect(userRow(db).content).toBe(`reassign tomorrow's visits to ${token('QA Juan Tech', J.juanTech)}`);
      expect(instructions()).toContain(
        `Verified mentions in the user's latest message (same company only): QA Juan Tech, role=technician, user_id=${J.juanTech}, is_active=true.`,
      );
      expect(instructions()).toContain('You still cannot make changes in Phase A.');
      expect(instructions()).not.toContain('Client Typed Name');
    });

    it('AC-5: the structured mentions array alone is validated and used; client displayName / role are ignored', async () => {
      const { db } = signIn(IDS.officeA, makeMentionDb());
      await call({
        messages: [userMessage('who is this person?')],
        mentions: [{ userId: J.leavingSoon, displayName: 'Spoofed Name', role: 'owner' }],
      });
      expect(userRow(db).mentions).toEqual([
        { user_id: J.leavingSoon, display_name: 'QA Leaving Soon', role: 'technician', is_active: true },
      ]);
      expect(instructions()).toContain('QA Leaving Soon, role=technician');
      expect(instructions()).not.toContain('Spoofed Name');
    });

    it('AC-5 / AC-6: a token and the array for the same person count once; an inactive person keeps is_active=false', async () => {
      const { db } = signIn(IDS.officeA, makeMentionDb());
      await call({
        messages: [userMessage(`status of ${token('x', J.inactiveTech)}?`)],
        mentions: [{ userId: J.inactiveTech }],
      });
      expect(userRow(db).mentions).toEqual([
        { user_id: J.inactiveTech, display_name: 'QA Aaron Inactive', role: 'technician', is_active: false },
      ]);
      expect(instructions()).toContain('is_active=false');
    });

    it('AC-7: two people with the same name keep their own ids, in message order', async () => {
      const { db } = signIn(IDS.officeA, makeMentionDb());
      await call({
        messages: [userMessage(`compare ${token('QA Duplicate Name', J.dupOps)} with ${token('QA Duplicate Name', J.dupTech)}`)],
      });
      expect((userRow(db).mentions as Array<{ user_id: string; role: string }>).map((m) => [m.user_id, m.role])).toEqual([
        [J.dupOps, 'operations'],
        [J.dupTech, 'technician'],
      ]);
    });

    it('AC-2: a forged foreign-company id (token and array) is dropped and never forwarded to the model', async () => {
      const { db } = signIn(IDS.officeA, makeMentionDb());
      await call({
        messages: [userMessage(`reassign to ${token('QA Juan Foreign', J.foreign)}`)],
        mentions: [{ userId: J.foreign, displayName: 'QA Juan Foreign', role: 'technician' }],
      });
      expect(userRow(db).mentions == null).toBe(true);
      expect(JSON.stringify(db.cadenza_ops_agent_messages)).not.toContain(J.foreign);
      expect(instructions()).not.toContain('Verified mentions');
      expect(instructions()).not.toContain(J.foreign);
      // The model-bound history has the forged token turned into plain text.
      expect(JSON.stringify(mockConvert.mock.calls[0][0])).not.toContain(J.foreign);
      expect(JSON.stringify(mockConvert.mock.calls[0][0])).toContain('@QA Juan Foreign');
    });

    it('AC-2: forged ids in earlier history messages are neutralised too', async () => {
      signIn(IDS.officeA, makeMentionDb());
      await call({
        messages: [
          { id: 'u0', role: 'user', parts: [{ type: 'text', text: `earlier ${token('QA Juan Foreign', J.foreign)}` }] },
          { id: 'a0', role: 'assistant', parts: [{ type: 'text', text: `echo ${token('QA Juan Foreign', J.foreign)}` }] },
          userMessage('and now?'),
        ],
      });
      expect(JSON.stringify(mockConvert.mock.calls[0][0])).not.toContain(J.foreign);
    });

    it('AC-5: mixed valid and invalid ids keep the valid ones and drop the rest (no 400)', async () => {
      const { db } = signIn(IDS.officeA, makeMentionDb());
      const res = await call({
        messages: [userMessage(`ask ${token('QA Juan Tech', J.juanTech)} and ${token('Ghost', '00000000-0000-4000-8000-000000000000')}`)],
        mentions: [{ userId: 'not-a-uuid' }, { userId: J.foreign }, { userId: J.juanTech }, 'garbage', null],
      });
      expect(res.status).toBe(200);
      expect((userRow(db).mentions as Array<{ user_id: string }>).map((m) => m.user_id)).toEqual([J.juanTech]);
      expect(instructions()).not.toContain('Ghost');
    });

    it('AC-5: only-invalid mentions drop-and-continue (200) with nothing stored', async () => {
      const { db } = signIn(IDS.officeA, makeMentionDb());
      const res = await call({
        messages: [userMessage('hello')],
        mentions: [{ userId: J.foreign }, { userId: 'nope' }],
      });
      expect(res.status).toBe(200);
      expect(userRow(db).mentions == null).toBe(true);
      expect(instructions()).not.toContain('Verified mentions');
    });

    it('AC-8: a bare typed @Name is never resolved: no mentions stored, no context block, no profile lookup', async () => {
      const db = makeMentionDb();
      const { client } = trackWrites(db);
      const from = jest.spyOn(client, 'from');
      mockAuth.mockResolvedValue({ supabase: client, user: { id: IDS.officeA } });
      await call({ messages: [userMessage('reasigna las visitas de mañana a @QA Juan Tech')] });
      expect(userRow(db).mentions == null).toBe(true);
      expect(instructions()).not.toContain('Verified mentions');
      expect(instructions()).not.toContain(J.juanTech);
      const profileReads = from.mock.calls.filter(([table]) => table === 'cadenza_profiles').length;
      // Only the access gate reads the caller's own profile.
      expect(profileReads).toBe(1);
    });

    it('AC-8: a mention array with no valid ids and a bare @Name stores an empty result', async () => {
      const { db } = signIn(IDS.officeA, makeMentionDb());
      await call({ messages: [userMessage('ask @QA Juan Tech')], mentions: [] });
      expect(userRow(db).mentions == null).toBe(true);
    });

    it('AC-9 / Phase A: mentioning someone writes only the ops-agent log tables and changes no business data', async () => {
      const db = makeMentionDb();
      const { writes } = signIn(IDS.officeA, db);
      const before = snapshotBusinessData(db);
      await call({ messages: [userMessage(`move jobs to ${token('QA Juan Tech', J.juanTech)}`)], mentions: [{ userId: J.juanTech }] });
      expect(snapshotBusinessData(db)).toBe(before);
      for (const write of writes) expect(OPS_LOG_TABLES).toContain(write.table);
      expect(Object.keys(mockStreamText.mock.calls[0][0].tools).sort()).toEqual([
        'get_dashboard_summary',
        'get_incomplete_visits',
        'get_open_issues',
        'get_report_deliveries',
        'get_todays_jobs',
      ]);
    });

    it('still gates mentions: flag off, technician and cap reached never reach the model', async () => {
      const body = {
        messages: [userMessage(`hi ${token('QA Juan Tech', J.juanTech)}`)],
        mentions: [{ userId: J.juanTech }],
      };
      delete process.env.OPS_AGENT_ENABLED;
      signIn(IDS.officeA, makeMentionDb());
      expect((await call(body)).status).toBe(403);
      process.env.OPS_AGENT_ENABLED = 'true';
      signIn(IDS.techLate, makeMentionDb());
      expect((await call(body)).status).toBe(403);

      const db = makeMentionDb();
      db.cadenza_ops_agent_messages.push({ id: 'spent', company_id: 'co-a', cost_usd: 5, created_at: new Date().toISOString() });
      signIn(IDS.officeA, db);
      const capped = await call(body);
      expect(capped.status).toBe(429);
      expect(mockStreamText).not.toHaveBeenCalled();
    });

    it('the fake provider path validates mentions too', async () => {
      process.env.OPS_AGENT_FAKE_PROVIDER = '1';
      const { db } = signIn(IDS.officeA, makeMentionDb());
      await call({ messages: [userMessage(`jobs for ${token('QA Juan Tech', J.juanTech)}`)] });
      expect(userRow(db).mentions).toHaveLength(1);
    });
  });
});
