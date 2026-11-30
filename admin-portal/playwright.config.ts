import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright config for admin-portal E2E tests
 *
 * In CI: tests run against Vercel preview deployment
 * Locally: tests run against local dev server
 *
 * Secrets:
 * - PLAYWRIGHT_NO_COPY_PROMPT disables error-context.md page snapshots
 * - Specs enter passwords via evaluate (never locator.fill(secret) — that
 *   records Fill "<secret>" in HTML report step titles)
 * - Specs clear+blur password fields after submit without fill(secret)
 * - Manual screenshots use mask: [password locators]
 * - Trace is off in CI (typed passwords can land in trace.zip action logs)
 * - Locally: on-first-retry with no DOM snapshots/sources
 * - Tech Expo-web flows set test.setTimeout(120_000) in the spec
 */
/**
 * KAN-202 ops-agent E2E (local Development only): OPS_AGENT_E2E=1 starts a fresh dev server with
 * the flag on and the fake provider, so ordinary local runs and CI never enable the flag. The
 * server port follows PLAYWRIGHT_TEST_BASE_URL (default 3000).
 */
const OPS_AGENT_E2E = process.env.OPS_AGENT_E2E === '1' && !process.env.CI;
const BASE_URL = process.env.PLAYWRIGHT_TEST_BASE_URL || 'http://localhost:3000';
const SERVER_PORT = new URL(BASE_URL).port || '3000';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false, // E2E tests with shared state must run sequentially
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : 1, // Sequential for data consistency
  timeout: 60 * 1000, // 60s default; tech tests raise to 120s in-spec
  reporter: process.env.CI
    ? [
        ['html', { outputFolder: 'playwright-report', open: 'never' }],
        ['json', { outputFile: 'test-results/results.json' }],
        ['list'],
      ]
    : 'html',
  use: {
    baseURL: BASE_URL,
    // CI: off — fill() values are recorded in trace.zip and bypass text-only secret scans
    trace: process.env.CI
      ? 'off'
      : {
          mode: 'on-first-retry',
          snapshots: false,
          screenshots: true,
          sources: false,
        },
    // Failure screenshots on; key-step shots taken explicitly with password mask in the spec
    screenshot: 'only-on-failure',
    // Off by default (CI); set PLAYWRIGHT_VIDEO=on to record
    video: process.env.PLAYWRIGHT_VIDEO === 'on' ? 'on' : 'off',
    // Vercel Deployment Protection bypass (CI preview URLs)
    extraHTTPHeaders: process.env.VERCEL_AUTOMATION_BYPASS_SECRET
      ? {
          'x-vercel-protection-bypass': process.env.VERCEL_AUTOMATION_BYPASS_SECRET,
          'x-vercel-set-bypass-cookie': 'true',
        }
      : {},
  },

  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // Local only: PLAYWRIGHT_CHANNEL=chrome uses the system browser when
        // Playwright's bundled Chromium/headless_shell is not installed.
        ...(process.env.PLAYWRIGHT_CHANNEL
          ? { channel: process.env.PLAYWRIGHT_CHANNEL }
          : {}),
      },
    },
  ],

  // Only start local server when not in CI (CI uses Vercel preview)
  webServer: process.env.CI
    ? undefined
    : {
        command: OPS_AGENT_E2E ? `npm run dev -- --port ${SERVER_PORT}` : 'npm run dev',
        url: OPS_AGENT_E2E ? `http://localhost:${SERVER_PORT}` : 'http://localhost:3000',
        // A reused server would not carry the ops-agent flag, so never reuse for that run.
        reuseExistingServer: !OPS_AGENT_E2E,
        timeout: 120 * 1000,
        ...(OPS_AGENT_E2E
          ? {
              env: {
                ...process.env,
                OPS_AGENT_ENABLED: 'true',
                OPS_AGENT_FAKE_PROVIDER: '1',
              },
            }
          : {}),
      },
});
