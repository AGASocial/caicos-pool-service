/**
 * KAN-32 photo archive E2E — local Development server only, QA / qa-billing tenants only.
 * No customer data, no email/SMS, no real charges, no real Cloudflare account.
 *
 * R2 is a local HTTP stub (R2_STUB_PORT, default 9100) that answers every GET with a tiny JPEG.
 * Start the dev server with R2_ENDPOINT=http://127.0.0.1:<port> and dummy R2_* keys so presigned
 * archive URLs point at the stub; PHOTO_ARCHIVE_ENABLED must stay unset. Tests that need the stub
 * skip with a reason when the server is not configured that way.
 *
 * Seeds (service role): a Standard-plan company with a property, a completed job, a report, one hot
 * photo uploaded to report-photos, and one archived photo row (no hot object); plus a second company
 * whose owner must never get a URL for the first company's photo.
 * Set RECORD_VIDEO=1 (or PLAYWRIGHT_VIDEO=on) for videos in test-results/kan32-video.
 */
import {
  test,
  expect,
  request as pwRequest,
  type APIRequestContext,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from '@playwright/test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { cleanupBillingQaUsers } from './helpers/billing-qa-cleanup';

const SUPABASE_URL = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const BASE_URL = process.env.PLAYWRIGHT_TEST_BASE_URL || 'http://localhost:3000';
const HAS_SERVICE = Boolean(SUPABASE_URL && SERVICE_KEY);
const IS_LOCAL = ['localhost', '127.0.0.1'].includes(new URL(BASE_URL).hostname);
const STUB_PORT = Number(process.env.R2_STUB_PORT || 9100);
const STUB_ORIGIN = `http://127.0.0.1:${STUB_PORT}`;

const RUN_ID = `pa${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}`;
const email = (suffix: string) => `qa-billing-${RUN_ID}-${suffix}@cadenzaops.com`;
const OWNER_EMAIL = email('owner');
const OTHER_EMAIL = email('other');
const PASSWORD = `Qa!${crypto.randomBytes(18).toString('base64url')}`;
const STANDARD = 'plan_necessary_month';
const PROPERTY_NAME = `QA Property ${RUN_ID}`;

/** 8×8 baseline JPEG served by the R2 stub and uploaded as the hot photo. */
const JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQAASABIAAD/4QBMRXhpZgAATU0AKgAAAAgAAYdpAAQAAAABAAAAGgAAAAAAA6ABAAMAAAABAAEAAKACAAQAAAABAAAACKADAAQAAAABAAAACAAAAAD/7QA4UGhvdG9zaG9wIDMuMAA4QklNBAQAAAAAAAA4QklNBCUAAAAAABDUHYzZjwCyBOmACZjs+EJ+/8AAEQgACAAIAwEiAAIRAQMRAf/EAB8AAAEFAQEBAQEBAAAAAAAAAAABAgMEBQYHCAkKC//EALUQAAIBAwMCBAMFBQQEAAABfQECAwAEEQUSITFBBhNRYQcicRQygZGhCCNCscEVUtHwJDNicoIJChYXGBkaJSYnKCkqNDU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6g4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2drh4uPk5ebn6Onq8fLz9PX29/j5+v/EAB8BAAMBAQEBAQEBAQEAAAAAAAABAgMEBQYHCAkKC//EALURAAIBAgQEAwQHBQQEAAECdwABAgMRBAUhMQYSQVEHYXETIjKBCBRCkaGxwQkjM1LwFWJy0QoWJDThJfEXGBkaJicoKSo1Njc4OTpDREVGR0hJSlNUVVZXWFlaY2RlZmdoaWpzdHV2d3h5eoKDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uLj5OXm5+jp6vLz9PX29/j5+v/bAEMABAQEBAQEBgQEBgkGBgYJDAkJCQkMDwwMDAwMDxIPDw8PDw8SEhISEhISEhUVFRUVFRkZGRkZHBwcHBwcHBwcHP/bAEMBBAUFBwcHDAcHDB0UEBQdHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHf/dAAQAAf/aAAwDAQACEQMRAD8Ax6KKK/aj8HP/2Q==',
  'base64',
);

test.describe.configure({ mode: 'serial' });
test.skip(!HAS_SERVICE, 'SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY required to seed QA data');
test.skip(!IS_LOCAL, 'KAN-32 archive E2E runs against a local Development server only');

let admin: SupabaseClient | undefined;
let stub: http.Server | undefined;
let stubHits = 0;
let companyId = '';
let otherCompanyId = '';
let propertyId = '';
let jobId = '';
let hotPhotoId = '';
let hotPath = '';
let archivedPhotoId = '';
let stubActive = false;
let ownerState: Awaited<ReturnType<BrowserContext['storageState']>>;
let otherState: Awaited<ReturnType<BrowserContext['storageState']>>;
const openContexts: BrowserContext[] = [];
const apiContexts: APIRequestContext[] = [];

const bypassHeaders: Record<string, string> = process.env.VERCEL_AUTOMATION_BYPASS_SECRET
  ? {
      'x-vercel-protection-bypass': process.env.VERCEL_AUTOMATION_BYPASS_SECRET,
      'x-vercel-set-bypass-cookie': 'true',
    }
  : {};

const recordVideo = () => process.env.PLAYWRIGHT_VIDEO === 'on' || Boolean(process.env.RECORD_VIDEO);

async function hold(ms: number) {
  if (recordVideo()) {
    await new Promise((r) => setTimeout(r, ms));
  }
}

async function fillSecret(locator: Locator, value: string) {
  await locator.evaluate((el, v) => {
    const input = el as HTMLInputElement;
    const desc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value');
    desc?.set?.call(input, v);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

/** Logs in inside an unrecorded context so videos never include the login form. */
async function loginState(browser: Browser, userEmail: string) {
  const ctx = await browser.newContext({ extraHTTPHeaders: bypassHeaders });
  const page = await ctx.newPage();
  await page.goto(`${BASE_URL}/en/auth/login`, { waitUntil: 'networkidle' });
  await page.getByLabel(/email/i).fill(userEmail);
  await fillSecret(page.getByLabel(/password/i), PASSWORD);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL((u) => !u.pathname.includes('/auth'), { timeout: 30_000 });
  const state = await ctx.storageState();
  await ctx.close();
  return state;
}

async function openAs(
  browser: Browser,
  state: typeof ownerState,
  viewport = { width: 1280, height: 800 },
): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({
    viewport,
    storageState: state,
    extraHTTPHeaders: bypassHeaders,
    ...(recordVideo()
      ? { recordVideo: { dir: 'test-results/kan32-video', size: { width: 1280, height: 800 } } }
      : {}),
  });
  openContexts.push(ctx);
  return { ctx, page: await ctx.newPage() };
}

async function api(state?: typeof ownerState): Promise<APIRequestContext> {
  const ctx = await pwRequest.newContext({ baseURL: BASE_URL, extraHTTPHeaders: bypassHeaders, ...(state ? { storageState: state } : {}) });
  apiContexts.push(ctx);
  return ctx;
}

async function createTenant(userEmail: string, companyName: string, fullName: string) {
  const { data, error } = await admin!.auth.admin.createUser({
    email: userEmail,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: fullName, company_name: companyName },
  });
  expect(error, error?.message).toBeNull();
  const userId = data.user!.id;
  const { data: profile } = await admin!.from('cadenza_profiles').select('company_id').eq('id', userId).single();
  expect(profile?.company_id).toBeTruthy();
  return { userId, companyId: profile!.company_id as string };
}

function startStub(): Promise<http.Server> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405).end();
        return;
      }
      stubHits += 1;
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': JPEG.length, 'Cache-Control': 'no-store' });
      res.end(req.method === 'HEAD' ? undefined : JPEG);
    });
    server.once('error', reject);
    server.listen(STUB_PORT, '127.0.0.1', () => resolve(server));
  });
}

const historyCard = (page: Page) => page.getByTestId('photo-history');

async function gotoProperty(page: Page) {
  await page.goto(`${BASE_URL}/en/properties/${propertyId}`, { waitUntil: 'domcontentloaded' });
  await expect(historyCard(page)).toBeVisible({ timeout: 30_000 });
}

async function expectLoaded(img: Locator) {
  await expect
    .poll(() => img.evaluate((el) => ((el as HTMLImageElement).complete ? (el as HTMLImageElement).naturalWidth : 0)), {
      timeout: 20_000,
    })
    .toBeGreaterThan(0);
}

test.beforeAll(async ({ browser }) => {
  const probe = await fetch(`${BASE_URL}/en/auth/login`, { headers: bypassHeaders }).catch(() => null);
  if (!probe?.ok) throw new Error(`App not reachable at ${BASE_URL}; nothing was seeded.`);

  stub = await startStub();
  admin = createClient(SUPABASE_URL!, SERVICE_KEY!, { auth: { autoRefreshToken: false, persistSession: false } });

  const owner = await createTenant(OWNER_EMAIL, `QA Billing Photo Archive ${RUN_ID}`, 'QA Owner');
  companyId = owner.companyId;
  const { error: subErr } = await admin.from('cadenza_billing_subscriptions').insert({
    user_id: owner.userId,
    plan_id: STANDARD,
    status: 'active',
    provider: 'stripe',
    provider_subscription_id: `sub_qa_${RUN_ID}`,
    current_period_start: new Date().toISOString(),
    current_period_end: new Date(Date.now() + 30 * 86_400_000).toISOString(),
  });
  expect(subErr, subErr?.message).toBeNull();

  const { data: prop, error: propErr } = await admin
    .from('cadenza_properties')
    .insert({
      company_id: companyId,
      customer_name: PROPERTY_NAME,
      address: '1 QA Way',
      city: 'QA City',
      state: 'TX',
      zip: '00000',
      is_active: true,
      technician_pay: 40,
    })
    .select('id')
    .single();
  expect(propErr, propErr?.message).toBeNull();
  propertyId = prop!.id as string;

  const { data: job, error: jobErr } = await admin
    .from('cadenza_service_jobs')
    .insert({
      company_id: companyId,
      property_id: propertyId,
      technician_id: owner.userId,
      status: 'completed',
      job_source: 'ad_hoc',
      scheduled_date: '2026-06-15',
      estimated_duration_min: 30,
      has_paid_extras: false,
      send_paid_extra_report: false,
      is_deleted: false,
    })
    .select('id')
    .single();
  expect(jobErr, jobErr?.message).toBeNull();
  jobId = job!.id as string;

  const { data: report, error: reportErr } = await admin
    .from('cadenza_service_reports')
    .insert({
      job_id: jobId,
      company_id: companyId,
      technician_id: owner.userId,
      notes: 'QA photo archive seed',
      arrival_time: '2026-06-15T14:00:00Z',
      departure_time: '2026-06-15T14:30:00Z',
    })
    .select('id')
    .single();
  expect(reportErr, reportErr?.message).toBeNull();
  const reportId = report!.id as string;

  hotPath = `${companyId}/${new Date().toISOString().slice(0, 10)}/${propertyId}/qa-hot-${RUN_ID}.jpg`;
  const { error: upErr } = await admin.storage.from('report-photos').upload(hotPath, JPEG, { contentType: 'image/jpeg' });
  expect(upErr, upErr?.message).toBeNull();
  const { data: hot, error: hotErr } = await admin
    .from('cadenza_report_photos')
    .insert({
      report_id: reportId,
      company_id: companyId,
      storage_path: hotPath,
      photo_type: 'after',
      caption: 'QA hot photo',
      storage_tier: 'hot',
    })
    .select('id')
    .single();
  expect(hotErr, hotErr?.message).toBeNull();
  hotPhotoId = hot!.id as string;

  archivedPhotoId = crypto.randomUUID();
  const { error: arcErr } = await admin.from('cadenza_report_photos').insert({
    id: archivedPhotoId,
    report_id: reportId,
    company_id: companyId,
    storage_path: `${companyId}/2026-06-15/${propertyId}/qa-archived-${RUN_ID}.jpg`,
    photo_type: 'before',
    caption: 'QA archived photo',
    storage_tier: 'archive',
    archive_key: `${companyId}/2026/${archivedPhotoId}.jpg`,
    archived_at: new Date().toISOString(),
    size_bytes: JPEG.length,
    created_at: '2026-06-15T14:10:00Z',
  });
  expect(arcErr, arcErr?.message).toBeNull();

  const other = await createTenant(OTHER_EMAIL, `QA Billing Photo Archive Other ${RUN_ID}`, 'QA Other Owner');
  otherCompanyId = other.companyId;

  ownerState = await loginState(browser, OWNER_EMAIL);
  otherState = await loginState(browser, OTHER_EMAIL);

  // Does the server under test presign archive URLs against this stub?
  const ownerApi = await api(ownerState);
  const res = await ownerApi.get(`/api/photos/${archivedPhotoId}`);
  if (res.ok()) {
    const body = (await res.json()) as { url?: string };
    stubActive = Boolean(body.url?.startsWith(`${STUB_ORIGIN}/`));
  }
});

test.afterAll(async () => {
  for (const ctx of openContexts) await ctx.close().catch(() => {});
  for (const ctx of apiContexts) await ctx.dispose().catch(() => {});
  await new Promise<void>((resolve) => (stub ? stub.close(() => resolve()) : resolve()));
  if (admin) {
    const companies = [companyId, otherCompanyId].filter(Boolean);
    if (companies.length) {
      const { error } = await admin.from('cadenza_report_photos').update({ is_deleted: true }).in('company_id', companies);
      if (error) console.warn(`soft-delete cadenza_report_photos: ${error.message}`);
    }
    if (hotPath) await admin.storage.from('report-photos').remove([hotPath]).catch(() => undefined);
    await cleanupBillingQaUsers(admin, { emailPrefix: `qa-billing-${RUN_ID}` });
  }
});

test('(a) photo history opens the hot and the archived photo; archived thumb carries the hint and opens the R2 URL', async ({ browser }) => {
  test.skip(!stubActive, `Start the dev server with R2_ENDPOINT=${STUB_ORIGIN} and dummy R2_* keys`);
  const { ctx, page } = await openAs(browser, ownerState);
  await gotoProperty(page);

  const hotImg = historyCard(page).getByTestId('photo-history-img');
  const archivedImg = historyCard(page).getByTestId('photo-history-archived-img');
  await expect(hotImg).toHaveCount(1, { timeout: 20_000 });
  await expect(archivedImg).toHaveCount(1);
  await expectLoaded(hotImg);
  await expectLoaded(archivedImg);
  await expect(hotImg).toHaveAttribute('src', /\/storage\/v1\/object\/sign\/report-photos\//);
  await expect(archivedImg).toHaveAttribute('src', new RegExp(`^${STUB_ORIGIN}/`));
  await expect(historyCard(page).getByTestId('photo-history-archived')).toHaveText('Archived');
  await expect(historyCard(page).getByTestId('photo-history-unavailable')).toHaveCount(0);
  await expect(historyCard(page).getByTestId('photo-history-visit').first()).toHaveAttribute('data-date', '2026-06-15');
  await hold(2000);

  fs.mkdirSync('test-results', { recursive: true });
  await historyCard(page).screenshot({ path: path.join('test-results', 'kan-32-1280.png') });

  const hitsBefore = stubHits;
  const [popup] = await Promise.all([ctx.waitForEvent('page'), archivedImg.click()]);
  await popup.waitForLoadState('domcontentloaded');
  expect(popup.url().startsWith(`${STUB_ORIGIN}/`)).toBe(true);
  expect(stubHits).toBeGreaterThan(hitsBefore);
  await hold(1500);
  await popup.close();

  // Job report shows the archived photo too.
  await page.goto(`${BASE_URL}/en/jobs/${jobId}`, { waitUntil: 'domcontentloaded' });
  const reportArchived = page.locator(`img[src^="${STUB_ORIGIN}/"]`);
  await expect(reportArchived).toHaveCount(1, { timeout: 30_000 });
  await expectLoaded(reportArchived);
  await hold(1500);
});

test('(b) /api/photos/[id]: owner gets 1-hour URLs; another company and anonymous callers do not', async () => {
  const owner = await api(ownerState);

  const hot = await owner.get(`/api/photos/${hotPhotoId}`);
  expect(hot.status()).toBe(200);
  expect(hot.headers()['cache-control']).toBe('no-store');
  expect(await hot.json()).toMatchObject({ storage_tier: 'hot', expires_in: 3600 });

  if (stubActive) {
    const arc = await owner.get(`/api/photos/${archivedPhotoId}`);
    expect(arc.status()).toBe(200);
    expect(arc.headers()['cache-control']).toBe('no-store');
    const body = (await arc.json()) as { url: string; expires_in: number; storage_tier: string };
    expect(body).toMatchObject({ storage_tier: 'archive', expires_in: 3600 });
    const url = new URL(body.url);
    expect(url.origin).toBe(STUB_ORIGIN);
    expect(url.pathname.endsWith(`/${companyId}/2026/${archivedPhotoId}.jpg`)).toBe(true);
    expect(url.searchParams.get('X-Amz-Expires')).toBe('3600');
  }

  const other = await api(otherState);
  for (const id of [archivedPhotoId, hotPhotoId]) {
    const res = await other.get(`/api/photos/${id}`);
    expect([403, 404]).toContain(res.status());
    expect(await res.text()).not.toContain('X-Amz');
  }

  const anon = await api();
  const unauth = await anon.get(`/api/photos/${archivedPhotoId}`);
  expect(unauth.status()).toBe(401);
});

test('(c) archive cron: 401 without auth; with CRON_SECRET and the flag unset it is a disabled no-op', async () => {
  const anon = await api();
  expect((await anon.get('/api/cron/archive-photos')).status()).toBe(401);
  expect((await anon.post('/api/cron/archive-photos', { headers: { authorization: 'Bearer wrong' } })).status()).toBe(401);

  const secret = process.env.CRON_SECRET;
  test.skip(!secret, 'CRON_SECRET not set in the test environment');
  const headers = { authorization: `Bearer ${secret}` };

  // Dry run first: if the server had the flag on, stop before any real run on the shared database.
  const dry = await anon.get('/api/cron/archive-photos?dry_run=1', { headers });
  expect(dry.status()).toBe(200);
  expect(await dry.json()).toMatchObject({ enabled: false, reason: 'disabled', archived: 0 });

  const run = await anon.post('/api/cron/archive-photos', { headers });
  expect(run.status()).toBe(200);
  expect(run.headers()['cache-control']).toBe('no-store');
  expect(await run.json()).toMatchObject({ enabled: false, reason: 'disabled', archived: 0 });

  const { data: row } = await admin!.from('cadenza_report_photos').select('storage_tier, archive_key').eq('id', hotPhotoId).single();
  expect(row).toMatchObject({ storage_tier: 'hot', archive_key: null });
  const { data: blob, error } = await admin!.storage.from('report-photos').download(hotPath);
  expect(error, error?.message).toBeNull();
  expect(blob?.size).toBe(JPEG.length);
});

test('(d) a photo-history 500 shows an error + Retry (not the empty state), then loads on retry', async ({ browser }) => {
  const { page } = await openAs(browser, ownerState);
  let failing = true;
  await page.route('**/api/properties/*/photo-history**', (route) =>
    failing ? route.fulfill({ status: 500, json: { error: 'QA injected failure' } }) : route.continue(),
  );

  await gotoProperty(page);
  const alert = historyCard(page).getByRole('alert');
  await expect(alert).toHaveText("Couldn't load photo history.", { timeout: 20_000 });
  await expect(historyCard(page).getByText('QA injected failure')).toHaveCount(0);
  await expect(historyCard(page).getByTestId('photo-history-empty')).toHaveCount(0);
  const retry = historyCard(page).getByTestId('photo-history-retry');
  await expect(retry).toHaveText('Retry');
  expect((await retry.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await hold(2000);

  failing = false;
  await retry.click();
  await expect(historyCard(page).getByTestId('photo-history-img')).toHaveCount(1, { timeout: 20_000 });
  await expect(historyCard(page).getByRole('alert')).toHaveCount(0);
  await hold(1500);
});

test('(e) 375 px: photo history has no horizontal overflow and thumbs stay in a 3-column grid', async ({ browser }) => {
  const { page } = await openAs(browser, ownerState, { width: 375, height: 812 });
  await gotoProperty(page);
  await expect(historyCard(page).getByTestId('photo-history-visit').first()).toBeVisible({ timeout: 20_000 });
  const thumbs = historyCard(page).locator('[data-testid="photo-history-img"], [data-testid="photo-history-archived-img"], [data-testid="photo-history-unavailable"]');
  await expect(thumbs).toHaveCount(2);
  await historyCard(page).scrollIntoViewIfNeeded();

  const pageOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(pageOverflow).toBeLessThanOrEqual(1);
  const cardOverflow = await historyCard(page).evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(cardOverflow).toBeLessThanOrEqual(1);

  const card = (await historyCard(page).boundingBox())!;
  for (let i = 0; i < 2; i++) {
    const box = (await thumbs.nth(i).boundingBox())!;
    expect(box.width).toBeLessThanOrEqual(card.width / 3);
    expect(Math.abs(box.width - box.height)).toBeLessThanOrEqual(2);
  }

  // Wait for both images to finish loading (and voice notes to settle) before the screenshot.
  for (const id of ['photo-history-img', 'photo-history-archived-img']) {
    const img = historyCard(page).getByTestId(id).first();
    await expect
      .poll(() => img.evaluate((el) => ((el as HTMLImageElement).complete ? (el as HTMLImageElement).naturalWidth : 0)), {
        timeout: 20_000,
      })
      .toBeGreaterThan(0);
  }
  await expect(historyCard(page).getByText(/Loading voice notes|Cargando notas de voz/i)).toHaveCount(0, { timeout: 15_000 });
  fs.mkdirSync('test-results', { recursive: true });
  await historyCard(page).screenshot({ path: path.join('test-results', 'kan-32-375.png') });
  await hold(1500);
});
