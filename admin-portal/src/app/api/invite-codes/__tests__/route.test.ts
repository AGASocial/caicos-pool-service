/**
 * @jest-environment node
 *
 * KAN-290 — expires_in_days: 7 stores ~7-day expires_at (AC-4).
 */
import { NextRequest } from 'next/server';
import { POST } from '../route';

jest.mock('@/lib/supabase-server', () => ({
  createAuthenticatedRouteClient: jest.fn(),
}));
jest.mock('@/lib/seat-management', () => ({
  validateTechnicianInvite: jest.fn().mockResolvedValue({ valid: true }),
}));

import { createAuthenticatedRouteClient } from '@/lib/supabase-server';

const mockCreate = createAuthenticatedRouteClient as jest.Mock;

function makeRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/invite-codes', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('POST /api/invite-codes expiry (KAN-290)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-15T12:00:00.000Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('inserts expires_at ~7 days after now when expires_in_days is 7', async () => {
    let insertedExpiresAt: string | null = null;

    const insertChain = {
      select: jest.fn().mockReturnValue({
        single: jest.fn().mockImplementation(async () => ({
          data: {
            code: 'ABCD1234EFGH',
            role: 'technician',
            expires_at: insertedExpiresAt,
            created_at: '2026-12-15T12:00:00.000Z',
          },
          error: null,
        })),
      }),
    };

    const supabase = {
      from: jest.fn((table: string) => {
        if (table === 'cadenza_profiles') {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                single: jest.fn().mockResolvedValue({
                  data: { company_id: 'co-1', role: 'owner' },
                  error: null,
                }),
              }),
            }),
          };
        }
        return {
          insert: jest.fn((row: { expires_at: string }) => {
            insertedExpiresAt = row.expires_at;
            return insertChain;
          }),
        };
      }),
    };

    mockCreate.mockResolvedValue({ supabase, user: { id: 'user-1' } });

    const res = await POST(makeRequest({ role: 'technician', expires_in_days: 7 }));
    expect(res.status).toBe(200);
    expect(insertedExpiresAt).toBeTruthy();

    const expires = new Date(insertedExpiresAt!);
    const created = new Date('2026-12-15T12:00:00.000Z');
    const days = (expires.getTime() - created.getTime()) / 86400000;
    expect(days).toBeGreaterThanOrEqual(6);
    expect(days).toBeLessThanOrEqual(8);
    expect(expires.toISOString().startsWith('2026-12-2')).toBe(true);
  });
});
