/**
 * @jest-environment node
 *
 * GET /api/ops-agent/status: 401 without auth, enabled only for office roles with the flag on,
 * never calls the model.
 */
import { GET } from '../route';
import { IDS, makeOpsAgentDb, trackWrites } from '@/test-utils/ops-agent-fixtures';

jest.mock('@/lib/supabase-server', () => ({ createAuthenticatedRouteClient: jest.fn(), createRouteClient: jest.fn() }));
const mockAi = jest.fn();
jest.mock('ai', () => new Proxy({}, { get: () => mockAi }));

import { createAuthenticatedRouteClient } from '@/lib/supabase-server';

const mockAuth = createAuthenticatedRouteClient as jest.Mock;

function signIn(userId: string, db = makeOpsAgentDb(), opts: Parameters<typeof trackWrites>[1] = {}) {
  const { client, writes } = trackWrites(db, opts);
  mockAuth.mockResolvedValue({ supabase: client, user: { id: userId } });
  return writes;
}

describe('GET /api/ops-agent/status', () => {
  const saved = process.env.OPS_AGENT_ENABLED;
  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.OPS_AGENT_ENABLED;
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterAll(() => {
    if (saved === undefined) delete process.env.OPS_AGENT_ENABLED;
    else process.env.OPS_AGENT_ENABLED = saved;
  });

  it('401 without auth', async () => {
    mockAuth.mockResolvedValue({ supabase: {}, user: null });
    expect((await GET()).status).toBe(401);
  });

  it('AC-3: enabled false when the flag is off', async () => {
    signIn(IDS.officeA);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ enabled: false });
  });

  it('AC-1: enabled false for a technician even with the flag on', async () => {
    process.env.OPS_AGENT_ENABLED = 'true';
    signIn(IDS.techLate);
    expect(await (await GET()).json()).toEqual({ enabled: false });
  });

  it('enabled true for an office user with the flag on, and reports capReached', async () => {
    process.env.OPS_AGENT_ENABLED = 'true';
    signIn(IDS.officeA);
    expect(await (await GET()).json()).toEqual({ enabled: true, capReached: false });

    const db = makeOpsAgentDb();
    db.cadenza_ops_agent_messages.push({
      id: 'spent',
      company_id: 'co-a',
      cost_usd: 5,
      created_at: new Date().toISOString(),
    });
    const writes = signIn(IDS.officeA, db);
    expect(await (await GET()).json()).toEqual({ enabled: true, capReached: true });
    expect(writes).toEqual([]);
  });

  it('hides the entry point while the schema is pending', async () => {
    process.env.OPS_AGENT_ENABLED = 'true';
    signIn(IDS.officeA, makeOpsAgentDb(), { missingColumns: ['ops_agent_monthly_cap_usd'] });
    expect(await (await GET()).json()).toEqual({ enabled: false });
  });

  it('never calls the model', async () => {
    process.env.OPS_AGENT_ENABLED = 'true';
    signIn(IDS.officeA);
    await GET();
    expect(mockAi).not.toHaveBeenCalled();
  });
});
