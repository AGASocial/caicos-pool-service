/**
 * Technician map E2E (admin live dashboard) — KAN-162.
 *
 * Login: QA_ADMIN_PASSWORD (CI) when set; otherwise seed a throwaway QA owner + Standard
 * subscription when SUPABASE_URL/NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are present
 * (same pattern as live-status-board.spec.ts). Skip only when neither is available.
 *
 * Browser-side Supabase map REST + realtime stay mocked (fixtures in Davie, FL) so the shared DB
 * is only touched for the throwaway QA user when seeding.
 *
 * Run twice against a local/dev server:
 *  (1) without NEXT_PUBLIC_MAPBOX_TOKEN → MapLibre path (E2E_MAPBOX_TOKEN_SET unset)
 *  (2) with NEXT_PUBLIC_MAPBOX_TOKEN=pk.e2e-stub-token-not-real and E2E_MAPBOX_TOKEN_SET=1
 *      → Mapbox path with all *.mapbox.com requests stubbed (never hits real Mapbox)
 *
 * Development only. Never print passwords or token values.
 */
import { test, expect, type Page, type Locator, type WebSocketRoute, type Browser, type BrowserContext } from '@playwright/test';
import { cleanupBillingQaUsers } from './helpers/billing-qa-cleanup';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const FAKE_TOKEN = 'pk.e2e-stub-token-not-real';
const TOKEN_SET = process.env.E2E_MAPBOX_TOKEN_SET === '1';
const VIDEO_DIR = 'test-results/kan162-video';
const recordVideo = () => process.env.PLAYWRIGHT_VIDEO === 'on' || Boolean(process.env.RECORD_VIDEO);

const ADMIN_EMAIL = 'qa-admin@cadenzaops.com';
const ADMIN_PASSWORD = process.env.QA_ADMIN_PASSWORD;
const SUPABASE_URL = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const HAS_SERVICE = Boolean(SUPABASE_URL && SERVICE_KEY);
const HAS_QA_ADMIN = Boolean(ADMIN_PASSWORD);
const BASE = process.env.PLAYWRIGHT_TEST_BASE_URL || 'http://localhost:3000';

const RUN_ID = `tm${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}`;
const SEEDED_EMAIL = `qa-billing-${RUN_ID}-owner@cadenzaops.com`;
const SEEDED_PASSWORD = `Qa!${crypto.randomBytes(18).toString('base64url')}`;
const STANDARD = 'plan_necessary_month';

test.skip(!HAS_QA_ADMIN && !HAS_SERVICE, 'Need QA_ADMIN_PASSWORD or SUPABASE service role to seed');

let admin: SupabaseClient | undefined;
let loginEmail = ADMIN_EMAIL;
let loginPassword = ADMIN_PASSWORD ?? '';
const openContexts: BrowserContext[] = [];

test.use({
  video: { mode: recordVideo() ? 'on' : 'off', size: { width: 1280, height: 800 } },
  viewport: { width: 1280, height: 800 },
});

const now = () => new Date().toISOString();
const COMPANY = 'mock-company';
const TECHS = [
  { id: '00000000-0000-4000-8000-0000000000a1', name: 'Carlos Méndez', lat: 26.0702, lng: -80.2655 },
  { id: '00000000-0000-4000-8000-0000000000a2', name: 'Ana Rodríguez', lat: 26.0611, lng: -80.2350 },
];
const JOBS = [
  { id: 'j1', tech: 0, order: 1, status: 'en_route', name: 'Familia Pérez', lat: 26.0745, lng: -80.2601 },
  { id: 'j2', tech: 0, order: 2, status: 'pending', name: 'Johnson Residence', lat: 26.0790, lng: -80.2532 },
  { id: 'j3', tech: 1, order: 1, status: 'in_progress', name: 'Casa Gómez', lat: 26.0611, lng: -80.2350 },
  { id: 'j4', tech: 1, order: 2, status: 'pending', name: 'Williams Pool', lat: 26.0553, lng: -80.2280 },
];

const MINIMAL_STYLE = {
  version: 8,
  name: 'e2e',
  sources: {},
  layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#dbe7f3' } }],
};

const locRow = (i: number, lat: number, lng: number) => ({
  technician_id: TECHS[i].id, company_id: COMPANY, lat, lng, heading: 0, speed_mps: 12, current_job_id: null,
  is_simulated: true, updated_at: now(),
});

async function mockRest(page: Page) {
  await page.route(/\/rest\/v1\/cadenza_technician_locations/, (route) =>
    route.fulfill({ json: TECHS.map((t, i) => ({ ...locRow(i, t.lat, t.lng), technician: { full_name: t.name } })) }));
  await page.route(/\/rest\/v1\/cadenza_service_jobs/, (route) => {
    const select = decodeURIComponent(new URL(route.request().url()).searchParams.get('select') ?? '');
    if (!/\blat\b/.test(select)) return route.fallback(); // live status board → real (QA) data
    return route.fulfill({ json: JOBS.map((j) => ({
      id: j.id, status: j.status, technician_id: TECHS[j.tech].id, route_order: j.order,
      technician: { id: TECHS[j.tech].id, full_name: TECHS[j.tech].name },
      property: { id: `p-${j.id}`, customer_name: j.name, address: 'Davie, FL', lat: j.lat, lng: j.lng },
    })) });
  });
}

type Binding = { id: number; event: string; schema: string; table: string; filter?: string };
type Channel = { topic: string; joinRef: string; bindings: Binding[] };

/** Minimal Phoenix (vsn 1.0.0 JSON) realtime server stub. */
async function mockRealtime(page: Page) {
  const channels: Channel[] = [];
  let ws: WebSocketRoute | null = null;
  let nextId = 1000;
  await page.routeWebSocket(/\/realtime\/v1\/websocket/, (route) => {
    ws = route;
    route.onMessage((raw) => {
      const msg = JSON.parse(String(raw)) as { topic: string; event: string; payload: Record<string, unknown>; ref: string; join_ref?: string };
      const reply = (response: unknown) => route.send(JSON.stringify({ topic: msg.topic, event: 'phx_reply', ref: msg.ref, join_ref: msg.join_ref, payload: { status: 'ok', response } }));
      if (msg.event === 'phx_join') {
        const cfg = ((msg.payload.config as { postgres_changes?: Omit<Binding, 'id'>[] })?.postgres_changes ?? []);
        const bindings = cfg.map((c) => ({ ...c, id: nextId++ }));
        channels.push({ topic: msg.topic, joinRef: msg.join_ref ?? msg.ref, bindings });
        reply({ postgres_changes: bindings });
        setTimeout(() => route.send(JSON.stringify({ topic: msg.topic, event: 'system', ref: null, payload: { status: 'ok', message: 'Subscribed to PostgreSQL', extension: 'postgres_changes', channel: msg.topic.replace(/^realtime:/, '') } })), 50);
      } else {
        reply({}); // heartbeat, access_token, phx_leave
      }
    });
  });

  return async function push(table: string, type: 'INSERT' | 'UPDATE' | 'DELETE', record: Record<string, unknown>) {
    expect(ws, 'realtime socket opened').not.toBeNull();
    for (const ch of channels.filter((c) => c.topic.includes('technician-map'))) {
      const ids = ch.bindings.filter((b) => b.table === table && (b.event === '*' || b.event === type)).map((b) => b.id);
      if (!ids.length) continue;
      ws!.send(JSON.stringify({ topic: ch.topic, event: 'postgres_changes', ref: null, join_ref: ch.joinRef, payload: { ids, data: {
        schema: 'public', table, type, commit_timestamp: now(), errors: null,
        columns: Object.keys(record).map((name) => ({ name, type: 'text' })),
        record: type === 'DELETE' ? {} : record, old_record: type === 'DELETE' ? record : {},
      } } }));
    }
  };
}

/** Stub ALL Mapbox hosts so nothing reaches the real network. Returns collected request URLs. */
async function stubMapbox(page: Page, opts: { styleStatus?: number } = {}) {
  const styleStatus = opts.styleStatus ?? 200;
  const seen: string[] = [];
  await page.route(/https?:\/\/([^/]+\.)?mapbox\.com\//, async (route) => {
    const url = route.request().url();
    seen.push(url);
    const pathName = new URL(url).pathname;
    if (/\/styles\/v1\//.test(pathName) && !/\.(png|jpg|pbf|vector\.pbf)$/.test(pathName)) {
      if (styleStatus === 200) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(MINIMAL_STYLE),
        });
      }
      return route.fulfill({
        status: styleStatus,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Not Authorized - Invalid Token' }),
      });
    }
    if (/events\.mapbox\.com|map-sessions|\/events\//.test(url)) {
      return route.fulfill({ status: 204, body: '' });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  return seen;
}

function assertNoRealMapboxLeak(urls: string[]) {
  for (const u of urls) {
    // Stub collected every attempt — ensure we never assert a non-fake token and never log secrets.
    expect(u.includes('sk.')).toBe(false);
    if (u.includes('access_token=')) {
      expect(u).toContain(FAKE_TOKEN);
      expect(u).not.toMatch(/access_token=pk\.(?!e2e-stub-token-not-real)/);
    }
  }
}

async function fillPassword(locator: Locator, password: string) {
  await test.step('Enter password', async () => {
    await locator.evaluate((el, value) => {
      const input = el as HTMLInputElement;
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')?.set?.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, password);
  });
}

async function hold(page: Page, ms: number) {
  await page.waitForTimeout(ms);
}

/** Own context per test so videos land in kan162-video; login stays on the recorded page. */
async function openPage(
  browser: Browser,
  viewport = { width: 1280, height: 800 },
): Promise<{ ctx: BrowserContext; page: Page }> {
  if (recordVideo()) fs.mkdirSync(VIDEO_DIR, { recursive: true });
  const ctx = await browser.newContext({
    viewport,
    ...(recordVideo()
      ? { recordVideo: { dir: VIDEO_DIR, size: { width: 1280, height: 800 } } }
      : {}),
  });
  openContexts.push(ctx);
  return { ctx, page: await ctx.newPage() };
}

async function login(page: Page) {
  await page.goto(`${BASE}/en/auth/login`);
  await page.getByLabel(/email/i).fill(loginEmail);
  await fillPassword(page.getByLabel(/password/i), loginPassword);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL((u) => !u.pathname.includes('/auth'), { timeout: 30_000 });
  if (!/\/dashboard/.test(page.url())) await page.goto(`${BASE}/en/dashboard`);
}

async function openMap(page: Page) {
  const map = page.getByTestId('technician-map');
  await map.waitFor({ state: 'attached', timeout: 30_000 });
  await map.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await expect(map).toBeVisible({ timeout: 30_000 });
  return map;
}

async function shortRealtimeMove(page: Page, push: Awaited<ReturnType<typeof mockRealtime>>) {
  const carlos = page.locator(`[data-testid="tech-map-tech-dot"][data-tech-id="${TECHS[0].id}"]`);
  const start = TECHS[0];
  const dest = JOBS[0];
  for (let k = 1; k <= 3; k++) {
    const lat = +(start.lat + ((dest.lat - start.lat) * k) / 3).toFixed(6);
    const lng = +(start.lng + ((dest.lng - start.lng) * k) / 3).toFixed(6);
    await push('cadenza_technician_locations', 'UPDATE', locRow(0, lat, lng));
    await expect(carlos).toHaveAttribute('data-lat', lat.toFixed(6));
    await hold(page, 500);
  }
}

test.beforeAll(async () => {
  if (HAS_QA_ADMIN) {
    loginEmail = ADMIN_EMAIL;
    loginPassword = ADMIN_PASSWORD!;
    return;
  }
  admin = createClient(SUPABASE_URL!, SERVICE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await admin.auth.admin.createUser({
    email: SEEDED_EMAIL,
    password: SEEDED_PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: 'QA Map Owner', company_name: `QA Billing Tech Map ${RUN_ID}` },
  });
  expect(error, error?.message).toBeNull();
  const userId = data.user!.id;
  const periodEnd = new Date(Date.now() + 30 * 86_400_000).toISOString();
  const { error: subErr } = await admin.from('cadenza_billing_subscriptions').insert({
    user_id: userId,
    plan_id: STANDARD,
    status: 'active',
    provider: 'stripe',
    provider_subscription_id: `sub_qa_tm_${RUN_ID}`,
    current_period_start: new Date().toISOString(),
    current_period_end: periodEnd,
  });
  expect(subErr, subErr?.message).toBeNull();
  loginEmail = SEEDED_EMAIL;
  loginPassword = SEEDED_PASSWORD;
});

test.afterAll(async () => {
  for (const ctx of openContexts) await ctx.close().catch(() => {});
  if (admin) {
    await cleanupBillingQaUsers(admin, { emailPrefix: `qa-billing-${RUN_ID}` });
  }
});

test.describe('technician map (no Mapbox token)', () => {
  test.skip(TOKEN_SET, 'E2E_MAPBOX_TOKEN_SET=1 — Mapbox run');

  test('technician map shows live dots, pins and moves on realtime updates', async ({ browser }) => {
    test.setTimeout(120_000);
    const { page } = await openPage(browser);
    await mockRest(page);
    const push = await mockRealtime(page);

    await login(page);
    const map = await openMap(page);
    await expect(map).toHaveAttribute('data-provider', 'maplibre');
    await expect(page.getByTestId('tech-map-live')).toBeVisible({ timeout: 20_000 });

    const dots = page.getByTestId('tech-map-tech-dot');
    await expect(dots).toHaveCount(2, { timeout: 30_000 });
    await expect(page.getByTestId('tech-map-job-pin')).toHaveCount(4);
    await expect(page.getByTestId('tech-map-count')).toContainText('2 technicians · 4 stops');
    await page.mouse.move(640, 400);
    await page.mouse.wheel(0, 300);
    await hold(page, 600);

    const carlos = page.locator(`[data-testid="tech-map-tech-dot"][data-tech-id="${TECHS[0].id}"]`);
    const ana = page.locator(`[data-testid="tech-map-tech-dot"][data-tech-id="${TECHS[1].id}"]`);
    await expect(carlos).toHaveAttribute('data-status', 'en_route');
    await expect(ana).toHaveAttribute('data-status', 'in_progress');

    await carlos.hover();
    await expect(page.getByTestId('tech-map-tooltip').filter({ hasText: 'Carlos Méndez' })).toBeVisible();
    await hold(page, 800);
    await page.mouse.move(5, 5);

    const start = TECHS[0], dest = JOBS[0];
    for (let k = 1; k <= 5; k++) {
      const lat = +(start.lat + ((dest.lat - start.lat) * k) / 5).toFixed(6);
      const lng = +(start.lng + ((dest.lng - start.lng) * k) / 5).toFixed(6);
      await push('cadenza_technician_locations', 'UPDATE', locRow(0, lat, lng));
      await expect(carlos).toHaveAttribute('data-lat', lat.toFixed(6));
      await hold(page, 700);
    }
    await expect(carlos).toHaveAttribute('data-lng', dest.lng.toFixed(6));

    await push('cadenza_service_jobs', 'UPDATE', { id: 'j1', status: 'in_progress', technician_id: TECHS[0].id, route_order: 1, company_id: COMPANY });
    await expect(carlos).toHaveAttribute('data-status', 'in_progress');
    await hold(page, 800);

    await push('cadenza_service_jobs', 'UPDATE', { id: 'j3', status: 'completed', technician_id: TECHS[1].id, route_order: 1, company_id: COMPANY });
    await push('cadenza_service_jobs', 'UPDATE', { id: 'j4', status: 'completed', technician_id: TECHS[1].id, route_order: 2, company_id: COMPANY });
    await expect(ana).toHaveAttribute('data-status', 'completed');
    await expect(page.locator('[data-testid="tech-map-job-pin"][data-status="completed"]')).toHaveCount(2);
    await hold(page, 800);

    await push('cadenza_technician_locations', 'DELETE', { technician_id: TECHS[1].id, company_id: COMPANY });
    await expect(dots).toHaveCount(1);
    await hold(page, 1000);

    fs.mkdirSync('test-results', { recursive: true });
    await map.screenshot({ path: path.join('test-results', 'kan-162-1280.png') });
  });

  test('(d) 375px no horizontal overflow', async ({ browser }) => {
    test.setTimeout(90_000);
    const { page } = await openPage(browser, { width: 375, height: 800 });
    await mockRest(page);
    await mockRealtime(page);
    await login(page);
    const map = await openMap(page);
    await expect(map).toHaveAttribute('data-provider', 'maplibre');
    await expect(page.getByTestId('tech-map-tech-dot')).toHaveCount(2, { timeout: 30_000 });
    await expect(page.getByTestId('tech-map-job-pin')).toHaveCount(4);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(overflow).toBe(true);
    fs.mkdirSync('test-results', { recursive: true });
    await page.waitForTimeout(5000); // let OpenFreeMap tiles paint before the screenshot
    await map.screenshot({ path: path.join('test-results', 'kan-162-375.png') });
    await hold(page, 800);
  });
});

test.describe('technician map (Mapbox token stubbed)', () => {
  test.skip(!TOKEN_SET, 'E2E_MAPBOX_TOKEN_SET not set — MapLibre run');

  test('(b) Mapbox stub: provider mapbox, dots/pins, live, realtime move', async ({ browser }) => {
    test.setTimeout(120_000);
    const { page } = await openPage(browser);
    const seen = await stubMapbox(page);
    await mockRest(page);
    const push = await mockRealtime(page);

    await login(page);
    const map = await openMap(page);
    await expect(map).toHaveAttribute('data-provider', 'mapbox', { timeout: 30_000 });
    await expect(page.getByTestId('tech-map-live')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('tech-map-tech-dot')).toHaveCount(2, { timeout: 30_000 });
    await expect(page.getByTestId('tech-map-job-pin')).toHaveCount(4);
    await expect(page.getByTestId('tech-map-count')).toContainText('2 technicians · 4 stops');

    // Wait for stub style load so the screenshot is after the map finished loading.
    await expect.poll(() => seen.some((u) => /\/styles\/v1\//.test(u)), { timeout: 20_000 }).toBe(true);
    await hold(page, 1200);

    const carlos = page.locator(`[data-testid="tech-map-tech-dot"][data-tech-id="${TECHS[0].id}"]`);
    await carlos.hover();
    await expect(page.getByTestId('tech-map-tooltip').filter({ hasText: 'Carlos Méndez' })).toBeVisible();
    await hold(page, 600);
    await page.mouse.move(5, 5);

    await shortRealtimeMove(page, push);
    assertNoRealMapboxLeak(seen);

    fs.mkdirSync('test-results', { recursive: true });
    await map.screenshot({ path: path.join('test-results', 'kan-162-1280-mapbox.png') });
    await hold(page, 800);
  });

  test('(c) style 401 → fallback to MapLibre, markers + realtime survive', async ({ browser }) => {
    test.setTimeout(120_000);
    const { page } = await openPage(browser);
    const warns: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'warning') warns.push(msg.text());
    });
    await stubMapbox(page, { styleStatus: 401 });
    await mockRest(page);
    const push = await mockRealtime(page);

    await login(page);
    const map = await openMap(page);
    await expect.poll(async () => map.getAttribute('data-provider'), { timeout: 30_000 }).toBe('maplibre');
    await expect(page.getByTestId('tech-map-tech-dot')).toHaveCount(2, { timeout: 30_000 });
    await expect(page.getByTestId('tech-map-job-pin')).toHaveCount(4);
    await hold(page, 800);

    await shortRealtimeMove(page, push);

    const warnText = warns.join('\n');
    expect(warnText).toMatch(/Mapbox unavailable|falling back to MapLibre/i);
    expect(warnText).not.toContain(FAKE_TOKEN);
    await expect(map).not.toContainText(/standard map|fallback|MapLibre|Mapbox unavailable/i);

    fs.mkdirSync('test-results', { recursive: true });
    await map.screenshot({ path: path.join('test-results', 'kan-162-1280-fallback.png') });
    await hold(page, 800);
  });

  test('(c2) style 403 → fallback to MapLibre', async ({ browser }) => {
    test.setTimeout(90_000);
    const { page } = await openPage(browser);
    const warns: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'warning') warns.push(msg.text());
    });
    await stubMapbox(page, { styleStatus: 403 });
    await mockRest(page);
    await mockRealtime(page);

    await login(page);
    const map = await openMap(page);
    await expect.poll(async () => map.getAttribute('data-provider'), { timeout: 30_000 }).toBe('maplibre');
    await expect(page.getByTestId('tech-map-tech-dot')).toHaveCount(2, { timeout: 30_000 });
    await expect(page.getByTestId('tech-map-job-pin')).toHaveCount(4);
    const warnText = warns.join('\n');
    expect(warnText).toMatch(/falling back to MapLibre/i);
    expect(warnText).not.toContain(FAKE_TOKEN);
    await hold(page, 800);
  });

  test('(d) 375px Mapbox run: no overflow + screenshot', async ({ browser }) => {
    test.setTimeout(90_000);
    const { page } = await openPage(browser, { width: 375, height: 800 });
    const seen = await stubMapbox(page);
    await mockRest(page);
    await mockRealtime(page);
    await login(page);
    const map = await openMap(page);
    await expect(map).toHaveAttribute('data-provider', 'mapbox', { timeout: 30_000 });
    await expect(page.getByTestId('tech-map-tech-dot')).toHaveCount(2, { timeout: 30_000 });
    await expect(page.getByTestId('tech-map-job-pin')).toHaveCount(4);
    await expect.poll(() => seen.some((u) => /\/styles\/v1\//.test(u)), { timeout: 20_000 }).toBe(true);
    await hold(page, 1000);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(overflow).toBe(true);
    fs.mkdirSync('test-results', { recursive: true });
    await map.screenshot({ path: path.join('test-results', 'kan-162-375.png') });
    assertNoRealMapboxLeak(seen);
  });
});
