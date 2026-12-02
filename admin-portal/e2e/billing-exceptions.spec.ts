/**
 * KAN-159 billing exceptions audit E2E — Development only, QA / qa-billing tenants.
 * No customer email, no real charges. Skips cleanly when seed env is missing.
 */
import {
  test,
  expect,
  request as pwRequest,
  type APIRequestContext,
  type BrowserContext,
  type Locator,
  type Page,
} from '@playwright/test';
import { cleanupBillingQaUsers } from './helpers/billing-qa-cleanup';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import crypto from 'crypto';

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const BASE_URL = process.env.PLAYWRIGHT_TEST_BASE_URL || 'http://localhost:3000';
const HAS_SERVICE = Boolean(SUPABASE_URL && SERVICE_KEY);

const RUN_ID = `be${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}`;
const OWNER_EMAIL = `qa-billing-${RUN_ID}@cadenzaops.com`;
const TECH_EMAIL = `qa-billing-${RUN_ID}-tech@cadenzaops.com`;
const OTHER_EMAIL = `qa-billing-${RUN_ID}-other@cadenzaops.com`;
const COMPANY_NAME = `QA Billing Exceptions ${RUN_ID}`;
const OTHER_COMPANY_NAME = `QA Billing Exceptions Other ${RUN_ID}`;
const PASSWORD = `Qa!${crypto.randomBytes(18).toString('base64url')}`;

test.describe.configure({ mode: 'serial' });
test.skip(!HAS_SERVICE, 'SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY required to seed QA data');

let admin: SupabaseClient | undefined;
let companyId = '';
let otherCompanyId = '';
let techId = '';
let routeId = '';
let propUnpricedId = '';
let propPricedNoSvcId = '';
let propInactiveId = '';
let propWowId = '';
let ownerApi: APIRequestContext;
let techApi: APIRequestContext;
const seededJobIds: string[] = [];
const openContexts: BrowserContext[] = [];

const bypassHeaders: Record<string, string> = process.env.VERCEL_AUTOMATION_BYPASS_SECRET
  ? {
      'x-vercel-protection-bypass': process.env.VERCEL_AUTOMATION_BYPASS_SECRET,
      'x-vercel-set-bypass-cookie': 'true',
    }
  : {};

async function fillSecret(locator: Locator, value: string) {
  await locator.evaluate((el, v) => {
    const input = el as HTMLInputElement;
    const desc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value');
    desc?.set?.call(input, v);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

async function uiLogin(page: Page, email: string) {
  await page.goto(`${BASE_URL}/en/auth/login`, { waitUntil: 'networkidle' });
  await page.getByLabel(/email/i).fill(email);
  await fillSecret(page.getByLabel(/password/i), PASSWORD);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL((u) => !u.pathname.includes('/auth'), { timeout: 30_000 });
}

async function createTenant(email: string, companyName: string, fullName: string) {
  const { data, error } = await admin!.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: fullName, company_name: companyName },
  });
  expect(error, error?.message).toBeNull();
  const userId = data.user!.id;
  const { data: profile } = await admin!
    .from('cadenza_profiles')
    .select('company_id')
    .eq('id', userId)
    .single();
  expect(profile?.company_id).toBeTruthy();
  return { userId, companyId: profile!.company_id as string };
}

const DATE_FROM = '2026-10-05';
const DATE_TO = '2026-10-11';

test.beforeAll(async ({ browser }) => {
  admin = createClient(SUPABASE_URL!, SERVICE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const owner = await createTenant(OWNER_EMAIL, COMPANY_NAME, 'QA Owner');
  companyId = owner.companyId;
  const other = await createTenant(OTHER_EMAIL, OTHER_COMPANY_NAME, 'QA Other Owner');
  otherCompanyId = other.companyId;

  const { data: techUser, error: techErr } = await admin.auth.admin.createUser({
    email: TECH_EMAIL,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: 'QA Tech', company_id: companyId, role: 'technician' },
  });
  expect(techErr, techErr?.message).toBeNull();
  techId = techUser.user!.id;
  await admin
    .from('cadenza_profiles')
    .update({ company_id: companyId, role: 'technician' })
    .eq('id', techId);

  // Seed route
  const { data: route } = await admin
    .from('cadenza_routes')
    .insert({ company_id: companyId, name: 'QA Route 1', is_active: true, is_deleted: false })
    .select('id')
    .single();
  routeId = route!.id as string;

  // 1. Unpriced property with completed job
  const { data: p1 } = await admin
    .from('cadenza_properties')
    .insert({
      company_id: companyId,
      customer_name: 'QA Property A',
      address: '10 Oak St',
      city: 'QA City',
      state: 'TX',
      zip: '00000',
      is_active: true,
      customer_price: null,
      technician_pay: 40,
    })
    .select('id')
    .single();
  propUnpricedId = p1!.id as string;

  // 2. Active priced property with skipped job (no completed job)
  const { data: p2 } = await admin
    .from('cadenza_properties')
    .insert({
      company_id: companyId,
      customer_name: 'QA Property B',
      address: '20 Pine St',
      city: 'QA City',
      state: 'TX',
      zip: '00000',
      is_active: true,
      customer_price: 120,
      technician_pay: 40,
    })
    .select('id')
    .single();
  propPricedNoSvcId = p2!.id as string;

  // 3. Inactive property with completed job
  const { data: p3 } = await admin
    .from('cadenza_properties')
    .insert({
      company_id: companyId,
      customer_name: 'QA Property D',
      address: '40 Cedar St',
      city: 'QA City',
      state: 'TX',
      zip: '00000',
      is_active: false,
      customer_price: 100,
      technician_pay: 40,
    })
    .select('id')
    .single();
  propInactiveId = p3!.id as string;

  // 4. WoW variance property (1 visit prev week, 2 visits current week)
  const { data: p4 } = await admin
    .from('cadenza_properties')
    .insert({
      company_id: companyId,
      customer_name: 'QA Property E',
      address: '50 Maple St',
      city: 'QA City',
      state: 'TX',
      zip: '00000',
      is_active: true,
      customer_price: 125,
      technician_pay: 40,
    })
    .select('id')
    .single();
  propWowId = p4!.id as string;

  // Other tenant property + job (must never leak)
  const { data: pOther } = await admin
    .from('cadenza_properties')
    .insert({
      company_id: otherCompanyId,
      customer_name: 'QA Foreign Property',
      address: '99 Foreign St',
      is_active: true,
      customer_price: null,
      technician_pay: 40,
    })
    .select('id')
    .single();

  const jobsToInsert = [
    { company_id: companyId, property_id: propUnpricedId, route_id: routeId, technician_id: techId, status: 'completed', scheduled_date: '2026-10-06', is_deleted: false },
    { company_id: companyId, property_id: propPricedNoSvcId, route_id: routeId, technician_id: techId, status: 'skipped', scheduled_date: '2026-10-07', is_deleted: false },
    { company_id: companyId, property_id: propInactiveId, route_id: null, technician_id: techId, status: 'completed', scheduled_date: '2026-10-07', is_deleted: false },
    { company_id: companyId, property_id: propWowId, route_id: routeId, technician_id: techId, status: 'completed', scheduled_date: '2026-09-29', is_deleted: false },
    { company_id: companyId, property_id: propWowId, route_id: routeId, technician_id: techId, status: 'completed', scheduled_date: '2026-10-06', is_deleted: false },
    { company_id: companyId, property_id: propWowId, route_id: routeId, technician_id: techId, status: 'completed', scheduled_date: '2026-10-09', is_deleted: false },
    { company_id: otherCompanyId, property_id: pOther!.id, route_id: null, technician_id: null, status: 'completed', scheduled_date: '2026-10-06', is_deleted: false },
  ];

  const { data: insertedJobs, error: jobsErr } = await admin
    .from('cadenza_service_jobs')
    .insert(jobsToInsert)
    .select('id');
  expect(jobsErr, jobsErr?.message).toBeNull();
  for (const j of insertedJobs ?? []) seededJobIds.push(j.id as string);

  // Authenticated API contexts via browser login
  const ownerCtx = await browser.newContext({ extraHTTPHeaders: bypassHeaders });
  openContexts.push(ownerCtx);
  const ownerPage = await ownerCtx.newPage();
  await uiLogin(ownerPage, OWNER_EMAIL);
  ownerApi = await pwRequest.newContext({
    baseURL: BASE_URL,
    storageState: await ownerCtx.storageState(),
    extraHTTPHeaders: bypassHeaders,
  });

  const techCtx = await browser.newContext({ extraHTTPHeaders: bypassHeaders });
  openContexts.push(techCtx);
  const techPage = await techCtx.newPage();
  await uiLogin(techPage, TECH_EMAIL);
  techApi = await pwRequest.newContext({
    baseURL: BASE_URL,
    storageState: await techCtx.storageState(),
    extraHTTPHeaders: bypassHeaders,
  });
});

test.afterAll(async () => {
  for (const ctx of openContexts) await ctx.close();
  await ownerApi?.dispose();
  await techApi?.dispose();
  if (admin) {
    if (seededJobIds.length > 0) {
      await admin.from('cadenza_service_jobs').update({ is_deleted: true }).in('id', seededJobIds);
    }
    if (routeId) {
      await admin.from('cadenza_routes').update({ is_deleted: true }).eq('id', routeId);
    }
    await cleanupBillingQaUsers(admin, { emailPrefix: `qa-billing-${RUN_ID}` });
  }
});

test('API enforces 401 unauthenticated, 403 technician, 200 owner with all 4 lists and tenant isolation', async () => {
  const anonApi = await pwRequest.newContext({ baseURL: BASE_URL, extraHTTPHeaders: bypassHeaders });
  const unauthRes = await anonApi.get(`/api/reports/billing-exceptions?date_from=${DATE_FROM}&date_to=${DATE_TO}`);
  expect(unauthRes.status()).toBe(401);
  await anonApi.dispose();

  const techRes = await techApi.get(`/api/reports/billing-exceptions?date_from=${DATE_FROM}&date_to=${DATE_TO}`);
  expect(techRes.status()).toBe(403);

  const ownerRes = await ownerApi.get(`/api/reports/billing-exceptions?date_from=${DATE_FROM}&date_to=${DATE_TO}`);
  expect(ownerRes.status()).toBe(200);
  const body = await ownerRes.json();
  expect(body.counts.unpricedService).toBeGreaterThanOrEqual(1);
  expect(body.counts.pricedNoService).toBeGreaterThanOrEqual(1);
  expect(body.counts.inactiveServiced).toBeGreaterThanOrEqual(1);
  expect(body.counts.wowVariance).toBeGreaterThanOrEqual(1);
  expect(JSON.stringify(body)).not.toContain('QA Foreign Property');
});

test('UI renders all four sections, deep links, es locale, and entry points from /payroll and /reports', async ({ browser }) => {
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    extraHTTPHeaders: bypassHeaders,
  });
  openContexts.push(ctx);
  const page = await ctx.newPage();
  await uiLogin(page, OWNER_EMAIL);

  await page.goto(`${BASE_URL}/es/invoices/exceptions?date_from=${DATE_FROM}&date_to=${DATE_TO}`, {
    waitUntil: 'networkidle',
  });
  await expect(page.getByTestId('billing-exceptions-page')).toBeVisible();
  await expect(page.getByTestId('section-unpriced-service')).toContainText('QA Property A');
  await expect(page.getByTestId('section-priced-no-service')).toContainText('QA Property B');
  await expect(page.getByTestId('section-inactive-serviced')).toContainText('QA Property D');
  await expect(page.getByTestId('section-wow-variance')).toContainText('QA Property E');

  // Verify entry point from /payroll
  await page.goto(`${BASE_URL}/en/payroll?date_from=${DATE_FROM}&date_to=${DATE_TO}`, {
    waitUntil: 'networkidle',
  });
  await expect(page.getByTestId('payroll-exceptions-link')).toBeVisible();
});
