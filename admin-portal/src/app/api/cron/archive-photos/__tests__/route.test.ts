/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET, POST } from '../route';

const mockFrom = jest.fn();
const mockStorageFrom = jest.fn();
jest.mock('@/lib/supabase-admin', () => ({
  supabaseAdmin: {
    from: (...args: unknown[]) => mockFrom(...args),
    storage: { from: (...args: unknown[]) => mockStorageFrom(...args) },
  },
}));

function call(handler: typeof GET, authorization?: string, query = '') {
  return handler(
    new NextRequest(`http://localhost/api/cron/archive-photos${query}`, {
      method: handler === POST ? 'POST' : 'GET',
      headers: authorization ? { authorization } : {},
    }),
  );
}

describe('/api/cron/archive-photos', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    mockFrom.mockReset();
    mockStorageFrom.mockReset();
    process.env = {
      ...originalEnv,
      CRON_SECRET: 'cron-test-secret',
      R2_ENDPOINT: 'http://127.0.0.1:9',
      R2_ACCESS_KEY_ID: 'test-key',
      R2_SECRET_ACCESS_KEY: 'test-secret',
      R2_BUCKET_NAME: 'test-bucket',
      PHOTO_ARCHIVE_COMPANY_ALLOWLIST: '11111111-1111-4111-8111-111111111111',
    };
    delete process.env.PHOTO_ARCHIVE_ENABLED;
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it.each([GET, POST])('returns 401 without an Authorization header (%#)', async (handler) => {
    const res = await call(handler);
    expect(res.status).toBe(401);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('returns 401 for a wrong secret, a wrong scheme and the raw secret', async () => {
    expect((await call(GET, 'Bearer nope')).status).toBe(401);
    expect((await call(GET, 'Basic cron-test-secret')).status).toBe(401);
    expect((await call(POST, 'cron-test-secret')).status).toBe(401);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('returns 401 when CRON_SECRET is not configured, even for "Bearer undefined"', async () => {
    delete process.env.CRON_SECRET;
    expect((await call(GET, 'Bearer undefined')).status).toBe(401);
    expect((await call(POST, 'Bearer ')).status).toBe(401);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it.each([GET, POST])('AC-1: authorized + flag unset → 200 disabled, nothing read or written, even with R2 keys (%#)', async (handler) => {
    const res = await call(handler, 'Bearer cron-test-secret');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = await res.json();
    expect(body).toMatchObject({ enabled: false, reason: 'disabled', archived: 0, dry_run: false });
    expect(mockFrom).not.toHaveBeenCalled();
    expect(mockStorageFrom).not.toHaveBeenCalled();
    expect(JSON.stringify(body)).not.toContain('test-secret');
  });

  it('flag false + dry_run=1 is still disabled and reports dry_run', async () => {
    process.env.PHOTO_ARCHIVE_ENABLED = 'false';
    const res = await call(GET, 'Bearer cron-test-secret', '?dry_run=1');
    expect(await res.json()).toMatchObject({ enabled: false, reason: 'disabled', dry_run: true });
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('flag on without R2 keys → 200 r2_not_configured, nothing read', async () => {
    process.env.PHOTO_ARCHIVE_ENABLED = 'true';
    delete process.env.R2_SECRET_ACCESS_KEY;
    const res = await call(POST, 'Bearer cron-test-secret');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ enabled: false, reason: 'r2_not_configured' });
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('a failure listing companies returns a generic 500', async () => {
    process.env.PHOTO_ARCHIVE_ENABLED = 'true';
    process.env.PHOTO_ARCHIVE_COMPANY_ALLOWLIST = '';
    process.env.PHOTO_ARCHIVE_ALL_COMPANIES = 'true';
    mockFrom.mockImplementation(() => {
      throw new Error('secret detail');
    });
    const res = await call(GET, 'Bearer cron-test-secret');
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain('secret detail');
  });
});
