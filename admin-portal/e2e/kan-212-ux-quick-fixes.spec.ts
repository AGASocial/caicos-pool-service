/**
 * KAN-212 — admin portal UX quick fixes.
 *
 * Creates a throwaway qa-billing tenant (owner + operations + technician) via the
 * service role, checks: nav labels + section headers, Issues "View all" →
 * /open-issues, stat-card links, and that Plan & subscription shows in the mobile
 * drawer for the owner but not for operations / technicians.
 *
 * QA tenants only (qa-billing-*@cadenzaops.com); never run against production.
 * Skips cleanly when SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are missing.
 * Set RECORD_VIDEO=1 to save videos under test-results/kan212-video.
 */
import { test, expect, request as pwRequest, type Browser, type BrowserContext } from '@playwright/test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import { cleanupBillingQaUsers } from './helpers/billing-qa-cleanup';

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const BASE_URL = process.env.PLAYWRIGHT_TEST_BASE_URL || 'http://localhost:3000';

const RUN_ID = `ux${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}`;
const EMAIL_PREFIX = `qa-billing-${RUN_ID}`;
const COMPANY_NAME = `QA Billing UX ${RUN_ID}`;
const password = () => `Qa!${crypto.randomBytes(18).toString('base64url')}`;

const OWNER = { email: `${EMAIL_PREFIX}@cadenzaops.com`, password: password() };
const OPERATIONS = { email: `${EMAIL_PREFIX}-ops@cadenzaops.com`, password: password() };
const TECHNICIAN = { email: `${EMAIL_PREFIX}-tech@cadenzaops.com`, password: password() };

test.describe.configure({ mode: 'serial' });
test.skip(!SUPABASE_URL || !SERVICE_KEY, 'SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY required for QA tenant setup');

const bypassHeaders: Record<string, string> = process.env.VERCEL_AUTOMATION_BYPASS_SECRET
  ? { 'x-vercel-protection-bypass': process.env.VERCEL_AUTOMATION_BYPASS_SECRET, 'x-vercel-set-bypass-cookie': 'true' }
  : {};

let admin: SupabaseClient;

async function newSession(
  browser: Browser,
  creds: { email: string; password: string },
  viewport: { width: number; height: number },
): Promise<BrowserContext> {
  const api = await pwRequest.newContext({ baseURL: BASE_URL, extraHTTPHeaders: bypassHeaders });
  const login = await api.post('/api/auth/login', { data: { email: creds.email, password: creds.password } });
  expect(login.status()).toBe(200);
  const storageState = await api.storageState();
  await api.dispose();
  return browser.newContext({
    storageState,
    extraHTTPHeaders: bypassHeaders,
    viewport,
    ...(process.env.RECORD_VIDEO
      ? { recordVideo: { dir: 'test-results/kan212-video', size: viewport } }
      : {}),
  });
}

async function openMobileUserMenu(page: import('@playwright/test').Page) {
  await page.goto(`${BASE_URL}/en/dashboard`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.getByRole('button', { name: /profile settings/i }).click();
}

test.beforeAll(async () => {
  admin = createClient(SUPABASE_URL!, SERVICE_KEY!, { auth: { autoRefreshToken: false, persistSession: false } });

  const owner = await admin.auth.admin.createUser({
    email: OWNER.email,
    password: OWNER.password,
    email_confirm: true,
    user_metadata: { full_name: 'QA Billing UX Owner', company_name: COMPANY_NAME },
  });
  expect(owner.error, owner.error?.message).toBeNull();

  const { data: profile } = await admin
    .from('cadenza_profiles')
    .select('company_id, role')
    .eq('id', owner.data.user!.id)
    .single();
  expect(profile?.role).toBe('owner');
  const companyId = profile!.company_id as string;

  for (const [creds, role, name] of [
    [OPERATIONS, 'operations', 'QA Billing UX Ops'],
    [TECHNICIAN, 'technician', 'QA Billing UX Tech'],
  ] as const) {
    const res = await admin.auth.admin.createUser({
      email: creds.email,
      password: creds.password,
      email_confirm: true,
      user_metadata: { full_name: name, company_id: companyId, role },
    });
    expect(res.error, res.error?.message).toBeNull();
  }
});

test.afterAll(async () => {
  if (!admin) return;
  await cleanupBillingQaUsers(admin, { emailPrefix: EMAIL_PREFIX });
});

test('owner (desktop): nav labels, section headers, Issues → /open-issues, stat card links', async ({ browser }) => {
  test.setTimeout(120_000);
  const ctx = await newSession(browser, OWNER, { width: 1280, height: 800 });
  const page = await ctx.newPage();
  await page.goto(`${BASE_URL}/en/dashboard`, { waitUntil: 'networkidle' });

  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  for (const label of ['Today', 'Jobs', 'Issues', 'Routes', 'Properties', 'Team', 'Performance', 'Sent reports']) {
    await expect(nav.getByRole('link', { name: label, exact: true })).toBeVisible();
  }
  for (const header of ['Operations', 'Clients', 'Team & payroll', 'Reports']) {
    await expect(nav.getByText(header, { exact: true })).toBeVisible();
  }
  // Group headers are text, not controls.
  await expect(nav.getByRole('button')).toHaveCount(0);
  // Old labels are gone and no new items were added.
  await expect(nav.getByRole('link', { name: /dashboard|open issues|report delivery/i })).toHaveCount(0);
  await expect(nav.getByRole('link')).toHaveCount(8);

  // Plan & subscription lives in the user menu for owner (not in the sidebar).
  await page.getByRole('button', { name: /owner/i }).first().click();
  await expect(page.getByRole('menuitem', { name: 'Plan & subscription' })).toBeVisible();
  await page.keyboard.press('Escape');

  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();

  await page.screenshot({
    path: 'test-results/kan-212-1280.png',
    fullPage: true,
  });

  // Issues "View all" goes to the open-issues page.
  await page.getByTestId('dashboard-issues-view-all').click();
  await expect(page).toHaveURL(/\/en\/open-issues/);

  // Stat cards are real links.
  const cards: Array<[string, RegExp]> = [
    ['jobs', /\/en\/jobs$/],
    ['routes', /\/en\/routes$/],
    ['team', /\/en\/team$/],
    ['properties', /\/en\/properties$/],
  ];
  for (const [key, url] of cards) {
    await page.goto(`${BASE_URL}/en/dashboard`, { waitUntil: 'networkidle' });
    const link = page.getByTestId(`stat-card-link-${key}`);
    await expect(link).toHaveAttribute('href', new RegExp(`/${key}$`));
    await link.click();
    await expect(page).toHaveURL(url);
  }

  await ctx.close();
});

test('owner (375px): Plan & subscription is in the mobile drawer user menu', async ({ browser }) => {
  test.setTimeout(120_000);
  const ctx = await newSession(browser, OWNER, { width: 375, height: 812 });
  const page = await ctx.newPage();
  await openMobileUserMenu(page);
  const planItem = page.getByRole('menuitem', { name: 'Plan & subscription' });
  await expect(planItem).toBeVisible();
  await page.screenshot({
    path: 'test-results/kan-212-375.png',
    fullPage: true,
  });
  await planItem.click();
  await expect(page).toHaveURL(/\/en\/billing/);
  await expect(page.getByRole('heading', { level: 1, name: 'Plan & subscription' })).toBeVisible();
  await ctx.close();
});

for (const [label, creds] of [
  ['operations', OPERATIONS],
  ['technician', TECHNICIAN],
] as const) {
  test(`${label} (375px): no Plan & subscription link`, async ({ browser }) => {
    test.setTimeout(120_000);
    const ctx = await newSession(browser, creds, { width: 375, height: 812 });
    const page = await ctx.newPage();
    await openMobileUserMenu(page);
    await expect(page.getByRole('menuitem', { name: 'Profile Settings' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Plan & subscription' })).toHaveCount(0);
    await ctx.close();
  });
}

test('owner: cancel on a destructive confirm does not mutate (route delete dialog)', async ({ browser }) => {
  test.setTimeout(120_000);
  const ctx = await newSession(browser, OWNER, { width: 1280, height: 800 });
  const page = await ctx.newPage();

  const name = `QA UX Route ${RUN_ID}`;
  await page.goto(`${BASE_URL}/en/routes/new`, { waitUntil: 'networkidle' });
  await page.getByLabel('Route name').fill(name);
  await expect(page.locator('#technician_id option')).not.toHaveCount(1, { timeout: 30_000 });
  await page.locator('#technician_id').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.waitForURL(/\/en\/routes\/[0-9a-f-]{36}$/, { timeout: 30_000 }).catch(() => undefined);
  if (!/\/routes\/[0-9a-f-]{36}$/.test(page.url())) {
    await page.goto(`${BASE_URL}/en/routes`, { waitUntil: 'networkidle' });
    await page.getByText(name).first().click();
  }

  await page.getByRole('button', { name: 'Delete route' }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Delete route?')).toBeVisible();

  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/en\/routes\/[0-9a-f-]{36}$/);

  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Delete route' }).click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(page).toHaveURL(/\/en\/routes\/[0-9a-f-]{36}$/);

  await ctx.close();
});
