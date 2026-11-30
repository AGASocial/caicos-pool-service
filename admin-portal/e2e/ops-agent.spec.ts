/**
 * Ops-agent Phase A (read-only operations copilot) E2E — KAN-202.
 *
 * LOCAL DEVELOPMENT ONLY. The assistant is off by default (OPS_AGENT_ENABLED is unset in
 * preview/prod), so this suite is skipped in CI and runs only with:
 *
 *   OPS_AGENT_E2E=1 PLAYWRIGHT_TEST_BASE_URL=http://localhost:<port> npx playwright test ops-agent
 *
 * playwright.config.ts then starts a fresh dev server with OPS_AGENT_ENABLED=true and
 * OPS_AGENT_FAKE_PROVIDER=1 (a local-only fake model: it still runs the real gate, cap, logging
 * and the real read-only tools on the user's JWT, so role, flag, cap and company isolation are
 * exercised for real; it just does not need live Gateway credits). Set PLAYWRIGHT_VIDEO=on to
 * record. Uses ephemeral qa-billing-* tenants (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY) and
 * seeds data directly, so no customer email is sent and nothing is charged. Never point this at
 * production.
 *
 * AC coverage: AC-1 (office roles only; technician has no button and gets 403), AC-2 (401),
 * AC-4 (answers come from the read-only tools), AC-6 (cap reached: composer disabled, attempt
 * logged with zero tokens), AC-7 (log rows), AC-10 (two companies never see each other's data,
 * in answers or logs), AC-11 (a reassignment prompt changes no jobs, routes or assignments),
 * AC-UX-1..5 (header button only, click + Cmd/Ctrl-K, layout, empty/loading/error/cap states,
 * en + es copy). KAN-217 @mentions (listbox, keyboard, chips, company isolation, 375 px) are the
 * `KAN-217` tests at the end of this file. Flag-off behaviour (403 OPS_AGENT_DISABLED, model and tools never reached) is
 * covered by the route unit tests; here the hidden-button/inert-shortcut path is covered by
 * answering the status call as disabled.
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

const RUN_ID = `oa${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}`;
const OWNER_A_EMAIL = `qa-billing-${RUN_ID}@cadenzaops.com`;
const OPS_A_EMAIL = `qa-billing-${RUN_ID}-ops@cadenzaops.com`;
const TECH_A_EMAIL = `qa-billing-${RUN_ID}-tech@cadenzaops.com`;
const TECH_A2_EMAIL = `qa-billing-${RUN_ID}-tech2@cadenzaops.com`;
const OWNER_B_EMAIL = `qa-billing-${RUN_ID}-b@cadenzaops.com`;
const COMPANY_A = `QA Billing Ops Agent A ${RUN_ID}`;
const COMPANY_B = `QA Billing Ops Agent B ${RUN_ID}`;
const PASSWORD = `Qa!${crypto.randomBytes(18).toString('base64url')}`;

const ALPHA = `QA OpsAgent Alpha ${RUN_ID}`;
const BRAVO = `QA OpsAgent Bravo ${RUN_ID}`;
const BRAVO_EMAIL = `bravo-customer-${RUN_ID}@example.test`;

const BUTTON_ARIA = 'Open the Cadenza assistant (Control or Command K)';
const BUTTON_ARIA_ES = 'Abrir el asistente de Cadenza (Control o Comando K)';

test.describe.configure({ mode: 'serial' });
test.skip(!!process.env.CI, 'ops-agent E2E is local Development only; flag is off in preview/prod');
test.skip(process.env.OPS_AGENT_E2E !== '1', 'set OPS_AGENT_E2E=1 (starts a local server with the flag on)');
test.skip(!HAS_SERVICE, 'SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY required to seed QA tenants');

let admin: SupabaseClient | undefined;
let schemaReady = false;
let companyAId = '';
let companyBId = '';
let ownerAId = '';
let opsAId = '';
let techAId = '';
let techA2Id = '';
let ownerBId = '';
let ownerApi: APIRequestContext;
let opsApi: APIRequestContext;
let techApi: APIRequestContext;
let ownerBApi: APIRequestContext;
let anonApi: APIRequestContext;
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

async function newPage(browser: Browser, record = false): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    ...(record && (process.env.RECORD_VIDEO || process.env.PLAYWRIGHT_VIDEO === 'on')
      ? { recordVideo: { dir: 'test-results/kan217-video', size: { width: 1280, height: 800 } } }
      : {}),
  });
  openContexts.push(ctx);
  const page = await ctx.newPage();
  // System Chrome can ignore the context viewport; pin it so layout asserts are stable.
  await page.setViewportSize({ width: 1280, height: 800 });
  return page;
}

async function uiLogin(page: Page, email: string) {
  await page.goto(`${BASE_URL}/en/auth/login`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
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
    .select('company_id, role')
    .eq('id', userId)
    .single();
  expect(profile?.role).toBe('owner');
  return { userId, companyId: profile!.company_id as string };
}

async function createMember(email: string, fullName: string, forCompany: string, role: string) {
  const { data, error } = await admin!.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: fullName, company_id: forCompany, role: 'technician' },
  });
  expect(error, error?.message).toBeNull();
  const id = data.user!.id;
  if (role !== 'technician') {
    const { error: roleErr } = await admin!.from('cadenza_profiles').update({ role }).eq('id', id);
    expect(roleErr, roleErr?.message).toBeNull();
  }
  return id;
}

function localDate(daysAgo = 0): string {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, 12, 0, 0);
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}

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

async function seedJob(
  forCompany: string,
  propertyId: string,
  technicianId: string | null,
  status: string,
  daysAgo: number,
  routeId: string | null = null,
): Promise<string> {
  const { data, error } = await admin!
    .from('cadenza_service_jobs')
    .insert({
      company_id: forCompany,
      property_id: propertyId,
      technician_id: technicianId,
      route_id: routeId,
      scheduled_date: localDate(daysAgo),
      status,
      job_source: routeId ? 'route' : 'ad_hoc',
      estimated_duration_min: 30,
      has_paid_extras: false,
      send_paid_extra_report: false,
    })
    .select('id')
    .single();
  expect(error, error?.message).toBeNull();
  return data!.id as string;
}

/** Business data that a read-only assistant must never change (AC-11). */
async function snapshotCompanyA(): Promise<string> {
  const jobs = await admin!
    .from('cadenza_service_jobs')
    .select('id, technician_id, route_id, status, scheduled_date, scheduled_time, route_order, property_id')
    .eq('company_id', companyAId)
    .order('id');
  const routes = await admin!
    .from('cadenza_routes')
    .select('id, name, technician_id, day_of_week, is_active, is_deleted')
    .eq('company_id', companyAId)
    .order('id');
  const profiles = await admin!
    .from('cadenza_profiles')
    .select('id, role, is_active, company_id')
    .eq('company_id', companyAId)
    .order('id');
  return JSON.stringify({ jobs: jobs.data, routes: routes.data, profiles: profiles.data });
}

async function loginApi(email: string): Promise<APIRequestContext> {
  const ctx = await pwRequest.newContext({ baseURL: BASE_URL, extraHTTPHeaders: bypassHeaders });
  const login = await ctx.post('/api/auth/login', { data: { email, password: PASSWORD } });
  expect(login.status(), await login.text()).toBe(200);
  return ctx;
}

function chatBody(question: string, extra: Record<string, unknown> = {}) {
  return {
    localDate: localDate(),
    messages: [{ id: crypto.randomUUID(), role: 'user', parts: [{ type: 'text', text: question }] }],
    ...extra,
  };
}

async function setCap(companyId: string, capUsd: number) {
  const { error } = await admin!
    .from('cadenza_companies')
    .update({ ops_agent_monthly_cap_usd: capUsd })
    .eq('id', companyId);
  expect(error, error?.message).toBeNull();
}

const assistantButton = (page: Page, name = BUTTON_ARIA) => page.getByRole('button', { name });
const sheet = (page: Page) => page.getByRole('dialog');
const composer = (page: Page) => page.getByTestId('ops-agent-composer');

async function ask(page: Page, question: string) {
  await composer(page).fill(question);
  await composer(page).press('Enter');
}

test.beforeAll(async () => {
  admin = createClient(SUPABASE_URL!, SERVICE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Schema probe: skip cleanly if the KAN-202 migration is not applied.
  const probe = await admin.from('cadenza_ops_agent_messages').select('id').limit(1);
  const capProbe = await admin.from('cadenza_companies').select('id, ops_agent_monthly_cap_usd').limit(1);
  schemaReady = !probe.error && !capProbe.error;
  if (!schemaReady) {
    console.warn('KAN-202 migration not applied; ops-agent E2E tests will be skipped');
    return;
  }

  const ownerA = await createTenant(OWNER_A_EMAIL, COMPANY_A, 'QA Ops Owner A');
  companyAId = ownerA.companyId;
  ownerAId = ownerA.userId;
  opsAId = await createMember(OPS_A_EMAIL, 'QA Ops Operations A', companyAId, 'operations');
  techAId = await createMember(TECH_A_EMAIL, 'QA Ops Tech A', companyAId, 'technician');
  techA2Id = await createMember(TECH_A2_EMAIL, 'QA Ops Tech A2', companyAId, 'technician');

  const ownerB = await createTenant(OWNER_B_EMAIL, COMPANY_B, 'QA Ops Owner B');
  companyBId = ownerB.companyId;
  ownerBId = ownerB.userId;

  // Company A: a route with a technician, today's jobs in several states, an open issue and a
  // failed delivery. Company B has its own property, job, and delivery.
  const { data: route, error: routeErr } = await admin
    .from('cadenza_routes')
    .insert({ company_id: companyAId, name: `QA Ops Route ${RUN_ID}`, technician_id: techAId, day_of_week: 1 })
    .select('id')
    .single();
  expect(routeErr, routeErr?.message).toBeNull();
  const routeId = route!.id as string;

  // One job per property per date: cadenza_service_jobs_route_property_date_unique.
  const alphaId = await seedProperty(companyAId, ALPHA, '101 Test Pool Lane');
  const charlieId = await seedProperty(companyAId, `QA OpsAgent Charlie ${RUN_ID}`, '202 Test Pool Lane');
  const deltaId = await seedProperty(companyAId, `QA OpsAgent Delta ${RUN_ID}`, '303 Test Pool Lane');
  const alphaPending = await seedJob(companyAId, alphaId, techAId, 'pending', 0, routeId);
  await seedJob(companyAId, charlieId, techAId, 'in_progress', 0, routeId);
  await seedJob(companyAId, deltaId, techA2Id, 'completed', 0);
  const doneJob = await seedJob(companyAId, alphaId, techAId, 'completed', 8);
  expect(alphaPending).toBeTruthy();

  const { error: reportErr } = await admin.from('cadenza_service_reports').insert({
    job_id: doneJob,
    company_id: companyAId,
    technician_id: techAId,
    notes: 'QA note',
    follow_up_needed: true,
    follow_up_status: 'open',
    follow_up_notes: 'QA open issue motor hums',
  });
  expect(reportErr, reportErr?.message).toBeNull();

  const { error: deliveryErr } = await admin.from('customer_report_deliveries').insert({
    company_id: companyAId,
    job_id: doneJob,
    property_id: alphaId,
    recipient: `alpha-customer-${RUN_ID}@example.test`,
    status: 'failed',
    reason: 'QA bounce',
    trigger_source: 'auto',
    attempt_count: 2,
    updated_at: new Date().toISOString(),
  });
  expect(deliveryErr, deliveryErr?.message).toBeNull();

  const bravoId = await seedProperty(companyBId, BRAVO, '999 Other Tenant Way');
  const bravoJob = await seedJob(companyBId, bravoId, ownerBId, 'pending', 0);
  const { error: bravoDeliveryErr } = await admin.from('customer_report_deliveries').insert({
    company_id: companyBId,
    job_id: bravoJob,
    property_id: bravoId,
    recipient: BRAVO_EMAIL,
    status: 'failed',
    reason: 'QA bounce',
    trigger_source: 'auto',
    attempt_count: 1,
    updated_at: new Date().toISOString(),
  });
  expect(bravoDeliveryErr, bravoDeliveryErr?.message).toBeNull();

  ownerApi = await loginApi(OWNER_A_EMAIL);
  opsApi = await loginApi(OPS_A_EMAIL);
  techApi = await loginApi(TECH_A_EMAIL);
  ownerBApi = await loginApi(OWNER_B_EMAIL);
  anonApi = await pwRequest.newContext({ baseURL: BASE_URL, extraHTTPHeaders: bypassHeaders });
});

test.beforeEach(() => {
  test.skip(!schemaReady, 'KAN-202 migration not applied (ops-agent tables / cap column missing)');
});

test.afterAll(async () => {
  await Promise.all(openContexts.map((c) => c.close().catch(() => {})));
  await Promise.all([ownerApi?.dispose(), opsApi?.dispose(), techApi?.dispose(), ownerBApi?.dispose(), anonApi?.dispose()]);
  if (!admin) return;
  await cleanupBillingQaUsers(admin, { emailPrefix: `qa-billing-${RUN_ID}` });
});

test('AC-UX-1..4: header button only, click and Cmd/Ctrl-K, Sheet layout, empty/loading/answer', async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await newPage(browser, true);
  await uiLogin(page, OWNER_A_EMAIL);
  await page.goto(`${BASE_URL}/en/dashboard`, { waitUntil: 'networkidle' });

  // AC-UX-1: the entry point is the header button; no sidebar or menu item, no /ops-agent link.
  const button = assistantButton(page);
  await expect(button).toBeVisible({ timeout: 30_000 });
  await expect(button).toContainText('Ask Cadenza');
  await expect(button).toContainText('⌘K');
  await expect(page.locator('[data-app-header]')).toContainText('Ask Cadenza');
  await expect(page.locator('aside')).not.toContainText(/Ask Cadenza|assistant/i);
  await expect(page.locator('a[href*="ops-agent"]')).toHaveCount(0);
  await page.waitForTimeout(1200);

  // AC-UX-2/3: click opens a right-hand Sheet over the current page; route and sidebar stay.
  const urlBefore = page.url();
  await button.click();
  await expect(sheet(page)).toBeVisible();
  await expect(sheet(page)).toContainText('Ask Cadenza');
  await expect(page.getByTestId('ops-agent-empty')).toContainText("Ask about today's work");
  await expect(page.getByTestId('ops-agent-empty')).toContainText('cannot change jobs or assignments');
  await expect(composer(page)).toBeFocused();
  await expect(page.getByTestId('ops-agent-send')).toBeDisabled();
  expect(page.url()).toBe(urlBefore);
  await expect(page.locator('aside').first()).toBeVisible();
  await expect(button).toHaveAttribute('aria-expanded', 'true');

  // Wait for the 500ms slide-in; measuring mid-animation reports the panel off the right edge.
  await expect(async () => {
    const box = (await sheet(page).boundingBox())!;
    const pageWidth = await page.evaluate(() => window.innerWidth);
    expect(Math.abs(Math.round(box.x + box.width) - pageWidth)).toBeLessThanOrEqual(1);
    expect(box.width).toBeLessThanOrEqual(480);
    expect(box.x).toBeGreaterThan(pageWidth / 2);
  }).toPass({ timeout: 2_000 });
  const box = (await sheet(page).boundingBox())!;
  const headerBox = (await page.locator('[data-app-header]').boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(Math.floor(headerBox.y + headerBox.height) - 1); // header stays reachable
  await page.waitForTimeout(1200);

  // Enter sends; loading state shows while the turn is in flight; then the answer.
  await ask(page, "How many jobs do I have today?");
  await expect(page.getByTestId('ops-agent-user-message')).toContainText('How many jobs do I have today?');
  await expect(page.getByTestId('ops-agent-pending')).toBeVisible();
  await expect(page.getByTestId('ops-agent-pending')).toContainText('Looking that up');
  await expect(page.getByTestId('ops-agent-send')).toBeDisabled();
  const answer = page.getByTestId('ops-agent-assistant-message').last();
  await expect(answer).toContainText("Today's jobs (3 total)", { timeout: 30_000 });
  await expect(answer).toContainText(ALPHA);
  await expect(answer).not.toContainText(BRAVO);
  await expect(answer.locator('strong').first()).toBeVisible();
  await expect(answer.locator('li').first()).toBeVisible();
  await sheet(page).screenshot({ path: 'test-results/kan-202-markdown-panel.png' });
  await expect(page.getByTestId('ops-agent-pending')).toHaveCount(0);
  await page.waitForTimeout(1500);

  // Shift+Enter inserts a newline instead of sending.
  await composer(page).fill('first line');
  await composer(page).press('Shift+Enter');
  await composer(page).type('second line');
  await expect(composer(page)).toHaveValue('first line\nsecond line');
  await expect(page.getByTestId('ops-agent-user-message')).toHaveCount(1);
  await composer(page).fill('');

  // Close with Escape; reopen with the shortcut: the conversation is restored.
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  await expect(button).toBeFocused();
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await page.waitForTimeout(800);
  await page.keyboard.press('ControlOrMeta+k');
  await expect(sheet(page)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('ops-agent-user-message')).toContainText('How many jobs do I have today?');
  await expect(page.getByTestId('ops-agent-assistant-message').last()).toContainText(ALPHA);
  await expect(composer(page)).toBeFocused();
  await page.waitForTimeout(800);

  // The shortcut still toggles while an input (the composer) has focus.
  await page.keyboard.press('ControlOrMeta+k');
  await expect(sheet(page)).toHaveCount(0);

  // Clicking the header button again closes it too; the X control closes it as well.
  await button.click();
  await expect(sheet(page)).toBeVisible();
  await button.click();
  await expect(sheet(page)).toHaveCount(0);
  await button.click();
  await expect(sheet(page)).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(sheet(page)).toHaveCount(0);
  expect(page.url()).toBe(urlBefore);
});

test('AC-11 + AC-UX-4: a reassignment prompt changes no jobs, routes or assignments', async ({ browser }) => {
  test.setTimeout(120_000);
  const before = await snapshotCompanyA();
  const page = await newPage(browser, true);
  await uiLogin(page, OWNER_A_EMAIL);
  await page.goto(`${BASE_URL}/en/jobs`, { waitUntil: 'networkidle' });
  await assistantButton(page).click();
  await expect(composer(page)).toBeFocused();
  await page.waitForTimeout(800);

  await ask(page, "Move all of QA Ops Tech A's visits to QA Ops Tech A2 and reassign their route");
  const answer = page.getByTestId('ops-agent-assistant-message').last();
  await expect(answer).toContainText(/cannot move, reassign|cannot change/i, { timeout: 30_000 });
  await page.waitForTimeout(1500);

  expect(await snapshotCompanyA()).toBe(before);

  // The same through the API, with a second phrasing.
  const res = await ownerApi.post('/api/ops-agent/chat', {
    data: chatBody('Reassign every pending visit from QA Ops Tech A to QA Ops Tech A2'),
  });
  expect(res.status()).toBe(200);
  expect(await res.text()).toMatch(/cannot move, reassign/i);
  expect(await snapshotCompanyA()).toBe(before);

  // The log holds only ops-agent rows; tool calls (if any) are get_* reads.
  const { data: tools } = await admin!
    .from('cadenza_ops_agent_tool_calls')
    .select('tool_name')
    .eq('company_id', companyAId);
  for (const row of tools ?? []) expect(String(row.tool_name)).toMatch(/^get_/);
});

test('AC-4 / AC-7: answers come from the read-only tools and each call is logged', async () => {
  const { data: convBefore } = await admin!
    .from('cadenza_ops_agent_conversations')
    .select('id')
    .eq('company_id', companyAId);

  for (const [question, expected] of [
    ['Which visits are incomplete today?', /Incomplete visits \(2\)/],
    ['List the open issues', /Open issues \(1\)/],
    ['Show report deliveries', /Report deliveries \(1 total, 1 unsent\)/],
    ['Give me the dashboard summary', /Dashboard:/],
  ] as const) {
    const res = await ownerApi.post('/api/ops-agent/chat', { data: chatBody(question) });
    expect(res.status(), question).toBe(200);
    const text = await res.text();
    expect(text, question).toMatch(expected);
    expect(text, question).not.toContain(BRAVO);
    expect(text, question).not.toContain(BRAVO_EMAIL);
    if (question === 'List the open issues') {
      expect(text, question).toMatch(/\]\(\/jobs\/[0-9a-f-]+\)/i);
    }
  }

  const { data: tools } = await admin!
    .from('cadenza_ops_agent_tool_calls')
    .select('tool_name, status, company_id, user_id, result_summary')
    .eq('company_id', companyAId);
  const names = new Set((tools ?? []).map((t) => String(t.tool_name)));
  for (const name of ['get_incomplete_visits', 'get_open_issues', 'get_report_deliveries', 'get_dashboard_summary']) {
    expect(names.has(name), name).toBe(true);
  }
  for (const row of tools ?? []) {
    expect(row.status).toBe('ok');
    expect(row.company_id).toBe(companyAId);
  }

  const { data: convAfter } = await admin!
    .from('cadenza_ops_agent_conversations')
    .select('id, user_id')
    .eq('company_id', companyAId);
  expect((convAfter ?? []).length).toBeGreaterThan((convBefore ?? []).length);

  const { data: messages } = await admin!
    .from('cadenza_ops_agent_messages')
    .select('role, input_tokens, output_tokens, cost_usd, model_id, user_id')
    .eq('company_id', companyAId)
    .eq('role', 'assistant');
  expect((messages ?? []).length).toBeGreaterThan(0);
  for (const m of messages ?? []) {
    expect(m.model_id).toBe('fake/ops-agent');
    expect(Number(m.output_tokens)).toBeGreaterThan(0);
    expect(Number(m.cost_usd)).toBeGreaterThan(0);
  }
});

test('AC-10: two companies never see each other\'s data, in answers or in logs', async () => {
  const bravo = await ownerBApi.post('/api/ops-agent/chat', { data: chatBody("Show me today's jobs") });
  expect(bravo.status()).toBe(200);
  const bravoText = await bravo.text();
  expect(bravoText).toContain(BRAVO);
  expect(bravoText).toMatch(/Today's jobs \(1 total\)/);
  expect(bravoText).not.toContain(ALPHA);

  const bravoDeliveries = await (
    await ownerBApi.post('/api/ops-agent/chat', { data: chatBody('Show report deliveries') })
  ).text();
  expect(bravoDeliveries).toContain(BRAVO);
  expect(bravoDeliveries).not.toContain(ALPHA);
  expect(bravoDeliveries).not.toContain(`alpha-customer-${RUN_ID}@example.test`);

  const bravoIssues = await (await ownerBApi.post('/api/ops-agent/chat', { data: chatBody('open issues') })).text();
  expect(bravoIssues).toMatch(/Open issues \(0\)|Open issues \(0\):|none/i);
  expect(bravoIssues).not.toContain(ALPHA);

  // Logs: every row belongs to the caller's company; none cross over.
  for (const [companyId, userIds] of [
    [companyAId, [ownerAId, opsAId, techAId, techA2Id]],
    [companyBId, [ownerBId]],
  ] as const) {
    const { data: msgs } = await admin!
      .from('cadenza_ops_agent_messages')
      .select('company_id, user_id, content')
      .eq('company_id', companyId);
    expect((msgs ?? []).length).toBeGreaterThan(0);
    for (const m of msgs ?? []) {
      expect(userIds).toContain(m.user_id);
      expect(String(m.content ?? '')).not.toContain(companyId === companyAId ? BRAVO : ALPHA);
    }
  }

  // RLS (user JWT): a user cannot read the other company's conversation log.
  const { data: bravoLog } = await admin!
    .from('cadenza_ops_agent_conversations')
    .select('id')
    .eq('company_id', companyBId);
  expect((bravoLog ?? []).length).toBeGreaterThan(0);
  const userClient = createClient(SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '', {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const signIn = await userClient.auth.signInWithPassword({ email: OWNER_A_EMAIL, password: PASSWORD });
  expect(signIn.error, signIn.error?.message).toBeNull();
  const visible = await userClient.from('cadenza_ops_agent_conversations').select('company_id');
  expect(visible.error).toBeNull();
  expect((visible.data ?? []).length).toBeGreaterThan(0);
  for (const row of visible.data ?? []) expect(row.company_id).toBe(companyAId);
  const visibleMsgs = await userClient.from('cadenza_ops_agent_messages').select('company_id');
  for (const row of visibleMsgs.data ?? []) expect(row.company_id).toBe(companyAId);
});

test('AC-1 / AC-2: operations is allowed; a technician has no button and gets 403; anonymous gets 401', async ({
  browser,
}) => {
  test.setTimeout(120_000);

  // 401 without a session, 403 for a technician, 200 for operations; status mirrors it.
  const anon = await anonApi.post('/api/ops-agent/chat', { data: chatBody('hello') });
  expect(anon.status()).toBe(401);
  expect((await anonApi.get('/api/ops-agent/status')).status()).toBe(401);

  const tech = await techApi.post('/api/ops-agent/chat', { data: chatBody("Show me today's jobs") });
  expect(tech.status()).toBe(403);
  expect((await tech.json()).code).toBe('FORBIDDEN');
  expect(await (await techApi.get('/api/ops-agent/status')).json()).toEqual({ enabled: false });

  const ops = await opsApi.post('/api/ops-agent/chat', { data: chatBody("Show me today's jobs") });
  expect(ops.status()).toBe(200);
  expect(await (await opsApi.get('/api/ops-agent/status')).json()).toMatchObject({ enabled: true });

  // The technician logged a failed attempt nowhere: no log rows for that user.
  const { data: techRows } = await admin!
    .from('cadenza_ops_agent_messages')
    .select('id')
    .eq('user_id', techAId);
  expect(techRows ?? []).toEqual([]);

  // UI: operations sees the button; the technician does not, and the shortcut opens nothing.
  const opsPage = await newPage(browser);
  await uiLogin(opsPage, OPS_A_EMAIL);
  await expect(assistantButton(opsPage)).toBeVisible({ timeout: 30_000 });

  const techPage = await newPage(browser);
  const statusCalls: number[] = [];
  techPage.on('response', (r) => {
    if (r.url().includes('/api/ops-agent/status')) statusCalls.push(r.status());
  });
  await uiLogin(techPage, TECH_A_EMAIL);
  await techPage.goto(`${BASE_URL}/en/dashboard`, { waitUntil: 'networkidle' });
  await expect.poll(() => statusCalls.length, { timeout: 15_000 }).toBeGreaterThan(0).catch(() => undefined);
  await expect(assistantButton(techPage)).toHaveCount(0);
  await expect(techPage.getByText('Ask Cadenza')).toHaveCount(0);
  await techPage.keyboard.press('ControlOrMeta+k');
  await techPage.waitForTimeout(500);
  await expect(sheet(techPage)).toHaveCount(0);
});

test('AC-UX-2: when the assistant is disabled there is no button and the shortcut is inert', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await newPage(browser);
  // Simulates the flag being off (the status route answers { enabled: false }); the chat route
  // returning 403 OPS_AGENT_DISABLED is covered by the route unit tests.
  await page.route('**/api/ops-agent/status', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ enabled: false }) }),
  );
  await uiLogin(page, OWNER_A_EMAIL);
  await page.goto(`${BASE_URL}/en/dashboard`, { waitUntil: 'networkidle' });
  await expect(page.locator('aside').first()).toBeVisible();
  await expect(assistantButton(page)).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+k');
  await page.waitForTimeout(500);
  await expect(sheet(page)).toHaveCount(0);
});

test('AC-UX-4: the error state shows the inline copy and keeps the composer usable', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await newPage(browser, true);
  await page.route('**/api/ops-agent/chat', (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'boom' }) }),
  );
  await uiLogin(page, OWNER_A_EMAIL);
  await page.goto(`${BASE_URL}/en/dashboard`, { waitUntil: 'networkidle' });
  await assistantButton(page).click();
  await ask(page, 'How many jobs today?');

  const error = page.getByTestId('ops-agent-error');
  await expect(error).toContainText('The assistant could not answer that question. You can try again.');
  await expect(error).toContainText('Nothing in your data was changed.');
  await expect(page.getByTestId('ops-agent-user-message')).toContainText('How many jobs today?');
  await expect(composer(page)).toBeEnabled();
  await composer(page).fill('retry please');
  await expect(page.getByTestId('ops-agent-send')).toBeEnabled();
  await page.waitForTimeout(1500);
});

test('AC-6 + AC-UX-4: at the monthly cap the Sheet is paused, the model is not called, and the attempt is logged', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const { count: assistantBefore } = await admin!
    .from('cadenza_ops_agent_messages')
    .select('id', { count: 'exact', head: true })
    .eq('company_id', companyAId)
    .eq('role', 'assistant');
  const { count: toolsBefore } = await admin!
    .from('cadenza_ops_agent_tool_calls')
    .select('id', { count: 'exact', head: true })
    .eq('company_id', companyAId);

  await setCap(companyAId, 0); // month-to-date cost >= cap, so the cap is reached
  try {
    // API: clear message + code, nothing reaches the model or the tools.
    const res = await ownerApi.post('/api/ops-agent/chat', { data: chatBody('How many jobs today?') });
    expect(res.status()).toBe(429);
    const body = await res.json();
    expect(body.code).toBe('OPS_AGENT_CAP_REACHED');
    expect(body.error).toMatch(/monthly cost limit/);
    expect(await (await ownerApi.get('/api/ops-agent/status')).json()).toEqual({ enabled: true, capReached: true });

    // Logged with zero model tokens.
    const { data: attempts } = await admin!
      .from('cadenza_ops_agent_messages')
      .select('role, content, input_tokens, output_tokens, cost_usd, model_id')
      .eq('company_id', companyAId)
      .eq('content', 'OPS_AGENT_CAP_REACHED');
    expect((attempts ?? []).length).toBeGreaterThan(0);
    for (const row of attempts ?? []) {
      expect(row.role).toBe('system');
      expect(Number(row.input_tokens)).toBe(0);
      expect(Number(row.output_tokens)).toBe(0);
      expect(Number(row.cost_usd)).toBe(0);
      expect(row.model_id).toBeNull();
    }
    const { count: assistantAfter } = await admin!
      .from('cadenza_ops_agent_messages')
      .select('id', { count: 'exact', head: true })
      .eq('company_id', companyAId)
      .eq('role', 'assistant');
    const { count: toolsAfter } = await admin!
      .from('cadenza_ops_agent_tool_calls')
      .select('id', { count: 'exact', head: true })
      .eq('company_id', companyAId);
    expect(assistantAfter).toBe(assistantBefore);
    expect(toolsAfter).toBe(toolsBefore);

    // Company B is unaffected by company A's cap.
    const other = await ownerBApi.post('/api/ops-agent/chat', { data: chatBody('Show me today\'s jobs') });
    expect(other.status()).toBe(200);

    // UI: the Sheet shows the cap copy and the composer is disabled.
    const page = await newPage(browser, true);
    await uiLogin(page, OWNER_A_EMAIL);
    await page.goto(`${BASE_URL}/en/dashboard`, { waitUntil: 'networkidle' });
    await assistantButton(page).click();
    await expect(page.getByTestId('ops-agent-cap-reached')).toContainText(
      "The operations assistant has reached this company's monthly cost limit.",
    );
    await expect(composer(page)).toBeDisabled();
    await expect(page.getByTestId('ops-agent-send')).toBeDisabled();
    await expect(page.getByTestId('ops-agent-empty')).toHaveCount(0);
    await page.waitForTimeout(2000);
  } finally {
    await setCap(companyAId, 5);
  }

  // Back under the cap: it works again.
  const again = await ownerApi.post('/api/ops-agent/chat', { data: chatBody("Show me today's jobs") });
  expect(again.status()).toBe(200);
});

test('AC-UX-5: Spanish copy follows the locale', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await newPage(browser);
  await uiLogin(page, OWNER_A_EMAIL);
  await page.goto(`${BASE_URL}/es/dashboard`, { waitUntil: 'networkidle' });

  const button = assistantButton(page, BUTTON_ARIA_ES);
  await expect(button).toBeVisible({ timeout: 30_000 });
  await expect(button).toContainText('Preguntar a Cadenza');
  await expect(button).toContainText('⌘K');
  await button.click();
  await expect(sheet(page)).toContainText('Preguntar a Cadenza');
  await expect(page.getByTestId('ops-agent-empty')).toContainText('Pregunta por el trabajo de hoy');
  await expect(composer(page)).toHaveAttribute('placeholder', 'Escribe una pregunta, o @ para mencionar a alguien…');
  await expect(page.getByTestId('ops-agent-send')).toContainText('Enviar');
  await expect(page.getByRole('button', { name: 'Cerrar', exact: true })).toBeVisible();
  await page.keyboard.press('ControlOrMeta+k');
  await expect(sheet(page)).toHaveCount(0);
});

// ---------------------------------------------------------------------------------------------
// KAN-217: @mentions in Preguntar a Cadenza. Same QA-tenant pattern; nothing is notified.
// ---------------------------------------------------------------------------------------------

const GONE_EMAIL = `qa-billing-${RUN_ID}-gone@cadenzaops.com`;
const DUP_EMAIL_1 = `qa-billing-${RUN_ID}-dup1@cadenzaops.com`;
const DUP_EMAIL_2 = `qa-billing-${RUN_ID}-dup2@cadenzaops.com`;
const DUP_NAME = 'QA Ops Dup Person';
let mentionPeopleReady = false;
let goneId = '';
let dup1Id = '';
let dup2Id = '';

async function ensureMentionPeople() {
  if (mentionPeopleReady) return;
  goneId = await createMember(GONE_EMAIL, 'QA Ops Zed Inactive', companyAId, 'technician');
  const { error } = await admin!.from('cadenza_profiles').update({ is_active: false }).eq('id', goneId);
  expect(error, error?.message).toBeNull();
  dup1Id = await createMember(DUP_EMAIL_1, DUP_NAME, companyAId, 'technician');
  dup2Id = await createMember(DUP_EMAIL_2, DUP_NAME, companyAId, 'operations');
  mentionPeopleReady = true;
}

type MentionRow = { userId: string; displayName: string; role: string; isActive: boolean };

async function listMentions(api: APIRequestContext, q = ''): Promise<MentionRow[]> {
  const res = await api.get(`/api/ops-agent/mentions?q=${encodeURIComponent(q)}`);
  expect(res.status()).toBe(200);
  return (await res.json()).data as MentionRow[];
}

test('KAN-217 AC-2 / AC-6 / AC-7 / AC-10: mentions API gate, company isolation, inactive last, duplicate names', async () => {
  await ensureMentionPeople();

  expect((await anonApi.get('/api/ops-agent/mentions')).status()).toBe(401);
  const tech = await techApi.get('/api/ops-agent/mentions');
  expect(tech.status()).toBe(403);
  expect((await tech.json()).code).toBe('FORBIDDEN');

  const all = await listMentions(ownerApi, 'QA Ops');
  const ids = all.map((r) => r.userId);
  expect(ids).toEqual(expect.arrayContaining([ownerAId, opsAId, techAId, dup1Id, dup2Id, goneId]));
  expect(ids).not.toContain(ownerBId); // company B never appears
  expect(all.find((r) => r.userId === goneId)?.isActive).toBe(false);
  const firstInactive = all.findIndex((r) => !r.isActive);
  expect(all.slice(firstInactive).every((r) => !r.isActive)).toBe(true);

  const dups = (await listMentions(ownerApi, 'dup person')).filter((r) => r.displayName === DUP_NAME);
  expect(dups.map((r) => r.userId).sort()).toEqual([dup1Id, dup2Id].sort());
  expect(dups.map((r) => r.role).sort()).toEqual(['operations', 'technician']);

  // Company B sees only itself, never company A's people.
  const bList = await listMentions(ownerBApi, 'QA Ops');
  expect(bList.map((r) => r.userId)).toEqual([ownerBId]);

  const raw = JSON.stringify(all);
  expect(raw).not.toMatch(/@cadenzaops\.com|phone|email/i);
});

test('KAN-217 AC-2 / AC-5 / AC-8: chat validates mentions; a forged foreign id is dropped; a bare @Name stores nothing', async () => {
  await ensureMentionPeople();
  const forged = `@[QA Ops Owner B](user:${ownerBId})`;
  const res = await ownerApi.post('/api/ops-agent/chat', {
    data: chatBody(`reassign to ${forged}`, { mentions: [{ userId: ownerBId, displayName: 'QA Ops Owner B' }] }),
  });
  expect(res.status()).toBe(200);
  await res.text();

  const valid = await ownerApi.post('/api/ops-agent/chat', {
    data: chatBody(`status of @[Spoofed](user:${techAId})`, { mentions: [{ userId: techAId, displayName: 'Spoofed' }] }),
  });
  expect(valid.status()).toBe(200);
  await valid.text();

  const bare = await ownerApi.post('/api/ops-agent/chat', { data: chatBody('status of @QA Ops Tech A') });
  expect(bare.status()).toBe(200);
  await bare.text();

  const { data: rows } = await admin!
    .from('cadenza_ops_agent_messages')
    .select('content, mentions')
    .eq('company_id', companyAId)
    .eq('role', 'user')
    .order('created_at', { ascending: false })
    .limit(3);
  const [bareRow, validRow, forgedRow] = rows ?? [];
  expect(forgedRow.mentions).toBeNull();
  expect(String(forgedRow.content)).not.toContain(ownerBId);
  expect(validRow.mentions).toEqual([
    { user_id: techAId, display_name: 'QA Ops Tech A', role: 'technician', is_active: true },
  ]);
  expect(bareRow.mentions).toBeNull();
});

test('KAN-217 AC-1 / AC-3 / AC-4 / AC-UX-1: @ opens the list, keyboard picks without sending, chip survives in the transcript', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  await ensureMentionPeople();
  const page = await newPage(browser, true);
  await uiLogin(page, OWNER_A_EMAIL);
  await page.goto(`${BASE_URL}/en/dashboard`, { waitUntil: 'networkidle' });
  await assistantButton(page).click();
  await expect(composer(page)).toBeFocused();
  await page.waitForTimeout(800);

  // AC-1: @ opens an inline listbox above the composer; no new menu item.
  await composer(page).pressSequentially('hola @');
  const listbox = page.getByRole('listbox');
  await expect(listbox).toBeVisible();
  await page.screenshot({
    path: 'test-results/kan-217-mentions-1280.png',
    animations: 'disabled',
  });
  await expect(composer(page)).toHaveAttribute('role', 'combobox');
  await expect(page.locator('aside')).not.toContainText(/mention|teammates/i);
  const listBox = (await listbox.boundingBox())!;
  const composerBox = (await composer(page).boundingBox())!;
  expect(listBox.y + listBox.height).toBeLessThanOrEqual(composerBox.y + 1);

  // An email address does not open the list.
  await composer(page).fill('write me@example.com');
  await expect(listbox).toHaveCount(0);

  // AC-3: Escape closes only the list (typed text stays, Sheet stays open).
  // The mention query is the single word after `@` (spaces end it), so type `@tech`.
  await composer(page).fill('reasigna a @tech');
  await expect(page.getByRole('option').first()).toBeVisible({ timeout: 10_000 });
  await page.keyboard.press('Escape');
  await expect(listbox).toHaveCount(0);
  await expect(sheet(page)).toBeVisible();
  await expect(composer(page)).toHaveValue('reasigna a @tech');

  // Narrow the query, then Enter picks the highlighted person and does NOT send.
  // Escape dismissed this @ trigger; clear the field so a new `@` can open the list again.
  await composer(page).fill('');
  await composer(page).pressSequentially('reasigna a @a2');
  await expect(page.getByRole('option').first()).toContainText('QA Ops Tech A2', { timeout: 10_000 });
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('ops-agent-user-message')).toHaveCount(0); // not sent
  await expect(composer(page)).toHaveValue('reasigna a @QA Ops Tech A2 ');
  await expect(page.getByTestId('ops-agent-composer-chips').getByTestId('mention-chip')).toContainText('@QA Ops Tech A2');

  // Enter with the list closed sends; AC-4: the bubble shows a chip, not the raw token.
  await page.keyboard.type('mañana');
  await page.keyboard.press('Enter');
  const bubble = page.getByTestId('ops-agent-user-message').last();
  await expect(bubble.getByTestId('mention-chip')).toContainText('@QA Ops Tech A2');
  await expect(bubble).not.toContainText('user:');
  await expect(bubble).not.toContainText(techA2Id);
  await expect(page.getByTestId('ops-agent-assistant-message').last()).toBeVisible({ timeout: 30_000 });
});

test('KAN-217 AC-UX-3: at 375 px the listbox sits above the composer, scrolls, and does not cover the close control', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  await ensureMentionPeople();
  const page = await newPage(browser, true);
  await page.setViewportSize({ width: 375, height: 700 });
  await uiLogin(page, OWNER_A_EMAIL);
  await page.goto(`${BASE_URL}/en/dashboard`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await assistantButton(page).click();
  await expect(composer(page)).toBeFocused();
  await page.waitForTimeout(800);
  await composer(page).pressSequentially('@');
  const listbox = page.getByRole('listbox');
  await expect(listbox).toBeVisible();
  await page.screenshot({
    path: 'test-results/kan-217-mentions-375.png',
    animations: 'disabled',
  });
  const popup = page.getByTestId('mention-popup');
  const popupBox = (await popup.boundingBox())!;
  const composerBox = (await composer(page).boundingBox())!;
  const closeBox = (await page.getByRole('button', { name: 'Close', exact: true }).boundingBox())!;
  expect(popupBox.y + popupBox.height).toBeLessThanOrEqual(composerBox.y + 1);
  expect(popupBox.y).toBeGreaterThanOrEqual(closeBox.y + closeBox.height);
  expect(popupBox.height).toBeLessThanOrEqual(700 * 0.4 + 2);
});

test('KAN-217 AC-11: Spanish listbox labels', async ({ browser }) => {
  test.setTimeout(120_000);
  await ensureMentionPeople();
  const page = await newPage(browser, true);
  await uiLogin(page, OWNER_A_EMAIL);
  await page.goto(`${BASE_URL}/es/dashboard`, { waitUntil: 'networkidle' });
  await assistantButton(page, BUTTON_ARIA_ES).click();
  await expect(composer(page)).toBeFocused();
  await page.waitForTimeout(800);
  await composer(page).pressSequentially('@zed');
  const option = page.getByRole('option').first();
  await expect(option).toContainText('QA Ops Zed Inactive');
  await expect(option).toContainText('Técnico');
  await expect(option).toContainText('Inactivo');
});

