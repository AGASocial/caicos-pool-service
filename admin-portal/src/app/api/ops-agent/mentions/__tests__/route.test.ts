/**
 * @jest-environment node
 *
 * KAN-217 GET /api/ops-agent/mentions: AC-1, AC-2, AC-6, AC-7, AC-9, AC-10.
 * Only the caller's user-scoped client is used; the service role and the model are never touched.
 */
import { NextRequest } from 'next/server';
import { GET } from '../route';
import { IDS, makeMentionDb, MENTION_IDS, trackWrites } from '@/test-utils/ops-agent-fixtures';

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
const mockAi = jest.fn();
jest.mock('ai', () => new Proxy({}, { get: () => mockAi }));

import { createAuthenticatedRouteClient } from '@/lib/supabase-server';

const mockAuth = createAuthenticatedRouteClient as jest.Mock;

function call(q?: string) {
  const url = new URL('http://localhost/api/ops-agent/mentions');
  if (q !== undefined) url.searchParams.set('q', q);
  return GET(new NextRequest(url));
}

function signIn(userId: string, db = makeMentionDb()) {
  const { client, writes } = trackWrites(db);
  mockAuth.mockResolvedValue({ supabase: client, user: { id: userId } });
  return { db, writes };
}

type Row = {
  userId: string;
  displayName: string;
  role: string;
  isActive: boolean;
  avatarUrl: string | null;
  scheduledDeactivationAt: string | null;
};

async function rows(res: Response): Promise<Row[]> {
  return (await res.json()).data as Row[];
}

describe('GET /api/ops-agent/mentions', () => {
  const saved = process.env.OPS_AGENT_ENABLED;
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.OPS_AGENT_ENABLED = 'true';
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterAll(() => {
    if (saved === undefined) delete process.env.OPS_AGENT_ENABLED;
    else process.env.OPS_AGENT_ENABLED = saved;
  });

  describe('AC-10: access gate', () => {
    it('401 when unauthenticated (even with the flag off)', async () => {
      mockAuth.mockResolvedValue({ supabase: {}, user: null });
      expect((await call()).status).toBe(401);
      delete process.env.OPS_AGENT_ENABLED;
      expect((await call()).status).toBe(401);
    });

    it('403 OPS_AGENT_DISABLED when the flag is off', async () => {
      delete process.env.OPS_AGENT_ENABLED;
      signIn(IDS.officeA);
      const res = await call();
      expect(res.status).toBe(403);
      expect((await res.json()).code).toBe('OPS_AGENT_DISABLED');
    });

    it('403 FORBIDDEN for a technician', async () => {
      signIn(IDS.techLate);
      const res = await call();
      expect(res.status).toBe(403);
      expect((await res.json()).code).toBe('FORBIDDEN');
    });

    it('owner, admin and operations are allowed', async () => {
      for (const role of ['owner', 'admin', 'operations']) {
        const db = makeMentionDb();
        db.cadenza_profiles.find((p) => p.id === IDS.officeA)!.role = role;
        signIn(IDS.officeA, db);
        expect((await call()).status).toBe(200);
      }
    });

    it('is not blocked by the monthly cap and never calls the model', async () => {
      const db = makeMentionDb();
      db.cadenza_ops_agent_messages.push({
        id: 'spent',
        company_id: 'co-a',
        cost_usd: 50,
        created_at: new Date().toISOString(),
      });
      signIn(IDS.officeA, db);
      expect((await call()).status).toBe(200);
      expect(mockAi).not.toHaveBeenCalled();
    });
  });

  describe('AC-2: company isolation', () => {
    it("company A never receives company B's profiles (with or without a query)", async () => {
      signIn(IDS.officeA);
      for (const q of [undefined, 'juan', 'foreign', 'QA']) {
        const list = await rows(await call(q));
        expect(list.map((r) => r.userId)).not.toContain(MENTION_IDS.foreign);
        expect(list.map((r) => r.displayName)).not.toContain('QA Juan Foreign');
      }
    });

    it("company B sees only its own people, never company A's", async () => {
      signIn(IDS.officeB);
      const list = await rows(await call());
      expect(list.map((r) => r.userId).sort()).toEqual([IDS.officeB, MENTION_IDS.foreign].sort());
    });

    it('queries only cadenza_profiles with an explicit company_id filter, using the caller client', async () => {
      const db = makeMentionDb();
      const { client } = trackWrites(db);
      const from = jest.spyOn(client, 'from');
      mockAuth.mockResolvedValue({ supabase: client, user: { id: IDS.officeA } });
      await call('juan');
      expect(new Set(from.mock.calls.map(([table]) => table))).toEqual(new Set(['cadenza_profiles']));
    });
  });

  describe('AC-1 / AC-2: search', () => {
    it('plain @ lists the first page of the company, capped at 8', async () => {
      const db = makeMentionDb();
      for (let i = 0; i < 12; i += 1) {
        db.cadenza_profiles.push({
          id: `aaaaaaaa-0000-4000-8000-0000000000${String(i).padStart(2, '0')}`,
          company_id: 'co-a',
          role: 'technician',
          full_name: `QA Extra ${String(i).padStart(2, '0')}`,
          is_active: true,
        });
      }
      signIn(IDS.officeA, db);
      expect(await rows(await call())).toHaveLength(8);
    });

    it('filters by case-insensitive substring on full_name', async () => {
      signIn(IDS.officeA);
      expect((await rows(await call('juan'))).map((r) => r.displayName)).toEqual(['QA Juan Tech']);
      expect((await rows(await call('JUAN T'))).map((r) => r.userId)).toEqual([MENTION_IDS.juanTech]);
      expect((await rows(await call('  uan  '))).map((r) => r.userId)).toEqual([MENTION_IDS.juanTech]);
      expect(await rows(await call('nobody-matches'))).toEqual([]);
    });

    it('treats LIKE wildcards in the query as literal text', async () => {
      signIn(IDS.officeA);
      expect(await rows(await call('%'))).toEqual([]);
      expect(await rows(await call('_'))).toEqual([]);
    });

    it('caps the query length', async () => {
      signIn(IDS.officeA);
      const res = await call('x'.repeat(500));
      expect(res.status).toBe(200);
      expect(await rows(res)).toEqual([]);
    });
  });

  describe('AC-6: inactive people', () => {
    it('lists inactive profiles last with isActive false; a future scheduled deactivation is still active', async () => {
      signIn(IDS.officeA);
      const list = await rows(await call('QA'));
      const inactive = list.find((r) => r.userId === MENTION_IDS.inactiveTech)!;
      expect(inactive.isActive).toBe(false);
      expect(list[list.length - 1].userId).toBe(MENTION_IDS.inactiveTech);
      const firstInactive = list.findIndex((r) => !r.isActive);
      expect(list.slice(firstInactive).every((r) => !r.isActive)).toBe(true);

      const leaving = list.find((r) => r.userId === MENTION_IDS.leavingSoon)!;
      expect(leaving.isActive).toBe(true);
      expect(leaving.scheduledDeactivationAt).toEqual(expect.any(String));
    });
  });

  describe('AC-7: duplicate names', () => {
    it('returns both rows with distinct ids, distinguished by role', async () => {
      signIn(IDS.officeA);
      const list = (await rows(await call('duplicate'))).filter((r) => r.displayName === 'QA Duplicate Name');
      expect(list).toHaveLength(2);
      expect(new Set(list.map((r) => r.userId)).size).toBe(2);
      expect(list.map((r) => r.role).sort()).toEqual(['operations', 'technician']);
    });
  });

  describe('response shape and privacy', () => {
    it('returns exactly the documented fields and never email or phone', async () => {
      signIn(IDS.officeA);
      const res = await call('juan');
      expect(res.headers.get('cache-control')).toBe('no-store');
      const body = await res.json();
      expect(body).toEqual({
        data: [
          {
            userId: MENTION_IDS.juanTech,
            displayName: 'QA Juan Tech',
            role: 'technician',
            isActive: true,
            avatarUrl: 'https://example.test/a.jpg',
            scheduledDeactivationAt: null,
          },
        ],
      });
      expect(JSON.stringify(body)).not.toMatch(/phone|email|555/i);
    });

    it('is read-only: no table is written', async () => {
      const { writes } = signIn(IDS.officeA);
      await call('juan');
      expect(writes).toEqual([]);
    });

    it('500 with a generic message when the lookup fails', async () => {
      const db = makeMentionDb();
      const { client } = trackWrites(db, { missingColumns: ['scheduled_deactivation_at'] });
      mockAuth.mockResolvedValue({ supabase: client, user: { id: IDS.officeA } });
      // The access gate reads id/company_id/role only; the list select hits the missing column.
      const res = await call();
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: 'Could not load teammates.' });
    });
  });
});
