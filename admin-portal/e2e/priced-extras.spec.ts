/**
 * Priced extras on jobs E2E — KAN-157 (extra customer price + extra technician pay on a job).
 *
 * Amounts are company-scoped and office-only; nothing here shares data across companies. Uses
 * ephemeral qa-billing-* tenants (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY) and seeds data
 * directly. Seeded properties have no customer email and the paid-extras flags stay off, so no
 * customer email is sent; nothing is charged. Skips cleanly when env vars are missing or the
 * KAN-157 migration (cadenza_service_jobs.extra_customer_price / extra_technician_pay) is not
 * applied. Set RECORD_VIDEO=1 (and optionally PLAYWRIGHT_VIDEO=on) to save video;
 * default dir is test-results/kan157-video (symlink/redirect onto /Volumes/extension locally).
 *
 * AC coverage: AC-1 (office sets amounts at create / dispatch and on the job detail, saved while
 * closing and after close, cleared back to null; technician cannot see or change them),
 * AC-2 (payroll JSON and CSV show the amounts for the job's scheduled_date; null stays empty;
 * another company's identical job never appears), AC-3 (401 unauthenticated, 400 on negative or
 * over-precise values with nothing written, foreign company 404, flags unchanged).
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
import { cleanupBillingQaUsers } from './helpers/billing-qa-cleanup';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import crypto from 'crypto';

const SUPABASE_URL = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const BASE_URL = process.env.PLAYWRIGHT_TEST_BASE_URL || 'http://localhost:3000';

const HAS_SERVICE = Boolean(SUPABASE_URL && SERVICE_KEY);

const RUN_ID = `pe${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}`;
const OWNER_EMAIL = `qa-billing-${RUN_ID}@cadenzaops.com`;
const TECH_EMAIL = `qa-billing-${RUN_ID}-tech@cadenzaops.com`;
const OTHER_EMAIL = `qa-billing-${RUN_ID}-other@cadenzaops.com`;
const COMPANY_NAME = `QA Billing Extras ${RUN_ID}`;
const OTHER_COMPANY_NAME = `QA Billing Extras Other ${RUN_ID}`;
const PASSWORD = `Qa!${crypto.randomBytes(18).toString('base64url')}`;

/** A date far from any real data; payroll is queried for exactly this day. */
const JOB_DATE = '2031-03-15';
const OTHER_DATE = '2031-03-16';

test.describe.configure({ mode: 'serial' });
test.skip(!HAS_SERVICE, 'SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY required to seed job data');

let admin: SupabaseClient | undefined;
let companyId = '';
let otherCompanyId = '';
let techId = '';
let otherOwnerId = '';
let schemaReady = false;
let ownerApi: APIRequestContext;
let techApi: APIRequestContext;
let otherApi: APIRequestContext;
const openContexts: BrowserContext[] = [];

let propertyId = '';
let propertyName = '';
let foreignPropertyId = '';
let foreignJobId = '';
let uiJobId = ''; // created through the new-job form
let apiJobId = ''; // created through the API, completed with amounts
let plainJobId = ''; // completed, no amounts (payroll null row)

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

async function ownerPage(browser: Browser): Promise<Page> {
  const ctx = await browser.newContext({
    ...(process.env.RECORD_VIDEO
      ? {
          recordVideo: {
            dir: process.env.KAN157_VIDEO_DIR || 'test-results/kan157-video',
            size: { width: 1280, height: 800 },
          },
          viewport: { width: 1280, height: 800 },
        }
      : {}),
  });
  openContexts.push(ctx);
  return ctx.newPage();
}

async function uiLogin(page: Page) {
  await page.goto(`${BASE_URL}/en/auth/login`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  await page.getByLabel(/email/i).fill(OWNER_EMAIL);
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
    .select('company_id, role')
    .eq('id', userId)
    .single();
  expect(profile?.role).toBe('owner');
  return { userId, companyId: profile!.company_id as string };
}

async function createTechnician(email: string, fullName: string, forCompany: string) {
  const { data, error } = await admin!.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: fullName, company_id: forCompany, role: 'technician' },
  });
  expect(error, error?.message).toBeNull();
  return data.user!.id;
}


/** Default visit reasons if the signup trigger did not seed them. */
async function seedVisitReasons(forCompany: string) {
  const { count, error: countError } = await admin!
    .from('cadenza_visit_reasons')
    .select('id', { count: 'exact', head: true })
    .eq('company_id', forCompany);
  expect(countError, countError?.message).toBeNull();
  if ((count ?? 0) > 0) return;
  const { error } = await admin!.from('cadenza_visit_reasons').insert([
    { company_id: forCompany, slug: 'routine', label: 'Routine service', sort_order: 0 },
    { company_id: forCompany, slug: 'repair', label: 'Repair', sort_order: 10 },
  ]);
  expect(error, error?.message).toBeNull();
}

/** No customer_email on purpose: nothing seeded here can ever be emailed. */
async function seedProperty(forCompany: string, name: string, address: string): Promise<string> {
  const { data, error } = await admin!
    .from('cadenza_properties')
    .insert({
      company_id: forCompany,
      customer_name: name,
      address,
      city: 'Austin',
      state: 'TX',
      zip: '78701',
      pool_type: 'residential',
      is_active: true,
    })
    .select('id')
    .single();
  expect(error, error?.message).toBeNull();
  return data!.id as string;
}

async function loginApi(email: string): Promise<APIRequestContext> {
  const ctx = await pwRequest.newContext({ baseURL: BASE_URL, extraHTTPHeaders: bypassHeaders });
  const login = await ctx.post('/api/auth/login', { data: { email, password: PASSWORD } });
  expect(login.status(), await login.text()).toBe(200);
  return ctx;
}

type StoredJob = {
  extra_customer_price: number | null;
  extra_technician_pay: number | null;
  has_paid_extras: boolean;
  send_paid_extra_report: boolean;
  status: string;
  notes: string | null;
};

async function readJob(jobId: string): Promise<StoredJob> {
  const { data, error } = await admin!
    .from('cadenza_service_jobs')
    .select('extra_customer_price, extra_technician_pay, has_paid_extras, send_paid_extra_report, status, notes')
    .eq('id', jobId)
    .single();
  expect(error, error?.message).toBeNull();
  const row = data as Record<string, unknown>;
  const num = (v: unknown) => (v == null ? null : Number(v));
  return {
    extra_customer_price: num(row.extra_customer_price),
    extra_technician_pay: num(row.extra_technician_pay),
    has_paid_extras: Boolean(row.has_paid_extras),
    send_paid_extra_report: Boolean(row.send_paid_extra_report),
    status: String(row.status),
    notes: (row.notes as string | null) ?? null,
  };
}

async function jobCount(forCompany: string): Promise<number> {
  const { count } = await admin!
    .from('cadenza_service_jobs')
    .select('id', { count: 'exact', head: true })
    .eq('company_id', forCompany);
  return count ?? 0;
}

type PayrollJson = {
  rows: Array<{
    date: string;
    customer: string;
    extra_customer_price: number | null;
    extra_technician_pay: number | null;
  }>;
};

async function payrollJson(api: APIRequestContext, from = JOB_DATE, to = JOB_DATE): Promise<PayrollJson> {
  const res = await api.get(`/api/reports/jobs/payroll?date_from=${from}&date_to=${to}&format=json`);
  expect(res.status(), await res.text()).toBe(200);
  return (await res.json()) as PayrollJson;
}

test.beforeAll(async () => {
  admin = createClient(SUPABASE_URL!, SERVICE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Schema probe: skip cleanly if the KAN-157 migration is not applied.
  const columns = await admin
    .from('cadenza_service_jobs')
    .select('id, extra_customer_price, extra_technician_pay')
    .limit(1);
  schemaReady = !columns.error;
  if (!schemaReady) {
    console.warn('KAN-157 migration not applied; E2E tests will be skipped');
    return;
  }

  const owner = await createTenant(OWNER_EMAIL, COMPANY_NAME, 'QA Extras Owner');
  companyId = owner.companyId;
  techId = await createTechnician(TECH_EMAIL, 'QA Extras Tech', companyId);

  const other = await createTenant(OTHER_EMAIL, OTHER_COMPANY_NAME, 'QA Extras Other Owner');
  otherCompanyId = other.companyId;
  otherOwnerId = other.userId;

  // New companies should get default visit reasons from handle_new_user, but
  // admin.createUser does not always fire that seed. Guarantee at least one
  // reason so the existing dispatch form can be submitted (no new screens).
  await seedVisitReasons(companyId);
  await seedVisitReasons(otherCompanyId);

  propertyName = `QA Extras Prop ${RUN_ID}`;
  propertyId = await seedProperty(companyId, propertyName, '301 Test Pool Lane');
  foreignPropertyId = await seedProperty(otherCompanyId, `QA Extras Foreign ${RUN_ID}`, '999 Other Tenant Way');

  // A job in another company on the same date with the same amounts: must never leak.
  const { data: foreign, error } = await admin
    .from('cadenza_service_jobs')
    .insert({
      company_id: otherCompanyId,
      property_id: foreignPropertyId,
      technician_id: otherOwnerId,
      scheduled_date: JOB_DATE,
      status: 'completed',
      job_source: 'ad_hoc',
      extra_customer_price: 20,
      extra_technician_pay: 12.5,
    })
    .select('id')
    .single();
  expect(error, error?.message).toBeNull();
  foreignJobId = foreign!.id as string;

  ownerApi = await loginApi(OWNER_EMAIL);
  techApi = await loginApi(TECH_EMAIL);
  otherApi = await loginApi(OTHER_EMAIL);
});

test.beforeEach(() => {
  test.skip(!schemaReady, 'KAN-157 migration not applied (job extra amount columns missing)');
});

test.afterAll(async () => {
  await Promise.all(openContexts.map((c) => c.close().catch(() => {})));
  await Promise.all([ownerApi?.dispose(), techApi?.dispose(), otherApi?.dispose()]);
  if (!admin) return;
  await cleanupBillingQaUsers(admin, { emailPrefix: `qa-billing-${RUN_ID}` });
});

test('AC-1: office sets both amounts on the dispatch form; job detail shows them after reload', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const page = await ownerPage(browser);
  await uiLogin(page);
  await page.goto(`${BASE_URL}/en/jobs/new?mode=dispatch`, { waitUntil: 'networkidle' });

  await expect(page.getByTestId('extra-customer-price')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('extra-technician-pay')).toBeVisible();
  await expect(page.getByTestId('extra-customer-price')).toHaveValue('');

  // Options load asynchronously; wait for the seeded property, the technician and a visit reason.
  await expect(page.locator(`#property_id option[value="${propertyId}"]`)).toHaveCount(1, { timeout: 30_000 });
  await expect(page.locator(`#technician_id option[value="${techId}"]`)).toHaveCount(1, { timeout: 30_000 });
  await expect.poll(async () => page.locator('#visit_kind_id option').count(), { timeout: 30_000 }).toBeGreaterThan(1);
  await page.locator('#property_id').selectOption(propertyId);
  await page.locator('#technician_id').selectOption(techId);
  await page.locator('#visit_kind_id').selectOption({ index: 1 });
  await page.locator('#scheduled_date').fill(JOB_DATE);
  await page.getByTestId('extra-customer-price').fill('20');
  await page.getByTestId('extra-technician-pay').fill('12.50');
  await expect(page.getByTestId('extra-customer-price-display')).toHaveText('$20.00');
  await page.getByRole('button', { name: /^save$/i }).click();
  await page.waitForURL(/\/jobs\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  uiJobId = page.url().split('/').pop()!;

  const stored = await readJob(uiJobId);
  expect(stored).toMatchObject({
    extra_customer_price: 20,
    extra_technician_pay: 12.5,
    has_paid_extras: false,
    send_paid_extra_report: false,
  });
  const { data: row } = await admin!.from('cadenza_service_jobs').select('company_id').eq('id', uiJobId).single();
  expect(row?.company_id).toBe(companyId);

  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.getByTestId('extra-customer-price')).toHaveValue('20.00', { timeout: 30_000 });
  await expect(page.getByTestId('extra-technician-pay')).toHaveValue('12.50');
  await expect(page.getByTestId('extra-customer-price-display')).toHaveText('$20.00');
  await expect(page.getByTestId('extra-technician-pay-display')).toHaveText('$12.50');
});

test('AC-1: office edits amounts on job detail, saves while closing, then changes and clears them', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const page = await ownerPage(browser);
  await uiLogin(page);
  await page.goto(`${BASE_URL}/en/jobs/${uiJobId}`, { waitUntil: 'networkidle' });

  // Change one amount and close the job in the same save.
  await expect(page.getByTestId('extra-customer-price')).toHaveValue('20.00', { timeout: 30_000 });
  await page.getByTestId('extra-customer-price').fill('25.25');
  await page.locator('select:has(option[value="completed"])').selectOption('completed');
  await page.getByTestId('job-save').click();
  await expect.poll(async () => (await readJob(uiJobId)).status, { timeout: 30_000 }).toBe('completed');
  expect(await readJob(uiJobId)).toMatchObject({
    extra_customer_price: 25.25,
    extra_technician_pay: 12.5,
    has_paid_extras: false,
    send_paid_extra_report: false,
  });

  // After close: change the pay, clear the customer price.
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.getByTestId('extra-customer-price')).toHaveValue('25.25', { timeout: 30_000 });
  await page.getByTestId('extra-customer-price').fill('');
  await page.getByTestId('extra-technician-pay').fill('15');
  await page.getByTestId('job-save').click();
  await expect
    .poll(async () => (await readJob(uiJobId)).extra_technician_pay, { timeout: 30_000 })
    .toBe(15);
  expect(await readJob(uiJobId)).toMatchObject({
    extra_customer_price: null,
    extra_technician_pay: 15,
    status: 'completed',
    has_paid_extras: false,
    send_paid_extra_report: false,
  });

  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.getByTestId('extra-customer-price')).toHaveValue('', { timeout: 30_000 });
  await expect(page.getByTestId('extra-technician-pay')).toHaveValue('15.00');
});

test('AC-1/AC-3: API create + patch + clear; flags never move when only amounts are written', async () => {
  const created = await ownerApi.post('/api/jobs', {
    data: {
      property_id: propertyId,
      technician_id: techId,
      scheduled_date: JOB_DATE,
      job_source: 'ad_hoc',
      extra_customer_price: 40,
      extra_technician_pay: 22.75,
    },
  });
  expect(created.status(), await created.text()).toBe(200);
  const createdBody = (await created.json()) as { id: string; extra_customer_price: number };
  apiJobId = createdBody.id;
  expect(createdBody.extra_customer_price).toBe(40);
  expect(await readJob(apiJobId)).toMatchObject({
    extra_customer_price: 40,
    extra_technician_pay: 22.75,
    has_paid_extras: false,
    send_paid_extra_report: false,
  });

  // Complete with changed amounts in the same PATCH.
  const closed = await ownerApi.patch(`/api/jobs/${apiJobId}`, {
    data: { status: 'completed', extra_customer_price: 45, extra_technician_pay: 25 },
  });
  expect(closed.status(), await closed.text()).toBe(200);
  expect(await readJob(apiJobId)).toMatchObject({
    status: 'completed',
    extra_customer_price: 45,
    extra_technician_pay: 25,
    has_paid_extras: false,
    send_paid_extra_report: false,
  });

  // Amount-only writes after close; null clears.
  const cleared = await ownerApi.patch(`/api/jobs/${apiJobId}`, { data: { extra_customer_price: null } });
  expect(cleared.status(), await cleared.text()).toBe(200);
  const reset = await ownerApi.patch(`/api/jobs/${apiJobId}`, { data: { extra_customer_price: 45.5 } });
  expect(reset.status(), await reset.text()).toBe(200);
  expect(await readJob(apiJobId)).toMatchObject({
    extra_customer_price: 45.5,
    extra_technician_pay: 25,
    has_paid_extras: false,
    send_paid_extra_report: false,
  });

  // The flags are only ever changed by their own fields.
  const flagged = await ownerApi.patch(`/api/jobs/${apiJobId}`, { data: { has_paid_extras: true } });
  expect(flagged.status()).toBe(200);
  const amountAgain = await ownerApi.patch(`/api/jobs/${apiJobId}`, { data: { extra_technician_pay: 26 } });
  expect(amountAgain.status()).toBe(200);
  expect(await readJob(apiJobId)).toMatchObject({
    extra_technician_pay: 26,
    has_paid_extras: true,
    send_paid_extra_report: false,
  });
  const unflag = await ownerApi.patch(`/api/jobs/${apiJobId}`, { data: { has_paid_extras: false } });
  expect(unflag.status()).toBe(200);
  expect((await readJob(apiJobId)).has_paid_extras).toBe(false);

  // A completed job with no amounts at all: payroll must still list it with empty extras.
  const plain = await ownerApi.post('/api/jobs', {
    data: {
      property_id: propertyId,
      technician_id: techId,
      scheduled_date: JOB_DATE,
      job_source: 'ad_hoc',
      status: 'completed',
    },
  });
  expect(plain.status(), await plain.text()).toBe(200);
  plainJobId = ((await plain.json()) as { id: string }).id;
  expect(await readJob(plainJobId)).toMatchObject({ extra_customer_price: null, extra_technician_pay: null });
});

test('AC-2: payroll JSON and CSV carry the amounts for the job date; other companies never appear', async () => {
  const json = await payrollJson(ownerApi);
  const mine = json.rows.filter((r) => r.customer === propertyName);
  // ui job (customer price cleared, pay 15), api job (45.5 / 26), plain job (both null)
  expect(mine).toHaveLength(3);
  expect(mine.every((r) => r.date === JOB_DATE)).toBe(true);
  const pairs = mine.map((r) => [r.extra_customer_price, r.extra_technician_pay]);
  expect(pairs).toEqual(expect.arrayContaining([[null, 15], [45.5, 26], [null, null]]));
  // Another company's identical $20 / $12.50 job on the same date is not in this payroll.
  expect(json.rows.some((r) => r.extra_customer_price === 20 && r.extra_technician_pay === 12.5)).toBe(false);
  expect(JSON.stringify(json)).not.toContain('QA Extras Foreign');

  const csvRes = await ownerApi.get(`/api/reports/jobs/payroll?date_from=${JOB_DATE}&date_to=${JOB_DATE}`);
  expect(csvRes.status()).toBe(200);
  expect(csvRes.headers()['content-type']).toContain('text/csv');
  const lines = (await csvRes.text()).replace(/^\uFEFF/, '').split('\r\n').filter(Boolean);
  // KAN-158 prepends Route + property rates and appends totals; extras stay in the middle.
  expect(lines[0]).toContain('Extra Customer Price');
  expect(lines[0]).toContain('Extra Technician Pay');
  expect(lines[0]).toMatch(
    /Extra Customer Price,Extra Technician Pay,Customer Total,Technician Total$/,
  );
  const mineCsv = lines.slice(1).filter((l) => l.includes(propertyName));
  expect(mineCsv).toHaveLength(3);
  expect(mineCsv.some((l) => /,,,45\.50,26\.00,45\.50,26\.00$/.test(l))).toBe(true);
  expect(mineCsv.some((l) => /,,,,15\.00,0\.00,15\.00$/.test(l))).toBe(true);
  expect(mineCsv.some((l) => /,,,,0\.00,0\.00$/.test(l))).toBe(true);
  expect(lines.join('\n')).not.toContain('QA Extras Foreign');

  // Payroll keys off the job date: a different day has none of these rows.
  const otherDay = await payrollJson(ownerApi, OTHER_DATE, OTHER_DATE);
  expect(otherDay.rows.filter((r) => r.customer === propertyName)).toHaveLength(0);

  // The other company sees only its own job.
  const theirs = await payrollJson(otherApi);
  expect(theirs.rows).toHaveLength(1);
  expect(theirs.rows[0]).toMatchObject({ extra_customer_price: 20, extra_technician_pay: 12.5 });
  expect(JSON.stringify(theirs)).not.toContain(propertyName);

  // Moving the job date moves the payroll row (scheduled_date, not some other clock).
  const moved = await ownerApi.patch(`/api/jobs/${plainJobId}`, {
    data: { scheduled_date: OTHER_DATE, extra_customer_price: 5 },
  });
  expect(moved.status(), await moved.text()).toBe(200);
  const movedDay = await payrollJson(ownerApi, OTHER_DATE, OTHER_DATE);
  expect(movedDay.rows.filter((r) => r.customer === propertyName)).toEqual([
    expect.objectContaining({ date: OTHER_DATE, extra_customer_price: 5, extra_technician_pay: null }),
  ]);
  expect((await payrollJson(ownerApi)).rows.filter((r) => r.customer === propertyName)).toHaveLength(2);
});

test('AC-1/AC-3: technician cannot see or change the amounts', async () => {
  // Technician needs a route to see jobs (existing scope rule); no amounts are involved.
  const { data: route, error } = await admin!
    .from('cadenza_routes')
    .insert({ company_id: companyId, name: `QA Extras Route ${RUN_ID}`, technician_id: techId })
    .select('id')
    .single();
  expect(error, error?.message).toBeNull();
  expect(route?.id).toBeTruthy();

  const before = await readJob(apiJobId);

  // Read: detail never includes either field (the job is assigned to this technician).
  const detail = await techApi.get(`/api/jobs/${apiJobId}`);
  expect(detail.status(), await detail.text()).toBe(200);
  const detailText = await detail.text();
  expect(detailText).toContain(apiJobId);
  expect(detailText).not.toContain('extra_customer_price');
  expect(detailText).not.toContain('extra_technician_pay');

  // Read: list payloads (list and detail field sets) never include them either.
  for (const fields of ['', '&fields=detail']) {
    const list = await techApi.get(`/api/jobs?date_from=${JOB_DATE}&date_to=${JOB_DATE}${fields}`);
    expect(list.status(), await list.text()).toBe(200);
    const text = await list.text();
    expect(text).not.toContain('extra_customer_price');
    expect(text).not.toContain('extra_technician_pay');
  }

  // Write: 403 and nothing changes.
  for (const data of [
    { extra_customer_price: 999 },
    { extra_technician_pay: 999 },
    { extra_customer_price: null },
    { notes: 'tech attempt', extra_technician_pay: 1 },
  ]) {
    const res = await techApi.patch(`/api/jobs/${apiJobId}`, { data });
    expect(res.status(), JSON.stringify(data)).toBe(403);
  }
  const jobsBefore = await jobCount(companyId);
  const create = await techApi.post('/api/jobs', {
    data: { property_id: propertyId, scheduled_date: JOB_DATE, extra_customer_price: 1 },
  });
  expect(create.status()).toBe(403);
  expect(await jobCount(companyId)).toBe(jobsBefore);
  expect(await readJob(apiJobId)).toEqual(before);

  // Payroll is office-only (report:view).
  const payroll = await techApi.get(`/api/reports/jobs/payroll?date_from=${JOB_DATE}&date_to=${JOB_DATE}&format=json`);
  expect(payroll.status()).toBe(403);
});

test('AC-3: negative or over-precise amounts are 400 and write nothing', async () => {
  const before = await readJob(apiJobId);
  const jobsBefore = await jobCount(companyId);

  for (const bad of [
    { extra_customer_price: -1 },
    { extra_technician_pay: -0.01 },
    { extra_customer_price: 1.234 },
    { extra_technician_pay: 'abc' },
    { extra_customer_price: '12' },
    { extra_customer_price: 10, extra_technician_pay: -5 },
  ]) {
    const patch = await ownerApi.patch(`/api/jobs/${apiJobId}`, { data: { notes: 'must not stick', ...bad } });
    expect(patch.status(), JSON.stringify(bad)).toBe(400);
    const post = await ownerApi.post('/api/jobs', {
      data: { property_id: propertyId, scheduled_date: JOB_DATE, job_source: 'ad_hoc', ...bad },
    });
    expect(post.status(), JSON.stringify(bad)).toBe(400);
  }

  expect(await readJob(apiJobId)).toEqual(before);
  expect(await jobCount(companyId)).toBe(jobsBefore);
});

test("AC-3: unauthenticated calls return 401; another company's job is 404 and untouched", async () => {
  const anon = await pwRequest.newContext({ baseURL: BASE_URL, extraHTTPHeaders: bypassHeaders });
  const jobsBefore = await jobCount(companyId);
  const before = await readJob(apiJobId);
  try {
    expect(
      (
        await anon.post('/api/jobs', {
          data: { property_id: propertyId, scheduled_date: JOB_DATE, extra_customer_price: 1 },
        })
      ).status(),
    ).toBe(401);
    expect((await anon.patch(`/api/jobs/${apiJobId}`, { data: { extra_customer_price: 1 } })).status()).toBe(401);
    expect((await anon.get(`/api/jobs/${apiJobId}`)).status()).toBe(401);
    expect(
      (await anon.get(`/api/reports/jobs/payroll?date_from=${JOB_DATE}&date_to=${JOB_DATE}&format=json`)).status(),
    ).toBe(401);
    expect((await anon.get(`/api/reports/jobs/payroll?date_from=${JOB_DATE}&date_to=${JOB_DATE}`)).status()).toBe(401);
  } finally {
    await anon.dispose();
  }
  expect(await jobCount(companyId)).toBe(jobsBefore);
  expect(await readJob(apiJobId)).toEqual(before);

  // Company B's office cannot read or change company A's job, and vice versa.
  const foreignRead = await otherApi.get(`/api/jobs/${apiJobId}`);
  expect(foreignRead.status()).toBe(404);
  expect(await foreignRead.text()).not.toMatch(/45\.5|"extra_/);
  const foreignWrite = await otherApi.patch(`/api/jobs/${apiJobId}`, { data: { extra_customer_price: 1 } });
  expect(foreignWrite.status()).toBe(404);
  expect(await readJob(apiJobId)).toEqual(before);

  const hijack = await ownerApi.patch(`/api/jobs/${foreignJobId}`, { data: { extra_customer_price: 1 } });
  expect(hijack.status()).toBe(404);
  const { data: foreign } = await admin!
    .from('cadenza_service_jobs')
    .select('extra_customer_price, extra_technician_pay')
    .eq('id', foreignJobId)
    .single();
  expect(Number(foreign?.extra_customer_price)).toBe(20);
  expect(Number(foreign?.extra_technician_pay)).toBe(12.5);
});
