/**
 * @jest-environment node
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { archiveKeyBelongsTo, attachSignedPhotoUrls, signReportPhotoUrls, type ArchiveSigner } from '../photo-urls';
import { presignArchiveUrl } from '../r2';

jest.mock('../r2', () => {
  const actual = jest.requireActual('../r2');
  return { ...actual, presignArchiveUrl: jest.fn(actual.presignArchiveUrl) };
});
const mockPresign = presignArchiveUrl as jest.MockedFunction<typeof presignArchiveUrl>;

const CO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function fakeSupabase() {
  const createSignedUrls = jest.fn(async (paths: string[], ttl: number) => ({
    data: paths.map((path) => ({ path, signedUrl: `https://hot.test/${path}?ttl=${ttl}`, error: null })),
    error: null,
  }));
  const from = jest.fn(() => ({ createSignedUrls }));
  return { client: { storage: { from } } as unknown as SupabaseClient, from, createSignedUrls };
}

const fakeSigner = { client: {} as ArchiveSigner['client'], bucket: 'test-bucket' };

describe('signReportPhotoUrls', () => {
  const originalEnv = process.env;
  beforeEach(() => {
    mockPresign.mockClear();
    process.env = { ...originalEnv };
    for (const k of ['R2_ENDPOINT', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET_NAME', 'PHOTO_ARCHIVE_ENABLED']) {
      delete process.env[k];
    }
  });
  afterAll(() => {
    process.env = originalEnv;
  });

  it('batch-signs hot rows on report-photos for 1 hour, aligned with input order', async () => {
    const sb = fakeSupabase();
    const urls = await signReportPhotoUrls(
      sb.client,
      [
        { id: 'p1', company_id: CO, storage_path: `${CO}/a.jpg`, storage_tier: 'hot' },
        { id: 'p2', company_id: CO, storage_path: null, storage_tier: 'hot' },
        { id: 'p3', storage_path: `${CO}/c.jpg` },
      ],
      { companyId: CO, archive: null },
    );
    expect(sb.from).toHaveBeenCalledWith('report-photos');
    expect(sb.createSignedUrls).toHaveBeenCalledWith([`${CO}/a.jpg`, `${CO}/c.jpg`], 3600);
    expect(urls).toEqual([`https://hot.test/${CO}/a.jpg?ttl=3600`, null, `https://hot.test/${CO}/c.jpg?ttl=3600`]);
  });

  it('presigns archive rows via R2 for 1 hour (mocked presigner) and never sends them to report-photos', async () => {
    mockPresign.mockResolvedValueOnce('https://r2.test/signed');
    const sb = fakeSupabase();
    const urls = await signReportPhotoUrls(
      sb.client,
      [{ id: 'p1', company_id: CO, storage_path: `${CO}/old.jpg`, storage_tier: 'archive', archive_key: `${CO}/2026/p1.jpg` }],
      { companyId: CO, archive: fakeSigner },
    );
    expect(urls).toEqual(['https://r2.test/signed']);
    expect(mockPresign).toHaveBeenCalledWith(fakeSigner.client, 'test-bucket', `${CO}/2026/p1.jpg`, 3600);
    expect(sb.createSignedUrls).not.toHaveBeenCalled();
  });

  it('works with the flag off: signs from R2 env with a real presign (no network)', async () => {
    Object.assign(process.env, {
      R2_ENDPOINT: 'http://127.0.0.1:9100',
      R2_ACCESS_KEY_ID: 'test-key',
      R2_SECRET_ACCESS_KEY: 'test-secret',
      R2_BUCKET_NAME: 'test-bucket',
      PHOTO_ARCHIVE_ENABLED: 'false',
    });
    const [url] = await signReportPhotoUrls(
      fakeSupabase().client,
      [{ id: 'p1', company_id: CO, storage_tier: 'archive', archive_key: `${CO}/2026/p1.jpg` }],
      { companyId: CO },
    );
    const parsed = new URL(url!);
    expect(parsed.origin).toBe('http://127.0.0.1:9100');
    expect(parsed.pathname).toBe(`/test-bucket/${CO}/2026/p1.jpg`);
    expect(parsed.searchParams.get('X-Amz-Expires')).toBe('3600');
    expect(url).not.toContain('test-secret');
  });

  it('rejects cross-company archive keys and rows from another company', async () => {
    const sb = fakeSupabase();
    const urls = await signReportPhotoUrls(
      sb.client,
      [
        { id: 'x1', company_id: CO, storage_tier: 'archive', archive_key: `${OTHER}/2026/x1.jpg` },
        { id: 'x2', company_id: OTHER, storage_tier: 'archive', archive_key: `${CO}/2026/x2.jpg` },
        { id: 'x3', company_id: CO, storage_tier: 'archive', archive_key: `${CO}/../${OTHER}/x3.jpg` },
        { id: 'x4', company_id: OTHER, storage_tier: 'hot', storage_path: `${OTHER}/x4.jpg` },
      ],
      { companyId: CO, archive: fakeSigner },
    );
    expect(urls).toEqual([null, null, null, null]);
    expect(mockPresign).not.toHaveBeenCalled();
    expect(sb.createSignedUrls).not.toHaveBeenCalled();
  });

  it('R2 missing → archived rows get null while hot rows still sign', async () => {
    const sb = fakeSupabase();
    const urls = await signReportPhotoUrls(
      sb.client,
      [
        { id: 'p1', company_id: CO, storage_tier: 'archive', archive_key: `${CO}/2026/p1.jpg` },
        { id: 'p2', company_id: CO, storage_tier: 'hot', storage_path: `${CO}/p2.jpg` },
      ],
      { companyId: CO },
    );
    expect(urls).toEqual([null, `https://hot.test/${CO}/p2.jpg?ttl=3600`]);
    expect(mockPresign).not.toHaveBeenCalled();
  });

  it('a presign error degrades to null for that row only', async () => {
    mockPresign.mockRejectedValueOnce(new Error('r2 down'));
    mockPresign.mockResolvedValueOnce('https://r2.test/ok');
    const urls = await signReportPhotoUrls(
      fakeSupabase().client,
      [
        { id: 'p1', company_id: CO, storage_tier: 'archive', archive_key: `${CO}/2026/p1.jpg` },
        { id: 'p2', company_id: CO, storage_tier: 'archive', archive_key: `${CO}/2026/p2.jpg` },
      ],
      { companyId: CO, archive: fakeSigner },
    );
    expect(urls).toEqual([null, 'https://r2.test/ok']);
  });

  it('archiveKeyBelongsTo requires the company prefix', () => {
    expect(archiveKeyBelongsTo({ id: 'a', archive_key: `${CO}/2026/a.jpg` }, CO)).toBe(true);
    expect(archiveKeyBelongsTo({ id: 'a', archive_key: `${CO}x/2026/a.jpg` }, CO)).toBe(false);
    expect(archiveKeyBelongsTo({ id: 'a', archive_key: null }, CO)).toBe(false);
    expect(archiveKeyBelongsTo({ id: 'a', archive_key: `${CO}/a.jpg` }, '')).toBe(false);
  });

  it('attachSignedPhotoUrls (job report) signs archived photos and strips the storage columns', async () => {
    mockPresign.mockResolvedValueOnce('https://r2.test/report');
    process.env.R2_ENDPOINT = 'http://127.0.0.1:9100';
    process.env.R2_ACCESS_KEY_ID = 'k';
    process.env.R2_SECRET_ACCESS_KEY = 's';
    process.env.R2_BUCKET_NAME = 'b';
    const out = await attachSignedPhotoUrls(
      fakeSupabase().client,
      [
        {
          id: 'p1', company_id: CO, storage_path: `${CO}/old.jpg`, storage_tier: 'archive', archive_key: `${CO}/2026/p1.jpg`,
          caption: null, photo_type: 'after', created_at: '2026-01-01T00:00:00Z',
        },
      ],
      { companyId: CO },
    );
    expect(out).toEqual([
      { id: 'p1', storage_path: `${CO}/old.jpg`, caption: null, photo_type: 'after', created_at: '2026-01-01T00:00:00Z', url: 'https://r2.test/report' },
    ]);
  });
});
