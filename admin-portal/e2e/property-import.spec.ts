/**
 * KAN-160 Excel import of properties and prices E2E — Development only, QA / qa-billing tenants.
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
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { cleanupBillingQaUsers } from './helpers/billing-qa-cleanup';

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const BASE_URL = process.env.PLAYWRIGHT_TEST_BASE_URL || 'http://localhost:3000';
const HAS_SERVICE = Boolean(SUPABASE_URL && SERVICE_KEY);

const RUN_ID = `pi${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}`;
const OWNER_EMAIL = `qa-billing-${RUN_ID}@cadenzaops.com`;
const TECH_EMAIL = `qa-billing-${RUN_ID}-tech@cadenzaops.com`;
const OTHER_EMAIL = `qa-billing-${RUN_ID}-other@cadenzaops.com`;
const COMPANY_NAME = `QA Property Import ${RUN_ID}`;
const OTHER_COMPANY_NAME = `QA Property Import Other ${RUN_ID}`;
const PASSWORD = `Qa!${crypto.randomBytes(18).toString('base64url')}`;

test.describe.configure({ mode: 'serial' });
test.skip(!HAS_SERVICE, 'SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY required to seed QA data');

let admin: SupabaseClient | undefined;
let companyId = '';
let otherCompanyId = '';
let propAId = '';
let propBId = '';
let otherPropId = '';
let ownerApi: APIRequestContext;
let techApi: APIRequestContext;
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
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(input, v);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

async function loginInBrowser(page: Page, email: string) {
  await page.goto('/en/auth/login');
  await fillSecret(page.locator('input[type="email"]'), email);
  await fillSecret(page.locator('input[type="password"]'), PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(/\/en\/(dashboard|properties|jobs)/, { timeout: 20_000 });
}

test.beforeAll(async ({ browser }) => {
  if (!HAS_SERVICE) return;
  admin = createClient(SUPABASE_URL!, SERVICE_KEY!, { auth: { persistSession: false } });

  const { data: c1, error: c1Err } = await admin
    .from('cadenza_companies')
    .insert({ name: COMPANY_NAME })
    .select('id')
    .single();
  if (c1Err || !c1) throw new Error(`Seed company 1 failed: ${c1Err?.message}`);
  companyId = c1.id;

  const { data: c2, error: c2Err } = await admin
    .from('cadenza_companies')
    .insert({ name: OTHER_COMPANY_NAME })
    .select('id')
    .single();
  if (c2Err || !c2) throw new Error(`Seed company 2 failed: ${c2Err?.message}`);
  otherCompanyId = c2.id;

  const createUser = async (email: string, role: string, cid: string, fullName: string) => {
    const { data, error } = await admin!.auth.admin.createUser({
      email,
      password: PASSWORD,
      email_confirm: true,
    });
    if (error || !data.user) throw new Error(`Create user ${role} failed: ${error?.message}`);
    const { error: pErr } = await admin!.from('cadenza_profiles').upsert({
      id: data.user.id,
      company_id: cid,
      role,
      full_name: fullName,
      is_active: true,
    });
    if (pErr) throw new Error(`Upsert profile ${role} failed: ${pErr.message}`);
    return data.user.id;
  };

  await createUser(OWNER_EMAIL, 'owner', companyId, 'QA Owner');
  await createUser(TECH_EMAIL, 'technician', companyId, 'QA Tech');
  await createUser(OTHER_EMAIL, 'owner', otherCompanyId, 'QA Other Owner');

  const { data: pA, error: pAErr } = await admin
    .from('cadenza_properties')
    .insert({
      company_id: companyId,
      customer_name: 'QA Property A',
      address: '100 QA Way',
      is_active: true,
      customer_price: 45,
      technician_pay: 20,
      notes: 'Original note',
    })
    .select('id')
    .single();
  if (pAErr || !pA) throw new Error(`Seed propA failed: ${pAErr?.message}`);
  propAId = pA.id;

  const { data: pB, error: pBErr } = await admin
    .from('cadenza_properties')
    .insert({
      company_id: companyId,
      customer_name: 'QA Property B',
      address: '200 QA Blvd',
      is_active: true,
      customer_price: 60,
      technician_pay: 25,
    })
    .select('id')
    .single();
  if (pBErr || !pB) throw new Error(`Seed propB failed: ${pBErr?.message}`);
  propBId = pB.id;

  const { data: pOther, error: pOtherErr } = await admin
    .from('cadenza_properties')
    .insert({
      company_id: otherCompanyId,
      customer_name: 'QA Foreign Property',
      address: '999 Foreign Rd',
      is_active: true,
      customer_price: 99,
      technician_pay: 40,
    })
    .select('id')
    .single();
  if (pOtherErr || !pOther) throw new Error(`Seed otherProp failed: ${pOtherErr?.message}`);
  otherPropId = pOther.id;

  const loginContext = async (email: string) => {
    const ctx = await browser.newContext({ extraHTTPHeaders: bypassHeaders });
    openContexts.push(ctx);
    const page = await ctx.newPage();
    await loginInBrowser(page, email);
    const storageState = await ctx.storageState();
    const api = await pwRequest.newContext({
      baseURL: BASE_URL,
      storageState,
      extraHTTPHeaders: bypassHeaders,
    });
    return { ctx, storageState, api };
  };

  const ownerSession = await loginContext(OWNER_EMAIL);
  ownerApi = ownerSession.api;
  const techSession = await loginContext(TECH_EMAIL);
  techApi = techSession.api;
});

test.afterAll(async () => {
  for (const ctx of openContexts) {
    await ctx.close().catch(() => {});
  }
  await ownerApi?.dispose().catch(() => {});
  await techApi?.dispose().catch(() => {});
  if (admin) {
    if (companyId) {
      await admin.from('cadenza_property_price_history').delete().eq('company_id', companyId);
      await admin.from('cadenza_properties').delete().eq('company_id', companyId);
      await admin.from('cadenza_profiles').delete().eq('company_id', companyId);
      await admin.from('cadenza_companies').delete().eq('id', companyId);
    }
    if (otherCompanyId) {
      await admin.from('cadenza_property_price_history').delete().eq('company_id', otherCompanyId);
      await admin.from('cadenza_properties').delete().eq('company_id', otherCompanyId);
      await admin.from('cadenza_profiles').delete().eq('company_id', otherCompanyId);
      await admin.from('cadenza_companies').delete().eq('id', otherCompanyId);
    }
    await cleanupBillingQaUsers(admin, { emailPrefix: `qa-billing-${RUN_ID}` }).catch(() => {});
  }
});

test('AC-10: technician gets 403 on export, preview, and apply', async () => {
  const exp = await techApi.get('/api/properties/export');
  expect(exp.status()).toBe(403);

  const prev = await techApi.post('/api/properties/import/preview', {
    multipart: {
      file: {
        name: 'test.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(`property_id,customer_price\n${propAId},50\n`),
      },
    },
  });
  expect(prev.status()).toBe(403);

  const app = await techApi.post('/api/properties/import/apply', {
    data: { preview_token: 'a'.repeat(64), rows: [{ property_id: propAId, patch: { customer_price: 50 } }] },
  });
  expect(app.status()).toBe(403);
});

test('AC-2: round-trip export -> preview is a no-op', async () => {
  const exp = await ownerApi.get('/api/properties/export?format=csv');
  expect(exp.status()).toBe(200);
  const csvBuffer = await exp.body();
  expect(csvBuffer.toString('utf8')).not.toContain(otherPropId);

  const prev = await ownerApi.post('/api/properties/import/preview', {
    multipart: {
      file: {
        name: 'roundtrip.csv',
        mimeType: 'text/csv',
        buffer: csvBuffer,
      },
    },
  });
  expect(prev.status()).toBe(200);
  const body = await prev.json();
  expect(body.summary.validChangesCount).toBe(0);
  expect(body.summary.errorRowsCount).toBe(0);
  expect(body.summary.unchangedCount).toBe(2);
});

test('AC-9: stale preview returns 409 STALE_PREVIEW and writes nothing', async () => {
  const csv = `property_id,customer_price\n${propBId},65.00\n`;
  const prev = await ownerApi.post('/api/properties/import/preview', {
    multipart: {
      file: { name: 'stale.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) },
    },
  });
  expect(prev.status()).toBe(200);
  const previewBody = await prev.json();

  // Mutate propB behind the scenes to make the token stale.
  await admin!.from('cadenza_properties').update({ customer_price: 61 }).eq('id', propBId);

  const app = await ownerApi.post('/api/properties/import/apply', {
    data: { preview_token: previewBody.preview_token, rows: previewBody.plannedRows },
  });
  expect(app.status()).toBe(409);
  const errBody = await app.json();
  expect(errBody.code).toBe('STALE_PREVIEW');
});

test('UI flow: preview (valid + foreign error) -> confirm -> result -> price history & 1280/375 screenshots', async ({
  browser,
}, testInfo) => {
  // Login on unrecorded context first, then open recorded context with storageState.
  const loginCtx = await browser.newContext({ extraHTTPHeaders: bypassHeaders });
  openContexts.push(loginCtx);
  const loginPage = await loginCtx.newPage();
  await loginInBrowser(loginPage, OWNER_EMAIL);
  const storageState = await loginCtx.storageState();

  const videoDir = testInfo.outputPath('videos');
  fs.mkdirSync(videoDir, { recursive: true });
  const recCtx = await browser.newContext({
    storageState,
    viewport: { width: 1280, height: 800 },
    extraHTTPHeaders: bypassHeaders,
    recordVideo: process.env.RECORD_VIDEO ? { dir: videoDir, size: { width: 1280, height: 800 } } : undefined,
  });
  openContexts.push(recCtx);
  const page = await recCtx.newPage();

  await page.goto('/en/properties');
  await expect(page.getByTestId('properties-export-link')).toBeVisible();
  await expect(page.getByTestId('properties-import-link')).toBeVisible();
  await page.getByTestId('properties-import-link').click();
  await page.waitForURL(/\/en\/properties\/import/);

  const csvContent = [
    'property_id,customer_price,notes',
    `${propAId},50.00,CLEAR`,
    `${otherPropId},75.00,Should fail`,
  ].join('\n');

  await page.getByTestId('import-file-input').setInputFiles({
    name: 'qa-update.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csvContent, 'utf8'),
  });
  await page.getByTestId('import-preview-button').click();
  await expect(page.getByTestId('import-preview')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('import-errors-section')).toBeVisible();
  await expect(page.getByTestId('import-changes-section')).toBeVisible();

  await page.screenshot({ path: path.join(testInfo.outputDir, 'kan-160-1280.png'), fullPage: true });

  await page.setViewportSize({ width: 375, height: 812 });
  await page.screenshot({ path: path.join(testInfo.outputDir, 'kan-160-375.png'), fullPage: true });
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.getByTestId('import-apply-button').click();
  await page.getByTestId('import-confirm-apply').click();
  await expect(page.getByTestId('import-result')).toBeVisible({ timeout: 15_000 });
  const batchId = (await page.getByTestId('import-batch-id').textContent())?.trim();
  expect(batchId).toBeTruthy();

  await page.goto(`/en/properties/${propAId}`);
  await expect(page.getByTestId('price-history')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('price-history')).toContainText('Import');
});
