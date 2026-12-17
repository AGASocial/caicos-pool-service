/**
 * @jest-environment node
 */

const selectLimit = jest.fn();
const fromMock = jest.fn(() => ({ select: () => ({ limit: selectLimit }) }));

jest.mock('@supabase/supabase-js', () => ({
  createClient: jest.fn(() => ({ from: fromMock })),
}));

describe('GET /api/health (AC-12)', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    selectLimit.mockReset();
    fromMock.mockClear();
    process.env = {
      ...originalEnv,
      NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
      VERCEL_GIT_COMMIT_SHA: 'abc123',
    };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('returns 200 when DB probe succeeds', async () => {
    selectLimit.mockResolvedValue({ data: [{ id: '1' }], error: null });
    const { GET } = await import('../route');
    const res = await GET();
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      ok: true,
      db: 'up',
      release: 'abc123',
    });
  });

  it('returns 503 when DB probe times out / fails hard', async () => {
    selectLimit.mockResolvedValue({
      data: null,
      error: { message: 'fetch failed' },
    });
    const { GET } = await import('../route');
    const res = await GET();
    expect(res.status).toBe(503);
    await expect(res.json()).resolves.toEqual({
      ok: false,
      db: 'down',
      release: 'abc123',
    });
  });
});
