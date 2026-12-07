/**
 * @jest-environment node
 */
import {
  archiveKeyFor,
  isArchiveEnabled,
  parseBatchSize,
  parseCompanyAllowlist,
  resolveCompanyArchivePlan,
  runPhotoArchive,
  type CompanyArchivePlan,
} from '../photo-archive';
import { createFakeDb, fakeAdmin, fakeR2, type FakeDb } from '@/test-utils/photo-archive-fakes';

const CO_A = '11111111-1111-4111-8111-111111111111';
const CO_B = '22222222-2222-4222-8222-222222222222';
const CO_FREE = '33333333-3333-4333-8333-333333333333';
const NOW = new Date('2026-12-07T08:00:00Z');
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();

const ON = { PHOTO_ARCHIVE_ENABLED: 'true', PHOTO_ARCHIVE_COMPANY_ALLOWLIST: `${CO_A},${CO_B},${CO_FREE}` };
const R2_ENV = {
  R2_ENDPOINT: 'http://127.0.0.1:9',
  R2_ACCESS_KEY_ID: 'test-key',
  R2_SECRET_ACCESS_KEY: 'test-secret',
  R2_BUCKET_NAME: 'test-bucket',
};

const PLANS: Record<string, CompanyArchivePlan> = {
  [CO_A]: { planId: 'plan_necessary_month', provider: 'r2', hotDays: 30 },
  [CO_B]: { planId: 'plan_pro_month', provider: 'r2', hotDays: 30 },
  [CO_FREE]: { planId: 'plan_free', provider: null, hotDays: 30 },
};
const resolvePlan = jest.fn(async (_admin: unknown, companyId: string) => PLANS[companyId] ?? PLANS[CO_FREE]);

let seq = 0;
function photo(db: FakeDb, companyId: string, ageDays: number, extra: Record<string, unknown> = {}) {
  seq += 1;
  const id = `photo-${seq}`;
  const storage_path = `${companyId}/2026-10-01/prop-1/${seq}.jpg`;
  const row = {
    id,
    report_id: 'r1',
    company_id: companyId,
    storage_path,
    storage_tier: 'hot' as string | null,
    is_deleted: false,
    archive_key: null as string | null,
    archived_at: null as string | null,
    size_bytes: null as number | null,
    created_at: daysAgo(ageDays),
    ...extra,
  };
  (db.tables.cadenza_report_photos ??= []).push(row);
  db.objects.set(storage_path, new Uint8Array([0xff, 0xd8, 0xff, seq, 0xff, 0xd9]));
  return row;
}

function setup() {
  const db = createFakeDb({ cadenza_report_photos: [] });
  const r2 = fakeR2(db);
  const admin = fakeAdmin(db);
  const run = (env: Record<string, string | undefined> = ON, extra: Partial<Parameters<typeof runPhotoArchive>[0]> = {}) =>
    runPhotoArchive({ admin, r2: r2.client as never, bucket: 'test-bucket', env, now: NOW, resolvePlan, ...extra });
  return { db, r2, admin, run };
}

beforeEach(() => {
  resolvePlan.mockClear();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('flags and parsing', () => {
  it('only 1 / true / yes (any case) enable the job; R2 keys alone never do', () => {
    for (const v of ['1', 'true', 'TRUE', 'Yes', ' yes ']) expect(isArchiveEnabled({ PHOTO_ARCHIVE_ENABLED: v })).toBe(true);
    for (const v of [undefined, '', '0', 'false', 'no', 'on', 'enabled']) {
      expect(isArchiveEnabled({ ...R2_ENV, PHOTO_ARCHIVE_ENABLED: v })).toBe(false);
    }
  });

  it('allowlist keeps valid UUIDs only, lowercased and de-duplicated', () => {
    expect(parseCompanyAllowlist({ PHOTO_ARCHIVE_COMPANY_ALLOWLIST: ` ${CO_A.toUpperCase()} ,nope,${CO_A},,${CO_B}` })).toEqual([CO_A, CO_B]);
    expect(parseCompanyAllowlist({})).toEqual([]);
  });

  it('batch size defaults to 50 and clamps to 1..200', () => {
    expect(parseBatchSize({})).toBe(50);
    expect(parseBatchSize({ PHOTO_ARCHIVE_BATCH_SIZE: 'abc' })).toBe(50);
    expect(parseBatchSize({ PHOTO_ARCHIVE_BATCH_SIZE: '0' })).toBe(1);
    expect(parseBatchSize({ PHOTO_ARCHIVE_BATCH_SIZE: '-4' })).toBe(1);
    expect(parseBatchSize({ PHOTO_ARCHIVE_BATCH_SIZE: '7.9' })).toBe(7);
    expect(parseBatchSize({ PHOTO_ARCHIVE_BATCH_SIZE: '5000' })).toBe(200);
  });

  it('archive key is {company}/{yyyy}/{photo_id}{ext}', () => {
    expect(
      archiveKeyFor({ id: 'p1', company_id: CO_A, storage_path: `${CO_A}/2025-12-31/prop/x.MOV`, created_at: '2025-12-31T23:00:00Z' }),
    ).toBe(`${CO_A}/2025/p1.mov`);
    expect(archiveKeyFor({ id: 'p2', company_id: CO_A, storage_path: `${CO_A}/d/prop/noext`, created_at: '2026-01-01T00:00:00Z' })).toBe(
      `${CO_A}/2026/p2`,
    );
  });
});

describe('runPhotoArchive guards', () => {
  it('AC-1: flag off with R2 keys present → disabled, no reads, no R2 calls', async () => {
    const { db, r2, run } = setup();
    photo(db, CO_A, 90);
    const res = await run({ ...R2_ENV, PHOTO_ARCHIVE_COMPANY_ALLOWLIST: CO_A });
    expect(res).toMatchObject({ enabled: false, reason: 'disabled', archived: 0, eligible: 0 });
    expect(r2.client.send).not.toHaveBeenCalled();
    expect(resolvePlan).not.toHaveBeenCalled();
    expect(db.calls).toEqual([]);
    expect(db.tables.cadenza_report_photos[0].storage_tier).toBe('hot');
  });

  it('flag on but R2 not configured → r2_not_configured no-op', async () => {
    const { db, r2, run } = setup();
    photo(db, CO_A, 90);
    const res = await run(ON, { r2: null, bucket: null });
    expect(res).toMatchObject({ enabled: false, reason: 'r2_not_configured', archived: 0 });
    expect(r2.client.send).not.toHaveBeenCalled();
    expect(db.calls).toEqual([]);
  });

  it('flag on without an allowlist → no_allowlist no-op (unless ALL_COMPANIES)', async () => {
    const { db, r2, run } = setup();
    photo(db, CO_A, 90);
    const res = await run({ PHOTO_ARCHIVE_ENABLED: '1', PHOTO_ARCHIVE_COMPANY_ALLOWLIST: 'not-a-uuid' });
    expect(res).toMatchObject({ enabled: false, reason: 'no_allowlist', archived: 0 });
    expect(r2.client.send).not.toHaveBeenCalled();
    expect(db.calls).toEqual([]);
  });

  it('ALL_COMPANIES=true with no allowlist processes every company from cadenza_companies', async () => {
    const { db, run } = setup();
    db.tables.cadenza_companies = [{ id: CO_A }, { id: CO_B }];
    photo(db, CO_A, 90);
    photo(db, CO_B, 90);
    const res = await run({ PHOTO_ARCHIVE_ENABLED: 'yes', PHOTO_ARCHIVE_ALL_COMPANIES: 'true' });
    expect(res).toMatchObject({ enabled: true, companies: 2, archived: 2 });
  });
});

describe('runPhotoArchive eligibility', () => {
  it('allowlist filters companies: a company outside it is never read', async () => {
    const { db, run } = setup();
    const a = photo(db, CO_A, 90);
    const b = photo(db, CO_B, 90);
    const res = await run({ PHOTO_ARCHIVE_ENABLED: 'true', PHOTO_ARCHIVE_COMPANY_ALLOWLIST: CO_A });
    expect(res).toMatchObject({ enabled: true, companies: 1, eligible: 1, archived: 1 });
    expect(resolvePlan).toHaveBeenCalledTimes(1);
    expect(a.storage_tier).toBe('archive');
    expect(b.storage_tier).toBe('hot');
    expect(db.calls.some((c) => c.includes(CO_B))).toBe(false);
  });

  it('free plan (no r2 provider) is skipped', async () => {
    const { db, r2, run } = setup();
    const free = photo(db, CO_FREE, 90);
    const res = await run({ PHOTO_ARCHIVE_ENABLED: 'true', PHOTO_ARCHIVE_COMPANY_ALLOWLIST: CO_FREE });
    expect(res).toMatchObject({ enabled: true, companies: 0, eligible: 0, archived: 0 });
    expect(r2.client.send).not.toHaveBeenCalled();
    expect(free.storage_tier).toBe('hot');
  });

  it('AC-3: skips newer-than-window, deleted, already archived and path-less rows; null tier counts as hot', async () => {
    const { db, run } = setup();
    const fresh = photo(db, CO_A, 10);
    const deleted = photo(db, CO_A, 90, { is_deleted: true });
    const already = photo(db, CO_A, 90, { storage_tier: 'archive', archive_key: `${CO_A}/2026/x.jpg` });
    const noPath = photo(db, CO_A, 90, { storage_path: null });
    const nullTier = photo(db, CO_A, 95, { storage_tier: null });
    const old = photo(db, CO_A, 90);
    const res = await run({ ...ON, PHOTO_ARCHIVE_COMPANY_ALLOWLIST: CO_A });
    expect(res).toMatchObject({ eligible: 2, archived: 2, failed: 0 });
    expect(nullTier.storage_tier).toBe('archive');
    expect(old.storage_tier).toBe('archive');
    for (const r of [fresh, deleted, noPath]) expect(r.storage_tier).not.toBe('archive');
    expect(already.archive_key).toBe(`${CO_A}/2026/x.jpg`);
  });

  it('AC-3: batch cap is a total across companies, oldest first', async () => {
    const { db, run } = setup();
    const a1 = photo(db, CO_A, 100);
    const b1 = photo(db, CO_B, 120);
    const a2 = photo(db, CO_A, 80);
    const b2 = photo(db, CO_B, 60);
    const res = await run({ ...ON, PHOTO_ARCHIVE_BATCH_SIZE: '2' });
    expect(res).toMatchObject({ companies: 2, eligible: 2, archived: 2 });
    expect([b1.storage_tier, a1.storage_tier]).toEqual(['archive', 'archive']);
    expect([a2.storage_tier, b2.storage_tier]).toEqual(['hot', 'hot']);
    expect(db.calls.filter((c) => c.startsWith('put:'))).toEqual([`put:${b1.archive_key}`, `put:${a1.archive_key}`]);
  });

  it('dry run lists eligible ids and writes nothing', async () => {
    const { db, r2, run } = setup();
    const a = photo(db, CO_A, 90);
    const res = await run(ON, { dryRun: true });
    expect(res).toMatchObject({ enabled: true, dry_run: true, eligible: 1, archived: 0, eligible_ids: [a.id] });
    expect(r2.client.send).not.toHaveBeenCalled();
    expect(db.calls).toEqual([]);
    expect(a.storage_tier).toBe('hot');
  });
});

describe('runPhotoArchive copy → verify → cut over', () => {
  it('AC-2: success runs download → put → head → update → remove, and fills the archive columns', async () => {
    const { db, r2, run } = setup();
    const p = photo(db, CO_A, 90);
    const originalPath = p.storage_path;
    const res = await run({ ...ON, PHOTO_ARCHIVE_COMPANY_ALLOWLIST: CO_A });
    const key = `${CO_A}/${new Date(p.created_at).getUTCFullYear()}/${p.id}.jpg`;
    expect(res).toEqual({
      enabled: true,
      dry_run: false,
      companies: 1,
      eligible: 1,
      archived: 1,
      failed: 0,
      errors: [],
      warnings: [],
      company_errors: [],
    });
    expect(db.calls).toEqual([
      `download:report-photos:${originalPath}`,
      `put:${key}`,
      `head:${key}`,
      `update:cadenza_report_photos:${p.id}`,
      `remove:report-photos:${originalPath}`,
    ]);
    expect(p).toMatchObject({
      storage_tier: 'archive',
      archive_key: key,
      archived_at: NOW.toISOString(),
      size_bytes: 6,
      storage_path: originalPath,
    });
    expect(r2.objects.get(key)?.contentType).toBe('image/jpeg');
    expect(db.objects.has(originalPath)).toBe(false);
  });

  it('AC-6: download failure leaves the row hot and touches nothing else, then continues', async () => {
    const { db, run } = setup();
    const bad = photo(db, CO_A, 100);
    const good = photo(db, CO_A, 90);
    db.fail.download = new Set([bad.storage_path]);
    const res = await run();
    expect(res).toMatchObject({ archived: 1, failed: 1, errors: [{ photo_id: bad.id, step: 'download' }] });
    expect(bad.storage_tier).toBe('hot');
    expect(good.storage_tier).toBe('archive');
  });

  it('AC-6: put failure → row stays hot, no head, no update, no remove', async () => {
    const { db, r2, run } = setup();
    const p = photo(db, CO_A, 90);
    r2.fail.put = true;
    const res = await run();
    expect(res).toMatchObject({ archived: 0, failed: 1, errors: [{ photo_id: p.id, step: 'upload' }] });
    expect(p.storage_tier).toBe('hot');
    expect(db.calls.some((c) => /^(head|update|remove):/.test(c))).toBe(false);
    expect(db.objects.has(p.storage_path)).toBe(true);
  });

  it('AC-6: head size mismatch → no update, no remove', async () => {
    const { db, r2, run } = setup();
    const p = photo(db, CO_A, 90);
    r2.fail.headLength = 1;
    const res = await run();
    expect(res).toMatchObject({ failed: 1, errors: [{ photo_id: p.id, step: 'verify' }] });
    expect(p.storage_tier).toBe('hot');
    expect(db.calls.some((c) => /^(update|remove):/.test(c))).toBe(false);
    expect(db.objects.has(p.storage_path)).toBe(true);
  });

  it('AC-6: head error → no update, no remove', async () => {
    const { db, r2, run } = setup();
    const p = photo(db, CO_A, 90);
    r2.fail.head = true;
    const res = await run();
    expect(res.errors).toEqual([{ photo_id: p.id, step: 'verify' }]);
    expect(db.calls.some((c) => /^(update|remove):/.test(c))).toBe(false);
  });

  it('update failure → no remove, hot object kept', async () => {
    const { db, run } = setup();
    const p = photo(db, CO_A, 90);
    db.fail.update = true;
    const res = await run();
    expect(res).toMatchObject({ archived: 0, failed: 1, errors: [{ photo_id: p.id, step: 'update' }] });
    expect(db.calls.some((c) => c.startsWith('remove:'))).toBe(false);
    expect(db.objects.has(p.storage_path)).toBe(true);
  });

  it('update guard: a row that changed tier before the update is not overwritten and not removed', async () => {
    const { db, r2, run } = setup();
    const p = photo(db, CO_A, 90);
    r2.client.send.mockImplementationOnce(async () => {
      p.storage_tier = 'archive';
      p.archive_key = 'someone-else';
      return {};
    });
    r2.client.send.mockImplementationOnce(async () => ({ ContentLength: 6 }));
    const res = await run();
    expect(res.errors).toEqual([{ photo_id: p.id, step: 'update' }]);
    expect(p.archive_key).toBe('someone-else');
    expect(db.calls.some((c) => c.startsWith('remove:'))).toBe(false);
  });

  it('remove failure after the update is a warning; the photo still counts as archived', async () => {
    const { db, run } = setup();
    const p = photo(db, CO_A, 90);
    db.fail.remove = true;
    const res = await run();
    expect(res).toMatchObject({ archived: 1, failed: 0, errors: [], warnings: [{ photo_id: p.id, step: 'remove' }] });
    expect(p.storage_tier).toBe('archive');
  });

  it('a photo query error is reported per company and the run continues', async () => {
    const { db, run } = setup();
    photo(db, CO_A, 90);
    db.fail.query = true;
    const res = await run({ ...ON, PHOTO_ARCHIVE_COMPANY_ALLOWLIST: CO_A });
    expect(res).toMatchObject({ enabled: true, eligible: 0, company_errors: [{ company_id: CO_A, step: 'query' }] });
  });

  it('never hard-deletes a metadata row and the summary carries no paths', async () => {
    const { db, r2, run } = setup();
    photo(db, CO_A, 90);
    const bad = photo(db, CO_B, 90);
    r2.client.send.mockImplementation(async () => {
      throw new Error(`boom ${bad.storage_path}`);
    });
    const res = await run();
    expect(db.calls.some((c) => c.startsWith('delete:'))).toBe(false);
    const text = JSON.stringify(res);
    expect(text).not.toContain('2026-10-01');
    expect(text).not.toContain('boom');
    expect(text).not.toContain('test-secret');
  });
});

describe('resolveCompanyArchivePlan (read-only plan lookup for the owner)', () => {
  const plans = [
    { id: 'plan_free', features: { photo_hot_storage_days: 30, photo_archive_provider: null } },
    { id: 'plan_necessary_month', features: { photo_hot_storage_days: 45, photo_archive_provider: 'r2' } },
  ];

  it('an effective paid subscription gives the paid plan features', async () => {
    const db = createFakeDb({
      cadenza_profiles: [{ id: 'owner-a', company_id: CO_A, role: 'owner', created_at: '2026-01-01' }],
      cadenza_billing_subscriptions: [
        { user_id: 'owner-a', plan_id: 'plan_necessary_month', status: 'active', current_period_end: '2099-01-01T00:00:00Z', created_at: '2026-02-01' },
      ],
      cadenza_billing_plans: plans,
    });
    await expect(resolveCompanyArchivePlan(fakeAdmin(db), CO_A)).resolves.toEqual({
      planId: 'plan_necessary_month',
      provider: 'r2',
      hotDays: 45,
    });
  });

  it('an expired paid subscription or no owner falls back to Free (no provider), without writes', async () => {
    const db = createFakeDb({
      cadenza_profiles: [{ id: 'owner-a', company_id: CO_A, role: 'owner', created_at: '2026-01-01' }],
      cadenza_billing_subscriptions: [
        { user_id: 'owner-a', plan_id: 'plan_necessary_month', status: 'active', current_period_end: '2020-01-01T00:00:00Z', created_at: '2026-02-01' },
      ],
      cadenza_billing_plans: plans,
    });
    await expect(resolveCompanyArchivePlan(fakeAdmin(db), CO_A)).resolves.toMatchObject({ planId: 'plan_free', provider: null });
    await expect(resolveCompanyArchivePlan(fakeAdmin(db), CO_B)).resolves.toMatchObject({ planId: 'plan_free', provider: null, hotDays: 30 });
    expect(db.calls).toEqual([]);
  });
});
