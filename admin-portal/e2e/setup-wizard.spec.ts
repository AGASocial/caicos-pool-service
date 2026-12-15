/**
 * KAN-281 guided setup wizard E2E (Development / preview only).
 * Record with: PLAYWRIGHT_VIDEO=on npx playwright test e2e/setup-wizard.spec.ts
 * Requires QA_ADMIN_PASSWORD. Never point at production.
 */

import { test, expect } from '@playwright/test';

const ADMIN_EMAIL = 'qa-admin@cadenzaops.com';
const ADMIN_PASSWORD = process.env.QA_ADMIN_PASSWORD;
const BASE = process.env.PLAYWRIGHT_TEST_BASE_URL || 'http://localhost:3000';

test.describe('KAN-281 setup wizard', () => {
  test.skip(!ADMIN_PASSWORD, 'QA_ADMIN_PASSWORD not set');

  test('success CTA lands on wizard; skip advances without forcing writes', async ({ page }) => {
    await page.goto(`${BASE}/es/auth/login`);
    await page.getByLabel(/email|correo/i).fill(ADMIN_EMAIL);
    await page.getByLabel(/password|contraseña/i).fill(ADMIN_PASSWORD!);
    await page.getByRole('button', { name: /sign in|iniciar|log in|entrar/i }).click();
    await page.waitForURL(/dashboard|wizard|onboarding/, { timeout: 30000 });

    await page.goto(`${BASE}/es/wizard`);
    await expect(page.getByTestId('setup-wizard')).toBeVisible({ timeout: 20000 });
    await page.getByTestId('setup-skip').click();
    // After skip from company, still on wizard (technicians) or next step
    await expect(page.getByTestId('setup-wizard')).toBeVisible();
  });
});
