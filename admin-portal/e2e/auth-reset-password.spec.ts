import { test, expect, type Page } from '@playwright/test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import { cleanupBillingQaUsers } from './helpers/billing-qa-cleanup';

/**
 * KAN-278 — portal Forgot password / Set new password / shared auth callback.
 * OpenSpec: openspec/changes/kan-278-reset-password/
 *
 * Local Development only, with throwaway QA users (qa-billing-kan278-*), cleaned up after.
 * Links come from auth.admin.generateLink, so no inbox is needed and no email is sent.
 * Passwords are typed via evaluate (never locator.fill(secret)), see playwright.config.ts.
 */

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const BASE_URL = process.env.PLAYWRIGHT_TEST_BASE_URL || 'http://localhost:3000';

const RUN_ID = `kan278${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}`;
const PREFIX = `qa-billing-${RUN_ID}`;
const OWNER_EMAIL = `${PREFIX}@cadenzaops.com`;
const SIGNUP_EMAIL = `${PREFIX}-signup@cadenzaops.com`;
const OLD_PASSWORD = `Qa!${crypto.randomBytes(18).toString('base64url')}`;
const NEW_PASSWORD = `Qa!${crypto.randomBytes(18).toString('base64url')}`;
const SHOTS = 'test-results/kan-278';

test.describe.configure({ mode: 'serial' });
test.skip(!!process.env.CI, 'KAN-278 E2E runs locally against Development only');
test.skip(!SUPABASE_URL || !SERVICE_KEY, 'Supabase service env required');

let admin: SupabaseClient;

test.beforeAll(async () => {
  admin = createClient(SUPABASE_URL!, SERVICE_KEY!, { auth: { autoRefreshToken: false, persistSession: false } });
  const { error } = await admin.auth.admin.createUser({
    email: OWNER_EMAIL,
    password: OLD_PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: 'QA Reset Owner', company_name: `QA Billing KAN-278 ${RUN_ID}` },
  });
  expect(error, error?.message).toBeNull();
});

test.afterAll(async () => {
  await cleanupBillingQaUsers(admin, { emailPrefix: PREFIX });
});

async function setPassword(page: Page, label: string, value: string) {
  const input = page.getByLabel(label, { exact: true });
  await input.evaluate((el, v) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    setter.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

async function noHorizontalOverflow(page: Page) {
  const result = await page.evaluate(() => {
    const w = window.innerWidth;
    const wide = [...document.querySelectorAll('body *')]
      .filter((e) => e.getBoundingClientRect().right > w + 1 && getComputedStyle(e).position !== 'fixed')
      .slice(0, 5)
      .map((e) => `${e.tagName}.${String(e.className).slice(0, 60)}`);
    return { ok: document.documentElement.scrollWidth <= w + 1, sw: document.documentElement.scrollWidth, w, wide };
  });
  expect(result.ok, `${page.url()} scrollWidth ${result.sw} > ${result.w}: ${result.wide.join(' | ')}`).toBe(true);
}

/** Portal callback URL carrying a token_hash, as Option B templates would send it. */
async function tokenHashLink(type: 'recovery' | 'signup', email: string, locale: 'en' | 'es', password?: string) {
  const { data, error } = await admin.auth.admin.generateLink(
    type === 'signup'
      ? { type, email, password: password!, options: { data: { full_name: 'QA Signup', company_name: `QA Billing KAN-278 ${RUN_ID} signup` } } }
      : { type, email },
  );
  expect(error, error?.message).toBeNull();
  return `${BASE_URL}/${locale}/auth/callback?token_hash=${data.properties!.hashed_token}&type=${type}&locale=${locale}`;
}

/** Follow Supabase's verify link and return where it sends the browser (implicit fragment), rebased on BASE_URL. */
async function fragmentLanding(type: 'recovery', email: string) {
  const { data, error } = await admin.auth.admin.generateLink({ type, email });
  expect(error, error?.message).toBeNull();
  const res = await fetch(data.properties!.action_link, { redirect: 'manual' });
  const location = res.headers.get('location');
  expect(location, 'Supabase verify should redirect').toBeTruthy();
  const landed = new URL(location!);
  return { hash: landed.hash, path: landed.pathname };
}

test('login shows "Forgot password?" and it opens the forgot-password screen (en, es)', async ({ page }) => {
  for (const [locale, label] of [['en', 'Forgot password?'], ['es', '¿Olvidaste tu contraseña?']] as const) {
    await page.goto(`/${locale}/auth/login`);
    await page.getByRole('link', { name: label }).click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/auth/forgot-password$`));
  }
});

test('forgot-password shows the same neutral confirmation for a known and an unknown email', async ({ page }) => {
  for (const email of [OWNER_EMAIL, `${PREFIX}-nobody@cadenzaops.com`]) {
    await page.goto('/en/auth/forgot-password');
    await page.getByLabel('Email').fill(email);
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Resend link in \d+ s/ })).toBeDisabled();
  }
});

test('recovery link (token_hash) → set new password → sign in with the new one', async ({ page }) => {
  await page.goto(await tokenHashLink('recovery', OWNER_EMAIL, 'en'));
  await expect(page).toHaveURL(/\/en\/auth\/reset-password$/);
  await expect(page.getByRole('heading', { name: 'Set a new password' })).toBeVisible();

  await setPassword(page, 'New password', NEW_PASSWORD);
  await setPassword(page, 'Confirm new password', NEW_PASSWORD);
  await page.getByRole('button', { name: 'Save new password' }).click();

  await expect(page).toHaveURL(/\/en\/auth\/login\?reset=success/);
  await expect(page.getByTestId('login-banner')).toHaveText('Password updated. Sign in with your new password.');

  const api = page.request;
  expect((await api.post('/api/auth/login', { data: { email: OWNER_EMAIL, password: OLD_PASSWORD } })).status()).not.toBe(200);
  expect((await api.post('/api/auth/login', { data: { email: OWNER_EMAIL, password: NEW_PASSWORD } })).status()).toBe(200);
});

test('recovery link (implicit fragment on the Site URL) reaches set-new-password via the login safety net', async ({ page }) => {
  const { hash } = await fragmentLanding('recovery', OWNER_EMAIL);
  test.skip(!hash.includes('access_token'), 'Project is not returning implicit-flow fragments');
  await page.goto(`/es/auth/login${hash}`);
  await expect(page).toHaveURL(/\/es\/auth\/reset-password$/);
  await expect(page.getByRole('heading', { name: 'Crea una nueva contraseña' })).toBeVisible();
  expect(page.url()).not.toContain('access_token');
});

test('a used recovery link shows the expired state', async ({ page }) => {
  const link = await tokenHashLink('recovery', OWNER_EMAIL, 'en');
  await page.goto(link);
  await expect(page).toHaveURL(/\/en\/auth\/reset-password$/);
  await page.context().clearCookies();
  await page.goto(link);
  await expect(page.getByTestId('reset-link-expired')).toBeVisible();
  await expect(page.getByText('This link has expired or was already used.')).toBeVisible();
});

test('signup confirmation link lands signed in on onboarding', async ({ page }) => {
  await page.goto(await tokenHashLink('signup', SIGNUP_EMAIL, 'en', OLD_PASSWORD));
  await expect(page).toHaveURL(/\/en\/(onboarding|dashboard)/);
  const session = await page.request.get('/api/auth/session');
  expect(session.status()).toBe(200);
});

test('screenshots at 1280 and 375 px, no horizontal overflow', async ({ page }) => {
  const shots: [string, string][] = [
    ['login', '/en/auth/login'],
    ['forgot-password', '/en/auth/forgot-password'],
    ['reset-password-expired', '/en/auth/reset-password?error=link_expired'],
    ['login-success-banner-es', '/es/auth/login?reset=success'],
  ];
  for (const [w, h] of [[1280, 800], [375, 812]]) {
    await page.setViewportSize({ width: w, height: h });
    for (const [name, url] of shots) {
      await page.goto(url);
      await page.waitForLoadState('networkidle');
      await noHorizontalOverflow(page);
      await page.screenshot({ path: `${SHOTS}/${name}-${w}.png` });
    }
    await page.goto('/en/auth/forgot-password');
    await page.getByLabel('Email').fill(`${PREFIX}-nobody@cadenzaops.com`);
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
    await noHorizontalOverflow(page);
    await page.screenshot({ path: `${SHOTS}/forgot-password-sent-${w}.png` });

    await page.goto(await tokenHashLink('recovery', OWNER_EMAIL, 'en'));
    await expect(page.getByRole('heading', { name: 'Set a new password' })).toBeVisible();
    await noHorizontalOverflow(page);
    await page.screenshot({ path: `${SHOTS}/reset-password-${w}.png` });
    await page.context().clearCookies();
  }
});
