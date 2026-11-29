/**
 * Property pricing model E2E — KAN-156 (customer price + technician pay, history, bulk edit).
 *
 * Amounts are company-scoped and office-only; nothing here shares data across companies. Uses
 * ephemeral qa-billing-* tenants (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY) and seeds properties
 * directly, so no customer email is sent and nothing is charged. Skips cleanly when env vars are
 * missing or the KAN-156 migration (columns, history table, apply_property_price_bulk) is not
 * applied. Set RECORD_VIDEO=1 to save a video to test-results/kan156-video.
 *
 * AC coverage: AC-1 (office sets / changes / clears via the form and API; technician cannot see or
 * change), AC-2 (manual history rows, no-op writes nothing, history visible on the detail page),
 * AC-3 (bulk preview writes nothing; stale apply is 409 and writes nothing), AC-4 (apply updates
 * only this company's matches; history rows share one batch id with source bulk; another company's
 * identical amount is untouched), AC-5 (401 unauthenticated, foreign 404, negative 400).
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

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const BASE_URL = process.env.PLAYWRIGHT_TEST_BASE_URL || 'http://localhost:3000';

const HAS_SERVICE = Boolean(SUPABASE_URL && SERVICE_KEY);

const RUN_ID = `pm${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}`;
const OWNER_EMAIL = `qa-billing-${RUN_ID}@cadenzaops.com`;
const TECH_EMAIL = `qa-billing-${RUN_ID}-tech@cadenzaops.com`;
const OTHER_EMAIL = `qa-billing-${RUN_ID}-other@cadenzaops.com`;
const COMPANY_NAME = `QA Billing Pricing ${RUN_ID}`;
const OTHER_COMPANY_NAME = `QA Billing Pricing Other ${RUN_ID}`;
const PASSWORD = `Qa!${crypto.randomBytes(18).toString('base64url')}`;

test.describe.configure({ mode: 'serial' });
test.skip(!HAS_SERVICE, 'SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY required to seed pricing data');

type Field = 'customer_price' | 'technician_pay';

let admin: SupabaseClient | undefined;
let companyId = '';
let otherCompanyId = '';
let ownerId = '';
let schemaReady = false;
let ownerApi: APIRequestContext;
let techApi: APIRequestContext;
let otherApi: APIRequestContext;
const openContexts: BrowserContext[] = [];

let editPropertyId = ''; // starts unset; the office sets / changes / clears it
let editPropertyName = '';
let bulkAId = ''; // customer_price 120
let bulkBId = ''; // customer_price 120
let bulkInactiveId = ''; // customer_price 120, inactive
let otherAmountId = ''; // customer_price 100
let unsetId = ''; // nothing set
let foreignPropertyId = ''; // other company, customer_price 120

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
          recordVideo: { dir: 'test-results/kan156-video', size: { width: 1280, height: 800 } },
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

async function seedProperty(
  forCompany: string,
  name: string,
  address: string,
  extra: Record<string, unknown> = {},
): Promise<string> {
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
      ...extra,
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

async function readAmount(propertyId: string, field: Field): Promise<number | null> {
  const { data } = await admin!.from('cadenza_properties').select(field).eq('id', propertyId).single();
  const value = (data as Record<string, unknown> | null)?.[field];
  return value == null ? null : Number(value);
}

async function historyFor(propertyId: string) {
  const { data, error } = await admin!
    .from('cadenza_property_price_history')
    .select('field, old_value, new_value, source, batch_id, changed_by, company_id, created_at')
    .eq('property_id', propertyId)
    .order('created_at', { ascending: true });
  expect(error, error?.message).toBeNull();
  return (data ?? []).map((r) => ({
    ...r,
    old_value: r.old_value == null ? null : Number(r.old_value),
    new_value: r.new_value == null ? null : Number(r.new_value),
  }));
}

async function totalHistoryRows(): Promise<number> {
  const { count } = await admin!
    .from('cadenza_property_price_history')
    .select('id', { count: 'exact', head: true })
    .in('company_id', [companyId, otherCompanyId]);
  return count ?? 0;
}

function editBody(extra: Record<string, unknown>) {
  return { customer_name: editPropertyName, address: '101 Test Pool Lane', ...extra };
}

const bulkAdd = {
  field: 'customer_price',
  match_value: 120,
  mode: 'add',
  amount: 0.5,
};

test.beforeAll(async () => {
  admin = createClient(SUPABASE_URL!, SERVICE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Schema probe: skip cleanly if the KAN-156 migration is not applied.
  const columns = await admin.from('cadenza_properties').select('id, customer_price, technician_pay').limit(1);
  const history = await admin.from('cadenza_property_price_history').select('id').limit(1);
  const rpc = await admin.rpc('apply_property_price_bulk', {
    p_field: 'customer_price',
    p_match_value: 0,
    p_mode: 'set',
    p_amount: 1,
    p_include_inactive: false,
    p_expected_token: 'probe',
  });
  // With the service role there is no auth.uid(): an installed function answers
  // PRICE_BULK_UNAUTHENTICATED; a missing one answers "function not found".
  const rpcInstalled = Boolean(rpc.error?.message?.includes('PRICE_BULK_UNAUTHENTICATED'));
  schemaReady = !columns.error && !history.error && rpcInstalled;
  if (!schemaReady) {
    console.warn('KAN-156 migration not applied; E2E tests will be skipped');
    return;
  }

  const owner = await createTenant(OWNER_EMAIL, COMPANY_NAME, 'QA Pricing Owner');
  companyId = owner.companyId;
  ownerId = owner.userId;
  await createTechnician(TECH_EMAIL, 'QA Pricing Tech', companyId);

  const other = await createTenant(OTHER_EMAIL, OTHER_COMPANY_NAME, 'QA Pricing Other Owner');
  otherCompanyId = other.companyId;

  editPropertyName = `QA Pricing Edit ${RUN_ID}`;
  editPropertyId = await seedProperty(companyId, editPropertyName, '101 Test Pool Lane');
  bulkAId = await seedProperty(companyId, `QA Pricing Bulk A ${RUN_ID}`, '201 Test Pool Lane', {
    customer_price: 120,
    technician_pay: 80,
  });
  bulkBId = await seedProperty(companyId, `QA Pricing Bulk B ${RUN_ID}`, '202 Test Pool Lane', {
    customer_price: 120,
  });
  bulkInactiveId = await seedProperty(companyId, `QA Pricing Inactive ${RUN_ID}`, '203 Test Pool Lane', {
    customer_price: 120,
    is_active: false,
  });
  otherAmountId = await seedProperty(companyId, `QA Pricing Hundred ${RUN_ID}`, '204 Test Pool Lane', {
    customer_price: 100,
  });
  unsetId = await seedProperty(companyId, `QA Pricing Unset ${RUN_ID}`, '205 Test Pool Lane');
  foreignPropertyId = await seedProperty(otherCompanyId, `QA Pricing Foreign ${RUN_ID}`, '999 Other Tenant Way', {
    customer_price: 120,
    technician_pay: 80,
  });

  ownerApi = await loginApi(OWNER_EMAIL);
  techApi = await loginApi(TECH_EMAIL);
  otherApi = await loginApi(OTHER_EMAIL);
});

test.beforeEach(() => {
  test.skip(!schemaReady, 'KAN-156 migration not applied (pricing columns / history / RPC missing)');
});

test.afterAll(async () => {
  await Promise.all(openContexts.map((c) => c.close().catch(() => {})));
  await Promise.all([ownerApi?.dispose(), techApi?.dispose(), otherApi?.dispose()]);
  if (!admin) return;
  await cleanupBillingQaUsers(admin, { emailPrefix: `qa-billing-${RUN_ID}` });
});

test('AC-1/AC-2: office sets both amounts from the property form; detail shows them and the history', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const page = await ownerPage(browser);
  await uiLogin(page);
  await page.goto(`${BASE_URL}/en/properties/${editPropertyId}/edit`, { waitUntil: 'networkidle' });

  const customer = page.getByLabel('Customer price');
  const pay = page.getByLabel('Technician pay');
  await expect(customer).toBeVisible({ timeout: 30_000 });
  await expect(customer).toHaveValue('');
  await customer.fill('150');
  await pay.fill('90.50');
  await page.getByRole('button', { name: /^save$/i }).click();
  await page.waitForURL((u) => !u.pathname.endsWith('/edit'), { timeout: 30_000 });

  expect(await readAmount(editPropertyId, 'customer_price')).toBe(150);
  expect(await readAmount(editPropertyId, 'technician_pay')).toBe(90.5);

  await page.goto(`${BASE_URL}/en/properties/${editPropertyId}`, { waitUntil: 'networkidle' });
  await expect(page.getByTestId('pricing-customer-price')).toHaveText('$150.00');
  await expect(page.getByTestId('pricing-technician-pay')).toHaveText('$90.50');
  await expect(page.getByTestId('price-history-row')).toHaveCount(2);
  await expect(page.getByTestId('price-history-row').first()).toContainText('Manual');

  const rows = await historyFor(editPropertyId);
  expect(rows.map((r) => [r.field, r.old_value, r.new_value, r.source]).sort()).toEqual([
    ['customer_price', null, 150, 'manual'],
    ['technician_pay', null, 90.5, 'manual'],
  ]);
  expect(rows.every((r) => r.changed_by === ownerId && r.company_id === companyId && r.batch_id === null)).toBe(true);
});

test('AC-1/AC-2: office changes and clears amounts via the API; history is exact and newest first', async () => {
  // Unchanged amounts: 200, no history row.
  const before = (await historyFor(editPropertyId)).length;
  const same = await ownerApi.put(`/api/properties/${editPropertyId}`, {
    data: editBody({ customer_price: 150, technician_pay: 90.5 }),
  });
  expect(same.status(), await same.text()).toBe(200);
  expect((await historyFor(editPropertyId)).length).toBe(before);

  // Change one, clear the other.
  const changed = await ownerApi.put(`/api/properties/${editPropertyId}`, {
    data: editBody({ customer_price: 155.25, technician_pay: null }),
  });
  expect(changed.status(), await changed.text()).toBe(200);
  expect(await readAmount(editPropertyId, 'customer_price')).toBe(155.25);
  expect(await readAmount(editPropertyId, 'technician_pay')).toBeNull();

  const rows = await historyFor(editPropertyId);
  expect(rows.length).toBe(before + 2);
  const latest = rows.slice(-2).map((r) => [r.field, r.old_value, r.new_value, r.source]).sort();
  expect(latest).toEqual([
    ['customer_price', 150, 155.25, 'manual'],
    ['technician_pay', 90.5, null, 'manual'],
  ]);

  const res = await ownerApi.get(`/api/properties/${editPropertyId}/price-history`);
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { data: Array<{ created_at: string; changed_by: string }> };
  expect(body.data.length).toBe(before + 2);
  const times = body.data.map((r) => Date.parse(r.created_at));
  expect([...times].sort((a, b) => b - a)).toEqual(times); // newest first
  expect(body.data.every((r) => r.changed_by === ownerId)).toBe(true);
});

test('AC-1: a technician cannot see or change amounts, or read the history', async () => {
  const detail = await techApi.get(`/api/properties/${bulkAId}`);
  // A technician with no routes may not read the property at all; if it does answer, no amounts.
  if (detail.status() === 200) {
    const body = await detail.json();
    expect(body).not.toHaveProperty('customer_price');
    expect(body).not.toHaveProperty('technician_pay');
  }

  const put = await techApi.put(`/api/properties/${bulkAId}`, {
    data: { customer_name: `QA Pricing Bulk A ${RUN_ID}`, address: '201 Test Pool Lane', customer_price: 1, technician_pay: 1 },
  });
  expect(put.status()).toBe(403);
  expect(await readAmount(bulkAId, 'customer_price')).toBe(120);
  expect(await readAmount(bulkAId, 'technician_pay')).toBe(80);

  const create = await techApi.post('/api/properties', {
    data: { customer_name: `QA Pricing Tech Create ${RUN_ID}`, address: '1 Test Pool Lane', customer_price: 10 },
  });
  expect(create.status()).toBe(403);

  expect((await techApi.get(`/api/properties/${bulkAId}/price-history`)).status()).toBe(403);
  expect((await techApi.post('/api/properties/price-bulk/preview', { data: bulkAdd })).status()).toBe(403);
  expect(
    (await techApi.post('/api/properties/price-bulk/apply', { data: { ...bulkAdd, preview_token: 'x' } })).status(),
  ).toBe(403);
  expect(await readAmount(bulkAId, 'customer_price')).toBe(120);

  const list = await techApi.get('/api/properties?active_only=false');
  expect(list.status()).toBe(200);
  expect(await list.text()).not.toMatch(/customer_price|technician_pay/);
});

test('AC-3: bulk preview lists this company\'s active matches and writes nothing', async () => {
  const rowsBefore = await totalHistoryRows();
  const res = await ownerApi.post('/api/properties/price-bulk/preview', { data: bulkAdd });
  expect(res.status(), await res.text()).toBe(200);
  const body = (await res.json()) as {
    count: number;
    items: Array<{ id: string; current: number; next: number }>;
    preview_token: string;
  };

  expect(body.count).toBe(2);
  expect(body.items.map((i) => i.id).sort()).toEqual([bulkAId, bulkBId].sort());
  expect(body.items.every((i) => i.current === 120 && i.next === 120.5)).toBe(true);
  expect(body.preview_token).toMatch(/^[0-9a-f]{64}$/);
  // Inactive, other amounts, and the other company's identical $120 never appear.
  expect(JSON.stringify(body)).not.toContain(foreignPropertyId);

  expect(await readAmount(bulkAId, 'customer_price')).toBe(120);
  expect(await readAmount(bulkBId, 'customer_price')).toBe(120);
  expect(await totalHistoryRows()).toBe(rowsBefore);

  // include_inactive adds the inactive one.
  const withInactive = await ownerApi.post('/api/properties/price-bulk/preview', {
    data: { ...bulkAdd, include_inactive: true },
  });
  expect(((await withInactive.json()) as { count: number }).count).toBe(3);

  // null means "unset", never 0.
  const unset = await ownerApi.post('/api/properties/price-bulk/preview', {
    data: { field: 'customer_price', match_value: null, mode: 'set', amount: 99 },
  });
  const unsetBody = (await unset.json()) as { items: Array<{ id: string }> };
  expect(unsetBody.items.map((i) => i.id)).toContain(unsetId);
  expect(unsetBody.items.map((i) => i.id)).not.toContain(bulkAId);
});

test('AC-3: apply with a stale preview is 409 and writes nothing', async () => {
  const preview = (await (await ownerApi.post('/api/properties/price-bulk/preview', { data: bulkAdd })).json()) as {
    preview_token: string;
  };

  // Someone edits a matching property after the preview.
  await admin!.from('cadenza_properties').update({ customer_price: 130 }).eq('id', bulkBId);
  const rowsBefore = await totalHistoryRows();

  const res = await ownerApi.post('/api/properties/price-bulk/apply', {
    data: { ...bulkAdd, preview_token: preview.preview_token },
  });
  expect(res.status(), await res.text()).toBe(409);
  expect(await readAmount(bulkAId, 'customer_price')).toBe(120);
  expect(await readAmount(bulkBId, 'customer_price')).toBe(130);
  expect(await totalHistoryRows()).toBe(rowsBefore);

  await admin!.from('cadenza_properties').update({ customer_price: 120 }).eq('id', bulkBId);
});

test('AC-5: negative amounts and would-be-negative bulk results are 400 with no writes', async () => {
  const rowsBefore = await totalHistoryRows();

  const negativeSingle = await ownerApi.put(`/api/properties/${bulkAId}`, {
    data: { customer_name: `QA Pricing Bulk A ${RUN_ID}`, address: '201 Test Pool Lane', customer_price: -1 },
  });
  expect(negativeSingle.status()).toBe(400);
  const threeDecimals = await ownerApi.put(`/api/properties/${bulkAId}`, {
    data: { customer_name: `QA Pricing Bulk A ${RUN_ID}`, address: '201 Test Pool Lane', technician_pay: 1.234 },
  });
  expect(threeDecimals.status()).toBe(400);

  const wouldGoNegative = { field: 'customer_price', match_value: 100, mode: 'add', amount: -100.01 };
  expect((await ownerApi.post('/api/properties/price-bulk/preview', { data: wouldGoNegative })).status()).toBe(400);
  const safe = (await (
    await ownerApi.post('/api/properties/price-bulk/preview', { data: { ...wouldGoNegative, amount: -1 } })
  ).json()) as { preview_token: string };
  expect(
    (
      await ownerApi.post('/api/properties/price-bulk/apply', {
        data: { ...wouldGoNegative, preview_token: safe.preview_token },
      })
    ).status(),
  ).toBe(400);

  expect(await readAmount(bulkAId, 'customer_price')).toBe(120);
  expect(await readAmount(bulkAId, 'technician_pay')).toBe(80);
  expect(await readAmount(otherAmountId, 'customer_price')).toBe(100);
  expect(await totalHistoryRows()).toBe(rowsBefore);
});

test('AC-3/AC-4: office previews and applies a bulk change in the UI; history shares one batch id', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const page = await ownerPage(browser);
  await uiLogin(page);

  await page.goto(`${BASE_URL}/en/properties`, { waitUntil: 'networkidle' });
  await expect(page.getByTestId('bulk-price-link')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('bulk-price-link').click();
  await page.waitForURL(/\/properties\/price-bulk/);

  await page.getByLabel(/is currently/i).fill('120');
  await page.getByLabel('Amount', { exact: true }).fill('0.50');
  await page.getByRole('button', { name: /^preview$/i }).click();

  const previewCard = page.getByTestId('bulk-preview');
  await expect(previewCard).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('bulk-preview-row')).toHaveCount(2);
  await expect(previewCard).toContainText('$120.00');
  await expect(previewCard).toContainText('$120.50');
  await expect(previewCard).not.toContainText('Foreign');
  // Preview wrote nothing.
  expect(await readAmount(bulkAId, 'customer_price')).toBe(120);

  await page.getByTestId('bulk-apply').click();
  await page.getByTestId('bulk-confirm-apply').click();

  const result = page.getByTestId('bulk-result');
  await expect(result).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('bulk-updated-count')).toHaveText('2');
  const batchId = (await page.getByTestId('bulk-batch-id').textContent())?.trim() ?? '';
  expect(batchId).toMatch(/^[0-9a-f-]{36}$/);

  // AC-4: only this company's two active $120 properties moved; everything else is untouched.
  expect(await readAmount(bulkAId, 'customer_price')).toBe(120.5);
  expect(await readAmount(bulkBId, 'customer_price')).toBe(120.5);
  expect(await readAmount(bulkInactiveId, 'customer_price')).toBe(120);
  expect(await readAmount(otherAmountId, 'customer_price')).toBe(100);
  expect(await readAmount(foreignPropertyId, 'customer_price')).toBe(120);
  expect(await readAmount(bulkAId, 'technician_pay')).toBe(80);

  for (const id of [bulkAId, bulkBId]) {
    const rows = (await historyFor(id)).filter((r) => r.source === 'bulk');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      field: 'customer_price',
      old_value: 120,
      new_value: 120.5,
      batch_id: batchId,
      changed_by: ownerId,
      company_id: companyId,
    });
  }
  expect(await historyFor(foreignPropertyId)).toEqual([]);

  // The batch shows up in the property's history on its detail page.
  await page.goto(`${BASE_URL}/en/properties/${bulkAId}`, { waitUntil: 'networkidle' });
  await expect(page.getByTestId('pricing-customer-price')).toHaveText('$120.50', { timeout: 30_000 });
  await expect(page.getByTestId('price-history-row').first()).toContainText('Bulk update');
  await expect(page.getByTestId('price-history-row').first()).toContainText(batchId);

  // The list shows both amounts for office.
  await page.goto(`${BASE_URL}/en/properties`, { waitUntil: 'networkidle' });
  await expect(page.getByTestId('list-customer-price').first()).toBeVisible({ timeout: 30_000 });
});

test('AC-5: unauthenticated calls return 401; another company\'s property is 404', async () => {
  const anon = await pwRequest.newContext({ baseURL: BASE_URL, extraHTTPHeaders: bypassHeaders });
  try {
    expect((await anon.get(`/api/properties/${bulkAId}/price-history`)).status()).toBe(401);
    expect((await anon.post('/api/properties/price-bulk/preview', { data: bulkAdd })).status()).toBe(401);
    expect(
      (await anon.post('/api/properties/price-bulk/apply', { data: { ...bulkAdd, preview_token: 'x' } })).status(),
    ).toBe(401);
  } finally {
    await anon.dispose();
  }

  const rowsBefore = await totalHistoryRows();
  // This tenant cannot read or write the other tenant's property, and vice versa.
  const history = await ownerApi.get(`/api/properties/${foreignPropertyId}/price-history`);
  expect(history.status()).toBe(404);
  expect(await history.text()).not.toMatch(/QA Pricing Foreign|999/);
  const put = await ownerApi.put(`/api/properties/${foreignPropertyId}`, {
    data: { customer_name: 'QA Pricing Hijack', address: 'x', customer_price: 1 },
  });
  expect(put.status()).toBe(404);
  expect((await otherApi.get(`/api/properties/${bulkAId}/price-history`)).status()).toBe(404);
  expect(await readAmount(foreignPropertyId, 'customer_price')).toBe(120);
  expect(await totalHistoryRows()).toBe(rowsBefore);

  // A random id in the caller's own scope is a plain 404 too.
  expect((await ownerApi.get(`/api/properties/${crypto.randomUUID()}/price-history`)).status()).toBe(404);
});
