/**
 * @jest-environment node
 *
 * KAN-289 — GET /api/visit-reasons ensures defaults when empty.
 */
import { GET } from '../route';

jest.mock('@/lib/supabase-server', () => ({
  createAuthenticatedRouteClient: jest.fn(),
}));
jest.mock('@/lib/default-visit-reasons', () => ({
  ensureDefaultVisitReasons: jest.fn(),
}));

import { createAuthenticatedRouteClient } from '@/lib/supabase-server';
import { ensureDefaultVisitReasons } from '@/lib/default-visit-reasons';

const mockCreate = createAuthenticatedRouteClient as jest.Mock;
const mockEnsure = ensureDefaultVisitReasons as jest.Mock;

describe('GET /api/visit-reasons', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns 401 when unauthenticated', async () => {
    mockCreate.mockResolvedValue({ supabase: {}, user: null });
    const res = await GET();
    expect(res.status).toBe(401);
  });

  it('returns ensured reasons with short cache when seeded', async () => {
    const supabase = {
      from: jest.fn(() => ({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({
              data: { company_id: 'co-1' },
              error: null,
            }),
          }),
        }),
      })),
    };
    mockCreate.mockResolvedValue({ supabase, user: { id: 'u-1' } });
    mockEnsure.mockResolvedValue({
      reasons: [{ id: '1', slug: 'routine', label: 'Routine service', sort_order: 0 }],
      seeded: true,
    });

    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toMatch(/no-store/);
    const body = await res.json();
    expect(body).toHaveLength(1);
    expect(mockEnsure).toHaveBeenCalledWith(expect.anything(), 'co-1');
  });
});
