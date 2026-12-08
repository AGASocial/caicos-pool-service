/**
 * KAN-272 — 30-day free trial on paid plans, no card up front (Stripe TEST mode, Development only).
 *
 * (a) Onboarding → Standard → Stripe Checkout with no card → trialing (30 days), banner "info"
 * (b) Banner levels: backdate the QA row → "prominent" (day 23) and "urgent" (last 3 days); 1280 + 375 screenshots
 * (c) End the trial now in Stripe (no card) → paused → company read-only (402 TRIAL_PAUSED), banner "paused"
 * (d) Add a card (pm_card_visa test PaymentMethod via the app API) → resumed → active, writes allowed, banner gone
 * (e) One trial per company: the same owner is no longer trial-eligible
 * (f) /billing/plans path (Subscription API): a second QA owner gets Pro trialing with no card
 * (g) Trial reminder cron is a no-op while BILLING_TRIAL_EMAILS_ENABLED is off
 *
 * Needs `stripe listen --api-key "$STRIPE_SECRET_KEY" --forward-to localhost:3000/api/webhooks/stripe`.
 * Aborts unless the Stripe key is sk_test_. QA tenants only (qa-billing-*), cleaned up after.
 */
import { test, expect, request as pwRequest, type APIRequestContext, type BrowserContext } from '@playwright/test';
import { cleanupBillingQaUsers } from './helpers/billing-qa-cleanup';
import { cleanupStripeQaCustomers } from './helpers/stripe-qa-cleanup';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import crypto from 'crypto';

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const BASE_URL = process.env.PLAYWRIGHT_TEST_BASE_URL || 'http://localhost:3000';
const STRIPE_KEY = process.env.STRIPE_TEST_SECRET_KEY || process.env.STRIPE_SECRET_KEY || '';
const CRON_SECRET = process.env.CRON_SECRET || '';

const RUN_ID = `trial${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}`;
const PREFIX = `qa-billing-${RUN_ID}`;
const OWNER_EMAIL = `${PREFIX}@cadenzaops.com`;
const OWNER2_EMAIL = `${PREFIX}-b@cadenzaops.com`;
const PASSWORD = `Qa!${crypto.randomBytes(18).toString('base64url')}`;
const STANDARD = 'plan_necessary_month';
const PRO = 'plan_pro_month';
const DAY = 24 * 60 * 60 * 1000;
const SHOTS = 'test-results/kan-272';

test.describe.configure({ mode: 'serial' });
test.skip(!!process.env.CI, 'KAN-272 trial E2E runs locally against Development only');
test.skip(!SUPABASE_URL || !SERVICE_KEY, 'Supabase service env required');
test.skip(!STRIPE_KEY, 'Stripe test key required');
if (STRIPE_KEY && !STRIPE_KEY.startsWith('sk_test_')) {
  throw new Error('ABORT: Stripe key is not sk_test_ — refusing trial E2E against live mode');
}

let admin: SupabaseClient;
let api: APIRequestContext;
let ownerId = '';
let stripeSubId = '';
const contexts: BrowserContext[] = [];

async function stripePost(path: string, body: Record<string, string>) {
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${STRIPE_KEY}:`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(body).toString(),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`Stripe POST ${path}: ${json?.error?.message ?? res.status}`);
  return json;
}

async function createOwner(email: string, company: string) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: 'QA Trial Owner', company_name: company },
  });
  expect(error, error?.message).toBeNull();
  const ctx = await pwRequest.newContext({ baseURL: BASE_URL });
  const login = await ctx.post('/api/auth/login', { data: { email, password: PASSWORD } });
  expect(login.status()).toBe(200);
  return { id: data.user!.id, ctx };
}

async function subRow(userId: string) {
  const { data } = await admin
    .from('cadenza_billing_subscriptions')
    .select('id, plan_id, status, provider_subscription_id, current_period_start, current_period_end')
    .eq('user_id', userId)
    .neq('plan_id', 'plan_free')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return data;
}

async function waitStatus(userId: string, status: string, timeout = 90_000) {
  await expect
    .poll(async () => (await subRow(userId))?.status, { message: `waiting for ${status}`, timeout, intervals: [2_000, 3_000] })
    .toBe(status);
  return (await subRow(userId))!;
}

async function trialStatus(ctx: APIRequestContext) {
  const res = await ctx.get('/api/billing/trial-status');
  expect(res.status()).toBe(200);
  const body = await res.json();
  return body.data ?? body;
}

test.beforeAll(async () => {
  admin = createClient(SUPABASE_URL!, SERVICE_KEY!, { auth: { autoRefreshToken: false, persistSession: false } });
});

test.afterAll(async () => {
  await Promise.all(contexts.map((c) => c.close().catch(() => {})));
  await api?.dispose();
  if (!admin) return;
  await cleanupStripeQaCustomers({ emailPrefix: PREFIX }).catch((e) => console.warn(String(e?.message ?? e)));
  await cleanupBillingQaUsers(admin, { emailPrefix: PREFIX });
});

test('KAN-272 no-card trial: start, banners, pause → read-only, add card → resume', async ({ browser }) => {
  test.setTimeout(420_000);
  const owner = await createOwner(OWNER_EMAIL, `QA Billing Trial ${RUN_ID}`);
  ownerId = owner.id;
  api = owner.ctx;

  const before = await trialStatus(api);
  expect(before.trialEligible).toBe(true);
  expect(before.trialDays).toBe(30);

  const ctx = await browser.newContext({
    storageState: await api.storageState(),
    viewport: { width: 1280, height: 800 },
    ...(process.env.RECORD_VIDEO
      ? { recordVideo: { dir: 'test-results/kan-272-video', size: { width: 1280, height: 800 } } }
      : {}),
  });
  contexts.push(ctx);
  const page = await ctx.newPage();

  // (a) onboarding copy + Checkout with no card
  await page.goto(`${BASE_URL}/en/onboarding`, { waitUntil: 'networkidle' });
  await expect(page.getByText('No card required').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('30 days free').first()).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/onboarding-1280.png`, fullPage: true });
  await page.getByRole('button', { name: /Start 30-day free trial/i }).first().click();
  await page.waitForURL(/checkout\.stripe\.com/, { timeout: 60_000 });
  // Stripe's hosted page may render the submit button inside an iframe: search every frame.
  let clicked = false;
  for (let i = 0; i < 30 && !clicked; i++) {
    for (const frame of page.frames()) {
      const btn = frame.getByRole('button', { name: /Start trial/i }).or(frame.getByText('Start trial', { exact: true })).first();
      if (await btn.isVisible().catch(() => false)) {
        await expect(page.locator('input#cardNumber')).toHaveCount(0);
        await page.screenshot({ path: `${SHOTS}/stripe-checkout-trial.png` });
        await btn.click();
        clicked = true;
        break;
      }
    }
    if (!clicked) await page.waitForTimeout(1_500);
  }
  expect(clicked, 'Stripe "Start trial" button').toBe(true);
  await page.waitForURL(/localhost|cadenzaops/, { timeout: 60_000, waitUntil: 'commit' });

  const row = await waitStatus(ownerId, 'trialing');
  expect(row.plan_id).toBe(STANDARD);
  stripeSubId = row.provider_subscription_id as string;
  const lenDays = (new Date(row.current_period_end!).getTime() - new Date(row.current_period_start!).getTime()) / DAY;
  expect(Math.round(lenDays)).toBe(30);

  await page.goto(`${BASE_URL}/en/dashboard`, { waitUntil: 'networkidle' });
  const banner = page.getByTestId('trial-banner');
  await expect(banner).toHaveAttribute('data-level', 'info', { timeout: 30_000 });
  await page.screenshot({ path: `${SHOTS}/banner-info-1280.png` });

  // (b) banner levels — backdate the QA row only
  const setWindow = async (startDaysAgo: number) => {
    const start = new Date(Date.now() - startDaysAgo * DAY);
    const end = new Date(start.getTime() + 30 * DAY);
    const { error } = await admin
      .from('cadenza_billing_subscriptions')
      .update({ current_period_start: start.toISOString(), current_period_end: end.toISOString() })
      .eq('id', row.id);
    expect(error, error?.message).toBeNull();
  };
  await setWindow(22.5);
  await page.reload({ waitUntil: 'networkidle' });
  await expect(banner).toHaveAttribute('data-level', 'prominent', { timeout: 30_000 });
  await page.screenshot({ path: `${SHOTS}/banner-prominent-1280.png` });
  await setWindow(27.5);
  await page.reload({ waitUntil: 'networkidle' });
  await expect(banner).toHaveAttribute('data-level', 'urgent', { timeout: 30_000 });
  await expect(banner).toHaveAttribute('role', 'alert');
  await page.screenshot({ path: `${SHOTS}/banner-urgent-1280.png` });

  const mobile = await browser.newContext({ storageState: await api.storageState(), viewport: { width: 375, height: 812 } });
  contexts.push(mobile);
  const m = await mobile.newPage();
  await m.goto(`${BASE_URL}/en/dashboard`, { waitUntil: 'networkidle' });
  await expect(m.getByTestId('trial-banner')).toBeVisible({ timeout: 30_000 });
  const overflow = await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(overflow).toBe(false);
  await m.screenshot({ path: `${SHOTS}/banner-urgent-375.png` });
  await m.goto(`${BASE_URL}/es/dashboard`, { waitUntil: 'networkidle' });
  await expect(m.getByTestId('trial-banner')).toContainText('prueba gratis', { timeout: 30_000 });
  await m.screenshot({ path: `${SHOTS}/banner-urgent-375-es.png` });

  // (c) end the trial now without a card → Stripe pauses
  await stripePost(`subscriptions/${stripeSubId}`, { trial_end: 'now' });
  await waitStatus(ownerId, 'paused');

  const access = await api.get('/api/billing/access-mode');
  const accessBody = await access.json();
  const accessData = accessBody.data ?? accessBody;
  expect(accessData.accessMode).toBe('read_only');
  expect(accessData.code).toBe('TRIAL_PAUSED');
  const write = await api.post('/api/properties', { data: { customer_name: 'QA Paused', address: '1 Paused St' } });
  expect(write.status()).toBe(402);
  expect((await write.json()).code).toBe('TRIAL_PAUSED');

  await page.goto(`${BASE_URL}/en/dashboard`, { waitUntil: 'networkidle' });
  await expect(banner).toHaveAttribute('data-level', 'paused', { timeout: 30_000 });
  await expect(page.getByTestId('free-plan-expired-banner')).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/banner-paused-1280.png` });

  const again = await api.post('/api/billing/checkout', { data: { planId: STANDARD, quantity: 1 } });
  expect(again.status()).toBe(409);

  // (d) add a card (Stripe test PaymentMethod, never a raw number) → resume
  await page.getByRole('link', { name: 'Add card' }).first().click();
  await page.waitForURL(/\/en\/billing/, { timeout: 30_000 });
  const add = await page.evaluate(async () => {
    const r = await fetch('/api/billing/payment-methods', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ paymentMethodId: 'pm_card_visa', setAsDefault: true }),
    });
    return r.status;
  });
  expect(add).toBeLessThan(300);
  await waitStatus(ownerId, 'active');
  await page.goto(`${BASE_URL}/en/dashboard`, { waitUntil: 'networkidle' });
  await expect(page.getByTestId('trial-banner')).toHaveCount(0, { timeout: 30_000 });
  const ok = await api.post('/api/properties', { data: { customer_name: 'QA Resumed', address: '2 Resumed St' } });
  expect(ok.status()).toBeLessThan(300);
  await page.goto(`${BASE_URL}/en/billing`, { waitUntil: 'networkidle' });
  await page.screenshot({ path: `${SHOTS}/billing-resumed-1280.png` });

  // (e) one trial per company
  const after = await trialStatus(api);
  expect(after.trialEligible).toBe(false);

  // (g) reminder cron: flag off → no email
  if (CRON_SECRET) {
    const cron = await api.get('/api/cron/process-trial-reminders', { headers: { Authorization: `Bearer ${CRON_SECRET}` } });
    expect(cron.status()).toBe(200);
    expect(JSON.stringify(await cron.json())).toContain('flag_off');
  }
});

test('KAN-272 /billing/plans path (Subscription API): Pro trial with no card', async () => {
  test.setTimeout(180_000);
  const owner2 = await createOwner(OWNER2_EMAIL, `QA Billing Trial B ${RUN_ID}`);
  const res = await owner2.ctx.post('/api/billing/subscriptions', { data: { planId: PRO, quantity: 1 } });
  const body = await res.json().catch(() => ({}));
  expect(res.status(), JSON.stringify(body?.error ?? '')).toBe(201);
  const row = await waitStatus(owner2.id, 'trialing', 30_000);
  expect(row.plan_id).toBe(PRO);
  await owner2.ctx.dispose();
});
