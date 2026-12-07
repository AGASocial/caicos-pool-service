/**
 * KAN-64 live status board E2E — Development only, QA / qa-billing tenants only.
 * No customer email/SMS, no real charges. Skips cleanly when seed env is missing.
 *
 * Seeds (service role): a paid-plan company (owner, two technicians, two routes, today's jobs in every
 * status plus one unassigned), a Free-plan company, and a foreign company whose job must never show.
 * Does not depend on the full-flow spec.
 */
import { test, expect, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { cleanupBillingQaUsers } from './helpers/billing-qa-cleanup';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const SUPABASE_URL = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const BASE_URL = process.env.PLAYWRIGHT_TEST_BASE_URL || 'http://localhost:3000';
const HAS_SERVICE = Boolean(SUPABASE_URL && SERVICE_KEY);

const RUN_ID = `ls${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}`;
const email = (suffix: string) => `qa-billing-${RUN_ID}-${suffix}@cadenzaops.com`;
const OWNER_EMAIL = email('owner');
const TECH_A_EMAIL = email('techa');
const FREE_EMAIL = email('free');
const OTHER_EMAIL = email('other');
const PASSWORD = `Qa!${crypto.randomBytes(18).toString('base64url')}`;
const STANDARD = 'plan_necessary_month';

const TECH_A_NAME = `QA Tech A ${RUN_ID}`;
const TECH_B_NAME = `QA Tech B ${RUN_ID}`;
const ROUTE_A_NAME = `QA Route A ${RUN_ID}`;
const ROUTE_B_NAME = `QA Route B ${RUN_ID}`;
const prop = (letter: string) => `QA Property ${letter} ${RUN_ID}`;
const FOREIGN_PROPERTY = `QA Foreign Property ${RUN_ID}`;
const FREE_PROPERTY = `QA Free Property ${RUN_ID}`;

/** Same America/Chicago business day the board queries. */
const businessToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });

test.describe.configure({ mode: 'serial' });
test.skip(!HAS_SERVICE, 'SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY required to seed QA data');

let admin: SupabaseClient | undefined;
let companyId = '';
let techAId = '';
let techBId = '';
let realtimeJobId = '';
let ownerState: Awaited<ReturnType<BrowserContext['storageState']>>;
let freeState: Awaited<ReturnType<BrowserContext['storageState']>>;
let techState: Awaited<ReturnType<BrowserContext['storageState']>>;
const openContexts: BrowserContext[] = [];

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

async function uiLogin(page: Page, userEmail: string) {
  await page.goto(`${BASE_URL}/en/auth/login`, { waitUntil: 'networkidle' });
  await page.getByLabel(/email/i).fill(userEmail);
  await fillSecret(page.getByLabel(/password/i), PASSWORD);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL((u) => !u.pathname.includes('/auth'), { timeout: 30_000 });
}

/** Logs in inside an unrecorded context so videos never include the login form. */
async function loginState(browser: Browser, userEmail: string) {
  const ctx = await browser.newContext({ extraHTTPHeaders: bypassHeaders });
  const page = await ctx.newPage();
  await uiLogin(page, userEmail);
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
      ? { recordVideo: { dir: 'test-results/kan64-video', size: { width: 1280, height: 800 } } }
      : {}),
  });
  openContexts.push(ctx);
  return { ctx, page: await ctx.newPage() };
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

async function createTechnician(userEmail: string, fullName: string, forCompanyId: string) {
  const { data, error } = await admin!.auth.admin.createUser({
    email: userEmail,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: fullName, company_id: forCompanyId, role: 'technician' },
  });
  expect(error, error?.message).toBeNull();
  const id = data.user!.id;
  await admin!
    .from('cadenza_profiles')
    .update({ company_id: forCompanyId, role: 'technician', full_name: fullName })
    .eq('id', id);
  return id;
}

async function createProperty(forCompanyId: string, name: string, address: string) {
  const { data, error } = await admin!
    .from('cadenza_properties')
    .insert({
      company_id: forCompanyId,
      customer_name: name,
      address,
      city: 'QA City',
      state: 'TX',
      zip: '00000',
      is_active: true,
      technician_pay: 40,
    })
    .select('id')
    .single();
  expect(error, error?.message).toBeNull();
  return data!.id as string;
}

async function createJob(row: {
  companyId: string;
  propertyId: string;
  routeId?: string | null;
  technicianId?: string | null;
  status: string;
  enRouteAt?: string | null;
}) {
  const { data, error } = await admin!
    .from('cadenza_service_jobs')
    .insert({
      company_id: row.companyId,
      property_id: row.propertyId,
      route_id: row.routeId ?? null,
      technician_id: row.technicianId ?? null,
      status: row.status,
      en_route_at: row.enRouteAt ?? null,
      job_source: 'ad_hoc',
      scheduled_date: businessToday(),
      estimated_duration_min: 30,
      has_paid_extras: false,
      send_paid_extra_report: false,
      is_deleted: false,
    })
    .select('id')
    .single();
  expect(error, error?.message).toBeNull();
  return data!.id as string;
}

async function createReport(
  jobId: string,
  forCompanyId: string,
  technicianId: string,
  times: { arrival_time?: string; departure_time?: string },
) {
  const { error } = await admin!.from('cadenza_service_reports').insert({
    job_id: jobId,
    company_id: forCompanyId,
    technician_id: technicianId,
    notes: 'QA live status seed',
    ...times,
  });
  expect(error, error?.message).toBeNull();
}

const minutesAgoIso = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

const board = (page: Page) => page.getByTestId('live-status-board');
const jobRow = (page: Page, propertyName: string) =>
  board(page).locator('[data-testid^="live-status-job-"]', { hasText: propertyName });

async function gotoDashboard(page: Page, locale = 'en') {
  await page.goto(`${BASE_URL}/${locale}/dashboard`, { waitUntil: 'networkidle' });
}

test.beforeAll(async ({ browser }) => {
  // Fail fast, before seeding anything, when the app under test is not reachable.
  const probe = await fetch(`${BASE_URL}/en/auth/login`, { headers: bypassHeaders }).catch(() => null);
  if (!probe?.ok) throw new Error(`App not reachable at ${BASE_URL}; nothing was seeded.`);

  admin = createClient(SUPABASE_URL!, SERVICE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Paid-plan company
  const owner = await createTenant(OWNER_EMAIL, `QA Billing Live Status ${RUN_ID}`, 'QA Owner');
  companyId = owner.companyId;
  const periodEnd = new Date(Date.now() + 30 * 86_400_000).toISOString();
  const { error: subErr } = await admin.from('cadenza_billing_subscriptions').insert({
    user_id: owner.userId,
    plan_id: STANDARD,
    status: 'active',
    provider: 'stripe',
    provider_subscription_id: `sub_qa_${RUN_ID}`,
    current_period_start: new Date().toISOString(),
    current_period_end: periodEnd,
  });
  expect(subErr, subErr?.message).toBeNull();

  techAId = await createTechnician(TECH_A_EMAIL, TECH_A_NAME, companyId);
  techBId = await createTechnician(email('techb'), TECH_B_NAME, companyId);

  const { data: routes, error: routesErr } = await admin
    .from('cadenza_routes')
    .insert([
      { company_id: companyId, name: ROUTE_A_NAME, technician_id: techAId, is_active: true, is_deleted: false },
      { company_id: companyId, name: ROUTE_B_NAME, technician_id: techBId, is_active: true, is_deleted: false },
    ])
    .select('id, name');
  expect(routesErr, routesErr?.message).toBeNull();
  const routeA = routes!.find((r) => r.name === ROUTE_A_NAME)!.id as string;
  const routeB = routes!.find((r) => r.name === ROUTE_B_NAME)!.id as string;

  const pA = await createProperty(companyId, prop('A'), '1 QA Way');
  const pB = await createProperty(companyId, prop('B'), '2 QA Way');
  const pC = await createProperty(companyId, prop('C'), '3 QA Way');
  const pD = await createProperty(companyId, prop('D'), '4 QA Way');
  const pE = await createProperty(companyId, prop('E'), '5 QA Way');
  const pF = await createProperty(companyId, prop('F'), '6 QA Way');
  const pG = await createProperty(companyId, prop('G'), '7 QA Way');

  // Technician A / Route A: pending, en_route, and the job flipped live in (b)
  await createJob({ companyId, propertyId: pA, routeId: routeA, technicianId: techAId, status: 'pending' });
  await createJob({
    companyId,
    propertyId: pB,
    routeId: routeA,
    technicianId: techAId,
    status: 'en_route',
    enRouteAt: new Date().toISOString(),
  });
  realtimeJobId = await createJob({ companyId, propertyId: pG, routeId: routeA, technicianId: techAId, status: 'pending' });

  // Technician B / Route B: in progress (+arrival), completed (+departure), cancelled
  const inProgress = await createJob({ companyId, propertyId: pC, routeId: routeB, technicianId: techBId, status: 'in_progress' });
  await createReport(inProgress, companyId, techBId, { arrival_time: minutesAgoIso(10) });
  const completed = await createJob({ companyId, propertyId: pD, routeId: routeB, technicianId: techBId, status: 'completed' });
  await createReport(completed, companyId, techBId, { arrival_time: minutesAgoIso(60), departure_time: minutesAgoIso(30) });
  await createJob({ companyId, propertyId: pE, routeId: routeB, technicianId: techBId, status: 'cancelled' });

  // Unassigned (no technician, no route)
  await createJob({ companyId, propertyId: pF, status: 'pending' });

  // Free-plan company (no paid subscription row)
  const free = await createTenant(FREE_EMAIL, `QA Billing Live Status Free ${RUN_ID}`, 'QA Free Owner');
  const pFree = await createProperty(free.companyId, FREE_PROPERTY, '8 QA Way');
  await createJob({ companyId: free.companyId, propertyId: pFree, status: 'pending' });

  // Foreign company: must never leak into the paid company's board
  const other = await createTenant(OTHER_EMAIL, `QA Billing Live Status Other ${RUN_ID}`, 'QA Other Owner');
  const pOther = await createProperty(other.companyId, FOREIGN_PROPERTY, '99 Foreign Way');
  await createJob({ companyId: other.companyId, propertyId: pOther, status: 'en_route', enRouteAt: new Date().toISOString() });

  ownerState = await loginState(browser, OWNER_EMAIL);
  freeState = await loginState(browser, FREE_EMAIL);
  techState = await loginState(browser, TECH_A_EMAIL);
});

test.afterAll(async () => {
  for (const ctx of openContexts) await ctx.close().catch(() => {});
  if (admin) {
    // cleanupBillingQaUsers soft-deletes jobs/properties/routes/reports for the QA companies and removes users.
    await cleanupBillingQaUsers(admin, { emailPrefix: `qa-billing-${RUN_ID}` });
  }
});

test('(a) paid owner sees today\'s jobs with the right badges, an Unassigned group, and plural counts', async ({ browser }) => {
  const { page } = await openAs(browser, ownerState);
  await gotoDashboard(page);

  await expect(board(page)).toBeVisible({ timeout: 30_000 });
  await expect(jobRow(page, prop('A'))).toBeVisible({ timeout: 20_000 });
  await expect(board(page).getByText('Real-time job status for today')).toBeVisible();

  await expect(jobRow(page, prop('A')).getByTestId('live-status-badge-pending')).toHaveText('Pending');
  const enRoute = jobRow(page, prop('B'));
  await expect(enRoute.getByTestId('live-status-badge-en_route')).toHaveText('On the way');
  await expect(enRoute).toContainText(/now|\dm ago/);
  const onSite = jobRow(page, prop('C'));
  await expect(onSite.getByTestId('live-status-badge-in_progress')).toHaveText('On site');
  await expect(onSite).toContainText(/\d+m ago/);
  const done = jobRow(page, prop('D'));
  await expect(done.getByTestId('live-status-badge-completed')).toHaveText('Done');
  await expect(done).toContainText(/\d+m ago/);
  await expect(jobRow(page, prop('E')).getByTestId('live-status-badge-cancelled')).toHaveText('Cancelled');

  const unassigned = page.getByTestId('live-status-group-unassigned');
  await expect(unassigned).toContainText('Unassigned');
  await expect(unassigned).toContainText('1 job');
  await expect(unassigned).not.toContainText('1 jobs');
  await expect(unassigned).toContainText(prop('F'));

  await expect(page.getByTestId(`live-status-group-${techAId}`)).toContainText('3 jobs');
  await expect(page.getByTestId(`live-status-group-${techBId}`)).toContainText('3 jobs');
  await hold(2000);

  // Accessible filters
  await expect(board(page).getByRole('combobox', { name: 'Filter by route' })).toBeVisible();
  await expect(board(page).getByRole('combobox', { name: 'Filter by technician' })).toBeVisible();

  // Screenshots (no overflow at 375)
  fs.mkdirSync('test-results', { recursive: true });
  await board(page).screenshot({ path: path.join('test-results', 'kan-64-1280.png') });
  await page.setViewportSize({ width: 375, height: 812 });
  await board(page).scrollIntoViewIfNeeded();
  await board(page).screenshot({ path: path.join('test-results', 'kan-64-375.png') });
  const overflow = await board(page).evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  const route = board(page).getByTestId('live-status-filter-route');
  expect((await route.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await hold(1500);
  await page.setViewportSize({ width: 1280, height: 800 });
});

test('(b) a job flipped to en route appears as On the way through Realtime without reload', async ({ browser }) => {
  const { page } = await openAs(browser, ownerState);
  await gotoDashboard(page);

  const row = jobRow(page, prop('G'));
  await expect(row.getByTestId('live-status-badge-pending')).toBeVisible({ timeout: 30_000 });
  // Give the Realtime channel a moment to finish subscribing before the write.
  await page.waitForTimeout(3000);
  await hold(1500);

  const { error } = await admin!
    .from('cadenza_service_jobs')
    .update({ status: 'en_route', en_route_at: new Date().toISOString() })
    .eq('id', realtimeJobId);
  expect(error, error?.message).toBeNull();

  await expect(row.getByTestId('live-status-badge-en_route')).toHaveText('On the way', { timeout: 30_000 });
  await expect(row.getByTestId('live-status-badge-pending')).toHaveCount(0);
  await hold(2000);
});

test('(c) route and technician filters narrow the list and clear', async ({ browser }) => {
  const { page } = await openAs(browser, ownerState);
  await gotoDashboard(page);
  await expect(jobRow(page, prop('A'))).toBeVisible({ timeout: 30_000 });
  const rows = board(page).locator('[data-testid^="live-status-job-"]');
  await expect(rows).toHaveCount(7);

  const routeFilter = board(page).getByTestId('live-status-filter-route');
  const techFilter = board(page).getByTestId('live-status-filter-technician');

  await routeFilter.selectOption({ label: ROUTE_B_NAME });
  await expect(rows).toHaveCount(3);
  await expect(jobRow(page, prop('C'))).toBeVisible();
  await expect(jobRow(page, prop('A'))).toHaveCount(0);
  await expect(page.getByTestId('live-status-group-unassigned')).toHaveCount(0);
  await hold(1500);

  await routeFilter.selectOption('all');
  await expect(rows).toHaveCount(7);

  await techFilter.selectOption({ label: TECH_A_NAME });
  await expect(rows).toHaveCount(3);
  await expect(jobRow(page, prop('A'))).toBeVisible();
  await expect(jobRow(page, prop('C'))).toHaveCount(0);
  await hold(1500);

  // Both filters that match nothing → empty message, not an error
  await routeFilter.selectOption({ label: ROUTE_B_NAME });
  await expect(rows).toHaveCount(0);
  await expect(board(page).getByText('No jobs scheduled for today')).toBeVisible();
  await expect(page.getByTestId('live-status-error')).toHaveCount(0);

  await routeFilter.selectOption('all');
  await techFilter.selectOption('all');
  await expect(rows).toHaveCount(7);
  await hold(1000);
});

test('(d) free-plan company sees the upgrade card and no property names', async ({ browser }) => {
  const { page } = await openAs(browser, freeState);
  await gotoDashboard(page);

  await expect(page.getByText('Upgrade to Standard or Pro to access the live status board')).toBeVisible({
    timeout: 30_000,
  });
  const upgrade = page.getByRole('link', { name: 'Upgrade Now' });
  await expect(upgrade).toBeVisible();
  await expect(upgrade).toHaveAttribute('href', /\/billing\/plans/);
  await expect(page.getByTestId('live-status-board')).toHaveCount(0);
  // The upgrade card itself carries no job data (other Today cards may still list the company's own jobs).
  const upgradeCard = page.locator('[data-slot="card"]', { has: upgrade });
  await expect(upgradeCard).not.toContainText(FREE_PROPERTY);
  await expect(page.locator('[data-testid^="live-status-job-"]')).toHaveCount(0);
  await expect(page.getByTestId('live-status-error')).toHaveCount(0);
  await hold(2000);
});

test('(e) a technician does not get the live status board on the dashboard', async ({ browser }) => {
  const { page } = await openAs(browser, techState);
  await gotoDashboard(page);
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByRole('heading').first()).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(2000);
  await expect(page.getByTestId('live-status-board')).toHaveCount(0);
  await expect(page.getByText('Live Status Board')).toHaveCount(0);
  await expect(page.getByText('Upgrade to Standard or Pro to access the live status board')).toHaveCount(0);
  await expect(page.locator('[data-testid^="live-status-job-"]')).toHaveCount(0);
});

test('(f) tenant isolation: another company\'s job never appears', async ({ browser }) => {
  const { page } = await openAs(browser, ownerState);
  await gotoDashboard(page);
  await expect(jobRow(page, prop('A'))).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(FOREIGN_PROPERTY)).toHaveCount(0);
  await expect(page.getByText(FREE_PROPERTY)).toHaveCount(0);
  await expect(board(page).locator('[data-testid^="live-status-job-"]')).toHaveCount(7);

  // A flip on the foreign company's job must not leak in through Realtime either.
  const { data: foreign } = await admin!
    .from('cadenza_properties')
    .select('id')
    .eq('customer_name', FOREIGN_PROPERTY)
    .single();
  await admin!
    .from('cadenza_service_jobs')
    .update({ status: 'in_progress' })
    .eq('property_id', foreign!.id as string);
  await page.waitForTimeout(3000);
  await expect(page.getByText(FOREIGN_PROPERTY)).toHaveCount(0);
});

test('(g1) plan-features 500 shows error + Retry (no board), then success on retry', async ({ browser }) => {
  const { page } = await openAs(browser, ownerState);
  let failing = true;
  await page.route('**/api/billing/plan-features', (route) =>
    failing ? route.fulfill({ status: 500, json: { error: 'QA injected failure' } }) : route.continue(),
  );

  await gotoDashboard(page);
  const error = page.getByTestId('live-status-error');
  await expect(error).toBeVisible({ timeout: 30_000 });
  await expect(error.getByRole('alert')).toHaveText("Couldn't load today's status.");
  await expect(page.getByTestId('live-status-board')).toHaveCount(0);
  await expect(page.getByText('Upgrade to Standard or Pro to access the live status board')).toHaveCount(0);
  await expect(page.locator('[data-testid^="live-status-job-"]')).toHaveCount(0);
  const retry = page.getByTestId('live-status-retry');
  await expect(retry).toHaveText('Retry');
  expect((await retry.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await hold(2000);

  failing = false;
  await retry.click();
  await expect(board(page)).toBeVisible({ timeout: 30_000 });
  await expect(jobRow(page, prop('A'))).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('live-status-error')).toHaveCount(0);
  await hold(2000);
});

test('(g2) cadenza_service_jobs 500 shows error + Retry (header and filters kept), then success on retry', async ({ browser }) => {
  const { page } = await openAs(browser, ownerState);
  let failing = true;
  await page.route(/\/rest\/v1\/cadenza_service_jobs/, (route) => {
    const req = route.request();
    const select = decodeURIComponent(new URL(req.url()).searchParams.get('select') ?? '');
    const isBoardQuery = req.method() === 'GET' && /en_route_at/.test(select);
    if (failing && isBoardQuery) {
      return route.fulfill({ status: 500, json: { message: 'QA injected failure' } });
    }
    return route.continue();
  });

  await gotoDashboard(page);
  const error = board(page).getByTestId('live-status-error');
  await expect(error).toBeVisible({ timeout: 30_000 });
  await expect(error.getByRole('alert')).toHaveText("Couldn't load today's status.");
  await expect(board(page).getByText('Live Status Board')).toBeVisible();
  await expect(board(page).getByTestId('live-status-filter-route')).toBeVisible();
  await expect(board(page).getByTestId('live-status-filter-technician')).toBeVisible();
  await expect(board(page).getByText('No jobs scheduled for today')).toHaveCount(0);
  await expect(page.locator('[data-testid^="live-status-job-"]')).toHaveCount(0);
  await hold(2000);

  failing = false;
  await board(page).getByTestId('live-status-retry').click();
  await expect(jobRow(page, prop('A'))).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('live-status-error')).toHaveCount(0);
  await hold(2000);
});
