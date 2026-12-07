/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET } from '../route';

const CO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

type Photo = Record<string, unknown> | null;
let mockUser: { id: string } | null = { id: 'user-1' };
let mockProfile: Record<string, unknown> | null = { company_id: CO };
let mockPhoto: Photo = null;
const mockCreateSignedUrl = jest.fn();

jest.mock('@/lib/voice-notes/auth', () => ({
  createVoiceNotesRouteClient: jest.fn(async () => ({
    user: mockUser,
    supabase: {
      from: (table: string) => {
        const builder = {
          select: () => builder,
          eq: () => builder,
          maybeSingle: async () => ({ data: table === 'cadenza_profiles' ? mockProfile : mockPhoto, error: null }),
        };
        return builder;
      },
      storage: { from: () => ({ createSignedUrl: mockCreateSignedUrl }) },
    },
  })),
}));

function call(id = 'p1') {
  return GET(new NextRequest(`http://localhost/api/photos/${id}`), { params: Promise.resolve({ id }) });
}

describe('GET /api/photos/[id]', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    mockUser = { id: 'user-1' };
    mockProfile = { company_id: CO };
    mockPhoto = null;
    mockCreateSignedUrl.mockReset();
    process.env = {
      ...originalEnv,
      R2_ENDPOINT: 'http://127.0.0.1:9100',
      R2_ACCESS_KEY_ID: 'test-key',
      R2_SECRET_ACCESS_KEY: 'test-secret',
      R2_BUCKET_NAME: 'test-bucket',
    };
    delete process.env.PHOTO_ARCHIVE_ENABLED;
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('AC-5: 401 when unauthenticated', async () => {
    mockUser = null;
    const res = await call();
    expect(res.status).toBe(401);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('404 for a missing or soft-deleted photo', async () => {
    expect((await call()).status).toBe(404);
    mockPhoto = { id: 'p1', company_id: CO, storage_tier: 'hot', storage_path: `${CO}/a.jpg`, is_deleted: true };
    expect((await call()).status).toBe(404);
  });

  it('AC-5: 403 for another company\'s photo (no URL issued)', async () => {
    mockPhoto = { id: 'p1', company_id: OTHER, storage_tier: 'archive', archive_key: `${OTHER}/2026/p1.jpg`, is_deleted: false };
    const res = await call();
    expect(res.status).toBe(403);
    expect(await res.json()).not.toHaveProperty('url');
  });

  it('403 when the archive key is outside the company prefix', async () => {
    mockPhoto = { id: 'p1', company_id: CO, storage_tier: 'archive', archive_key: `${OTHER}/2026/p1.jpg`, is_deleted: false };
    expect((await call()).status).toBe(403);
  });

  it('hot photo → 1-hour report-photos signed URL', async () => {
    mockPhoto = { id: 'p1', company_id: CO, storage_tier: 'hot', storage_path: `${CO}/a.jpg`, is_deleted: false };
    mockCreateSignedUrl.mockResolvedValue({ data: { signedUrl: 'https://hot.test/a' }, error: null });
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ url: 'https://hot.test/a', storage_tier: 'hot', expires_in: 3600 });
    expect(mockCreateSignedUrl).toHaveBeenCalledWith(`${CO}/a.jpg`, 3600);
  });

  it('AC-4: archived photo → presigned R2 URL for that key, even with the archive flag off', async () => {
    mockPhoto = { id: 'p1', company_id: CO, storage_tier: 'archive', storage_path: `${CO}/old.jpg`, archive_key: `${CO}/2026/p1.jpg`, is_deleted: false };
    const res = await call();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ storage_tier: 'archive', expires_in: 3600 });
    const url = new URL(body.url);
    expect(url.pathname).toBe(`/test-bucket/${CO}/2026/p1.jpg`);
    expect(url.searchParams.get('X-Amz-Expires')).toBe('3600');
    expect(mockCreateSignedUrl).not.toHaveBeenCalled();
  });

  it('archived photo with R2 not configured → 503 archive_unavailable', async () => {
    delete process.env.R2_BUCKET_NAME;
    mockPhoto = { id: 'p1', company_id: CO, storage_tier: 'archive', archive_key: `${CO}/2026/p1.jpg`, is_deleted: false };
    const res = await call();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'archive_unavailable' });
  });
});
