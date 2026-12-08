#!/usr/bin/env tsx
/**
 * QA Sim company seed — "QA Sim Pools".
 *
 * Idempotent tenant for local Maestro / simulator technician-day runs.
 *
 * SAFETY
 *  - Every write is scoped to SIM_COMPANY_ID (hardcoded below). The shared QA
 *    company and Demo Caicos company are refused explicitly.
 *  - Refuses to run when CI is set. Never wire this into CI.
 *  - Users are only touched if their profile is absent or already belongs to
 *    the sim company.
 *  - Soft-delete tables are never hard-deleted.
 *  - Passwords are written ONLY to the env file (chmod 600) and never printed.
 *  - Emails/names intentionally do NOT match qa-billing-* cleanup or
 *    qa-seed-cleanup patterns (qa-tech2/3, "QA Billing *").
 *
 * USAGE
 *   NODE_PATH=./node_modules npx tsx scripts/sim-company/seed.ts [options]
 *
 *   --dry-run          Print planned counts only (no network)
 *   --today            (Re)create TODAY's jobs for both techs as pending
 *   --reset-today      With --today: soft-delete today's reports/photos/voice
 *                      notes for this company, then reset jobs to pending
 *   --history          Add COMPLETED jobs for the last 14 weekdays (payroll / reports demo data; idempotent)
 *   --billing-free     Cancel only the seeded fake subscription so the owner is on Free
 *                      (lets a real Stripe TEST-mode Checkout run for this tenant)
 *   --env-file <path>  Credentials file (default ~/.cadenza-sim/qa-sim.env)
 *
 * Env: SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) + SUPABASE_SERVICE_ROLE_KEY
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { randomBytes } from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

export const SIM_COMPANY_ID = '5a700000-a700-4000-8000-0000000000a1';
const QA_COMPANY_ID = '45173a02-9f30-4a07-89bb-16923bd043b5';
const DEMO_COMPANY_ID = 'de300000-ca1c-4c05-8000-0000000000d0';
const SIM_COMPANY_NAME = 'QA Sim Pools';
/**
 * The technician app uses the DEVICE local calendar date, and the iOS Simulator follows the host Mac's
 * timezone, so "today" defaults to this machine's timezone. Override with QA_SIM_TZ if needed.
 */
const TZ = process.env.QA_SIM_TZ || Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Chicago';
const PLAN_ID = 'plan_necessary_month';
const SEAT_QUANTITY = 5;
const PROVIDER_SUB_ID = 'sub_qa_sim_pools';
const PROVIDER_CUST_ID = 'cus_qa_sim_pools';
const DEFAULT_ENV_FILE = path.join(os.homedir(), '.cadenza-sim', 'qa-sim.env');
const PORTAL_URL_PLACEHOLDER = 'https://admin-test.cadenzaops.com';

if ((SIM_COMPANY_ID as string) === QA_COMPANY_ID) throw new Error('SIM_COMPANY_ID must not be the QA company');
if ((SIM_COMPANY_ID as string) === DEMO_COMPANY_ID) throw new Error('SIM_COMPANY_ID must not be the demo company');

const OWNER = {
  email: 'qa-sim-owner@cadenzaops.com',
  fullName: 'QA Sim Owner',
  role: 'owner',
  envKey: 'QA_SIM_OWNER',
};
const TECHS = [
  { email: 'qa-sim-tech1@cadenzaops.com', fullName: 'QA Sim Tech One', role: 'technician', envKey: 'QA_SIM_TECH1', routeName: 'QA Sim Route Tech One' },
  { email: 'qa-sim-tech2@cadenzaops.com', fullName: 'QA Sim Tech Two', role: 'technician', envKey: 'QA_SIM_TECH2', routeName: 'QA Sim Route Tech Two' },
] as const;

const CANT_REASONS = [
  { slug: 'gate_locked', label: 'Gate locked' },
  { slug: 'dog_in_yard', label: 'Dog in yard' },
  { slug: 'customer_request', label: 'Customer asked to skip' },
  { slug: 'weather', label: 'Weather' },
];

/** Invented Davie / Broward clients — no real customer data. */
const CLIENTS: {
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  lat: number;
  lng: number;
  gate_code: string | null;
  pool_type: string;
  pool_surface: string;
  equipment_notes: string;
  notes: string;
  techIndex: 0 | 1;
  routeOrder: number;
}[] = [
  { customer_name: 'Nora Ellison', customer_email: 'nora.ellison.sim@example.com', customer_phone: '(954) 555-2101', address: '120 Lagoon Crest Way', city: 'Davie', state: 'FL', zip: '33314', lat: 26.0642, lng: -80.2331, gate_code: '2101', pool_type: 'residential', pool_surface: 'plaster', equipment_notes: 'Pentair SuperFlo, cartridge filter', notes: 'Side gate on the left', techIndex: 0, routeOrder: 1 },
  { customer_name: 'Marcus Quill', customer_email: 'marcus.quill.sim@example.com', customer_phone: '(954) 555-2102', address: '48 Seabreeze Hollow Ln', city: 'Davie', state: 'FL', zip: '33328', lat: 26.0628, lng: -80.2714, gate_code: null, pool_type: 'residential', pool_surface: 'pebble', equipment_notes: 'Hayward MaxFlo, sand filter', notes: 'Call before arrival', techIndex: 0, routeOrder: 2 },
  { customer_name: 'Priya Sandoval', customer_email: 'priya.sandoval.sim@example.com', customer_phone: '(954) 555-2103', address: '305 Coral Lantern Ct', city: 'Davie', state: 'FL', zip: '33324', lat: 26.0851, lng: -80.2519, gate_code: '4412', pool_type: 'residential', pool_surface: 'tile', equipment_notes: 'Jandy VS pump, DE filter', notes: 'Dog in yard — close gate', techIndex: 0, routeOrder: 3 },
  { customer_name: 'Evan Cobalt', customer_email: 'evan.cobalt.sim@example.com', customer_phone: '(954) 555-2104', address: '77 Palmetto Quay Dr', city: 'Davie', state: 'FL', zip: '33330', lat: 26.0715, lng: -80.3182, gate_code: null, pool_type: 'residential', pool_surface: 'vinyl', equipment_notes: 'IntelliFlo VSF, salt cell', notes: 'Screen enclosure door sticks', techIndex: 0, routeOrder: 4 },
  { customer_name: 'Lila Fenwick', customer_email: 'lila.fenwick.sim@example.com', customer_phone: '(954) 555-2105', address: '212 Heron Glade Ter', city: 'Davie', state: 'FL', zip: '33314', lat: 26.0589, lng: -80.2921, gate_code: '9088', pool_type: 'residential', pool_surface: 'plaster', equipment_notes: 'Hayward Super Pump, cartridge', notes: 'Prefers mornings', techIndex: 0, routeOrder: 5 },
  { customer_name: 'Theo Bramwell', customer_email: 'theo.bramwell.sim@example.com', customer_phone: '(954) 555-2201', address: '9 Sandpiper Loop', city: 'Cooper City', state: 'FL', zip: '33328', lat: 26.0482, lng: -80.2788, gate_code: '3310', pool_type: 'residential', pool_surface: 'pebble', equipment_notes: 'Polaris cleaner, Clean & Clear', notes: 'Hose bib on east side', techIndex: 1, routeOrder: 1 },
  { customer_name: 'Aisha Renwick', customer_email: 'aisha.renwick.sim@example.com', customer_phone: '(954) 555-2202', address: '640 Mangrove Arc Blvd', city: 'Cooper City', state: 'FL', zip: '33024', lat: 26.0321, lng: -80.2654, gate_code: null, pool_type: 'residential', pool_surface: 'fiberglass', equipment_notes: 'Pentair WhisperFlo, sand filter', notes: 'Pool heater seasonal', techIndex: 1, routeOrder: 2 },
  { customer_name: 'Jonah Pratt', customer_email: 'jonah.pratt.sim@example.com', customer_phone: '(954) 555-2203', address: '18 Driftwood Cove Pl', city: 'Weston', state: 'FL', zip: '33326', lat: 26.1004, lng: -80.3698, gate_code: '5521', pool_type: 'residential', pool_surface: 'plaster', equipment_notes: 'Variable-speed pump, cartridge', notes: 'Gate code changes quarterly', techIndex: 1, routeOrder: 3 },
  { customer_name: 'Mira Holbrook', customer_email: 'mira.holbrook.sim@example.com', customer_phone: '(954) 555-2204', address: '451 Tidewater Mist Rd', city: 'Weston', state: 'FL', zip: '33326', lat: 26.1122, lng: -80.3511, gate_code: null, pool_type: 'residential', pool_surface: 'tile', equipment_notes: 'Salt system — check cell', notes: 'Park on street only', techIndex: 1, routeOrder: 4 },
  { customer_name: 'Felix Ordway', customer_email: 'felix.ordway.sim@example.com', customer_phone: '(954) 555-2205', address: '33 Bluewave Commons Cir', city: 'Plantation', state: 'FL', zip: '33317', lat: 26.1245, lng: -80.2412, gate_code: '1177', pool_type: 'commercial', pool_surface: 'plaster', equipment_notes: 'Commercial sand filter bank', notes: 'Office opens at 8am', techIndex: 1, routeOrder: 5 },
];

type SB = SupabaseClient;

interface Opts {
  dryRun: boolean;
  today: boolean;
  resetToday: boolean;
  billingFree: boolean;
  history: boolean;
  envFile: string;
}

export function parseArgs(argv: string[]): Opts {
  const o: Opts = { dryRun: false, today: false, resetToday: false, billingFree: false, history: false, envFile: DEFAULT_ENV_FILE };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const v = () => {
      const x = argv[++i];
      if (!x) throw new Error(`${a} needs a value`);
      return x;
    };
    switch (a) {
      case '--dry-run':
        o.dryRun = true;
        break;
      case '--today':
        o.today = true;
        break;
      case '--reset-today':
        o.resetToday = true;
        break;
      case '--history':
        o.history = true;
        break;
      case '--billing-free':
        o.billingFree = true;
        break;
      case '--env-file':
        o.envFile = v();
        break;
      case '-h':
      case '--help':
        console.log('See header of scripts/sim-company/seed.ts and scripts/sim-company/README.md');
        process.exit(0);
      default:
        throw new Error(`Unknown argument: ${a}`);
    }
  }
  if (o.resetToday && !o.today) {
    // Convenience: --reset-today implies --today
    o.today = true;
  }
  return o;
}

function todayInTz(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: TZ });
}

function strongPassword(): string {
  return randomBytes(18).toString('base64url') + 'Aa1!';
}

async function must<T>(
  p: PromiseLike<{ data: T; error: { message: string } | null }>,
  label: string,
): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(`${label}: ${error.message}`);
  return data;
}

function assertNotCi(): void {
  if (process.env.CI) throw new Error('Refusing: CI is set. Never run sim-company seed in CI.');
}

function assertCompanyGuard(companyId: string): void {
  if (companyId !== SIM_COMPANY_ID) throw new Error(`Refusing: company ${companyId} is not the QA Sim company`);
  if (companyId === QA_COMPANY_ID) throw new Error('Refusing: QA company');
  if (companyId === DEMO_COMPANY_ID) throw new Error('Refusing: demo company');
}

interface CredsFile {
  path: string;
  passwords: Map<string, string>;
  raw: Record<string, string>;
}

function loadOrInitCreds(envFile: string): CredsFile {
  const raw: Record<string, string> = {};
  const passwords = new Map<string, string>();
  if (fs.existsSync(envFile)) {
    const text = fs.readFileSync(envFile, 'utf8');
    for (const line of text.split('\n')) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const eq = t.indexOf('=');
      if (eq < 0) continue;
      const k = t.slice(0, eq).trim();
      let v = t.slice(eq + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      raw[k] = v;
    }
    for (const u of [OWNER, ...TECHS]) {
      const pw = raw[`${u.envKey}_PASSWORD`];
      if (pw) passwords.set(u.email.toLowerCase(), pw);
    }
  }
  return { path: envFile, passwords, raw };
}

function writeCreds(
  envFile: string,
  accounts: { email: string; password: string; role: string; user_id: string; envKey: string }[],
): void {
  const dir = path.dirname(envFile);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  try {
    fs.chmodSync(dir, 0o700);
  } catch {
    /* best-effort */
  }

  // Preserve user-set overrides when rewriting the file.
  const keep: Record<string, string> = {};
  if (fs.existsSync(envFile)) {
    for (const line of fs.readFileSync(envFile, 'utf8').split('\n')) {
      const m = /^(QA_SIM_APP_PATH|QA_SIM_OUTPUT_ROOT)=(.+)$/.exec(line.trim());
      if (m) keep[m[1]] = m[2];
    }
  }
  const byKey = new Map(accounts.map((a) => [a.envKey, a]));
  // Called after each user (crash-safe), so later accounts may not exist yet.
  const acct = (key: string) => {
    const a = byKey.get(key);
    return [`${key}_EMAIL=${a?.email ?? ''}`, `${key}_PASSWORD=${a?.password ?? ''}`, `${key}_USER_ID=${a?.user_id ?? ''}`];
  };

  const lines = [
    '# QA Sim Pools credentials — chmod 600. Do not commit. Do not print.',
    `QA_SIM_COMPANY_ID=${SIM_COMPANY_ID}`,
    `QA_SIM_COMPANY_NAME="${SIM_COMPANY_NAME}"`,
    `QA_SIM_PORTAL_URL=${PORTAL_URL_PLACEHOLDER}`,
    ...acct(OWNER.envKey),
    ...acct(TECHS[0].envKey),
    ...acct(TECHS[1].envKey),
    '# Optional overrides used by technician-day.sh (kept across seed runs)',
    ...['QA_SIM_APP_PATH', 'QA_SIM_OUTPUT_ROOT'].map((k) => (keep[k] ? `${k}=${keep[k]}` : `# ${k}=`)),
    '',
  ];
  fs.writeFileSync(envFile, lines.join('\n'), { mode: 0o600 });
  fs.chmodSync(envFile, 0o600);
}

async function ensureUsers(
  sb: SB,
  creds: CredsFile,
): Promise<{ ids: Map<string, string>; created: number; reset: number }> {
  const accounts = [OWNER, ...TECHS];
  const all: { id: string; email?: string }[] = [];
  for (let page = 1; page < 200; page++) {
    const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`listUsers: ${error.message}`);
    all.push(...data.users);
    if (data.users.length < 1000) break;
  }
  const byEmail = new Map(all.map((u) => [(u.email ?? '').toLowerCase(), u.id]));

  const result: { email: string; password: string; role: string; user_id: string; envKey: string }[] = [];
  let created = 0;
  let reset = 0;

  for (const a of accounts) {
    const email = a.email.toLowerCase();
    const meta = { company_id: SIM_COMPANY_ID, role: a.role, full_name: a.fullName };
    let id = byEmail.get(email);
    let password = creds.passwords.get(email);

    if (id) {
      const prof = await must(
        sb.from('cadenza_profiles').select('company_id').eq('id', id).maybeSingle(),
        'profile lookup',
      );
      if (prof && prof.company_id !== SIM_COMPANY_ID) {
        throw new Error(`Refusing: ${email} belongs to another company`);
      }
      if (!password) {
        password = strongPassword();
        const { error: upErr } = await sb.auth.admin.updateUserById(id, { password, user_metadata: meta });
        if (upErr) throw new Error(`reset ${email}: ${upErr.message}`);
        reset++;
      } else {
        // Keep password stable; refresh metadata
        await sb.auth.admin.updateUserById(id, { user_metadata: meta });
      }
      if (!prof) {
        await must(
          sb.from('cadenza_profiles').insert({
            id,
            company_id: SIM_COMPANY_ID,
            role: a.role,
            full_name: a.fullName,
          }),
          `profile ${email}`,
        );
      }
    } else {
      password = password ?? strongPassword();
      const { data, error: cErr } = await sb.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: meta,
      });
      if (cErr || !data.user) throw new Error(`createUser ${email}: ${cErr?.message ?? 'no user'}`);
      id = data.user.id;
      created++;
      const prof = await must(
        sb.from('cadenza_profiles').select('id').eq('id', id).maybeSingle(),
        'profile check',
      );
      if (!prof) {
        await must(
          sb.from('cadenza_profiles').insert({
            id,
            company_id: SIM_COMPANY_ID,
            role: a.role,
            full_name: a.fullName,
          }),
          `profile ${email}`,
        );
      }
    }

    await must(
      sb
        .from('cadenza_profiles')
        .update({ role: a.role, full_name: a.fullName, is_active: true, company_id: SIM_COMPANY_ID })
        .eq('id', id)
        .eq('company_id', SIM_COMPANY_ID),
      `profile update ${email}`,
    );

    result.push({ email, password: password!, role: a.role, user_id: id!, envKey: a.envKey });
    writeCreds(creds.path, result); // persist after each user so a crash never loses a password
  }

  return { ids: new Map(result.map((r) => [r.email, r.user_id])), created, reset };
}

/** Properties are keyed by customer_name (unique, invented) so address edits update in place. */
const propKey = (name: string) => name.trim().toLowerCase();

async function seedFull(sb: SB, o: Opts): Promise<void> {
  assertCompanyGuard(SIM_COMPANY_ID);
  const C = SIM_COMPANY_ID;
  const creds = loadOrInitCreds(o.envFile);

  console.log(`🌱 Seeding ${SIM_COMPANY_NAME} (${C})`);

  const existing = await must(sb.from('cadenza_companies').select('id').eq('id', C).maybeSingle(), 'company');
  const companyRow = {
    name: SIM_COMPANY_NAME,
    subscription_tier: 'standard',
    phone: '(954) 555-0199',
    email: 'qa-sim-office@example.com',
    address: '100 Lagoon Crest Way, Davie, FL 33328',
  };
  if (existing) await must(sb.from('cadenza_companies').update(companyRow).eq('id', C), 'company update');
  else await must(sb.from('cadenza_companies').insert({ id: C, ...companyRow }), 'company insert');

  const { ids, created, reset } = await ensureUsers(sb, creds);
  const ownerId = ids.get(OWNER.email)!;
  const techIds = TECHS.map((t) => ids.get(t.email)!);
  console.log(`  users: ${1 + TECHS.length} (${created} created, ${reset} password reset)`);
  console.log(`  credentials: ${o.envFile}`);

  // Paid Standard plan with seats (fake Stripe ids — same pattern as e2e live-status-board)
  const sub = await must(
    sb.from('cadenza_billing_subscriptions').select('id, quantity').eq('user_id', ownerId).eq('status', 'active').limit(1),
    'sub',
  );
  const revived = !sub?.length
    ? await must(
        sb
          .from('cadenza_billing_subscriptions')
          .update({ status: 'active', plan_id: PLAN_ID, quantity: SEAT_QUANTITY })
          .eq('user_id', ownerId)
          .eq('provider_subscription_id', PROVIDER_SUB_ID)
          .select('id'),
        'sub revive',
      )
    : null;
  if (revived?.length) {
    console.log(`  subscription: fake ${PROVIDER_SUB_ID} re-activated (${PLAN_ID})`);
  } else if (!sub?.length) {
    await must(
      sb.from('cadenza_billing_subscriptions').insert({
        user_id: ownerId,
        plan_id: PLAN_ID,
        status: 'active',
        provider: 'stripe',
        provider_subscription_id: PROVIDER_SUB_ID,
        provider_customer_id: PROVIDER_CUST_ID,
        quantity: SEAT_QUANTITY,
        current_period_start: new Date().toISOString(),
        current_period_end: new Date(Date.now() + 30 * 86400000).toISOString(),
      }),
      'sub insert',
    );
    console.log(`  subscription: ${PLAN_ID} qty ${SEAT_QUANTITY} (${PROVIDER_SUB_ID})`);
  } else {
    if ((sub[0] as { quantity?: number }).quantity !== SEAT_QUANTITY) {
      await must(
        sb
          .from('cadenza_billing_subscriptions')
          .update({ quantity: SEAT_QUANTITY, plan_id: PLAN_ID })
          .eq('id', (sub[0] as { id: string }).id)
          .eq('user_id', ownerId),
        'sub update qty',
      );
    }
    console.log(`  subscription: active (${PLAN_ID})`);
  }

  // Can't-service reasons
  const reasons = await must(sb.from('cadenza_cant_service_reasons').select('slug').eq('company_id', C), 'reasons');
  const haveR = new Set((reasons ?? []).map((r: { slug: string }) => r.slug));
  const newR = CANT_REASONS.filter((r) => !haveR.has(r.slug)).map((r, i) => ({
    company_id: C,
    slug: r.slug,
    label: r.label,
    sort_order: i + 1,
  }));
  if (newR.length) {
    const { error } = await sb.from('cadenza_cant_service_reasons').insert(newR);
    if (error) throw new Error(`reasons insert: ${error.message}`);
  }
  console.log(`  cant-service reasons: ${CANT_REASONS.length}`);

  // Properties (key: address+city)
  const { data: props, error: propsErr } = await sb
    .from('cadenza_properties')
    .select('id, customer_name')
    .eq('company_id', C);
  if (propsErr) throw new Error(`properties: ${propsErr.message}`);
  const propId = new Map((props ?? []).map((p) => [propKey(p.customer_name ?? ''), p.id as string]));
  let propsNew = 0;
  for (const p of CLIENTS) {
    const key = propKey(p.customer_name);
    if (propId.has(key)) {
      await must(
        sb
          .from('cadenza_properties')
          .update({
            customer_name: p.customer_name,
            customer_email: p.customer_email,
            customer_phone: p.customer_phone,
            address: p.address,
            city: p.city,
            state: p.state,
            zip: p.zip,
            lat: p.lat,
            lng: p.lng,
            gate_code: p.gate_code,
            pool_type: p.pool_type,
            pool_surface: p.pool_surface,
            equipment_notes: p.equipment_notes,
            notes: p.notes,
            is_active: true,
            technician_pay: 40,
          })
          .eq('id', propId.get(key)!)
          .eq('company_id', C),
        `prop update ${p.address}`,
      );
      continue;
    }
    const { data: ins, error } = await sb
      .from('cadenza_properties')
      .insert({
        company_id: C,
        customer_name: p.customer_name,
        customer_email: p.customer_email,
        customer_phone: p.customer_phone,
        address: p.address,
        city: p.city,
        state: p.state,
        zip: p.zip,
        lat: p.lat,
        lng: p.lng,
        gate_code: p.gate_code,
        pool_type: p.pool_type,
        pool_surface: p.pool_surface,
        equipment_notes: p.equipment_notes,
        notes: p.notes,
        is_active: true,
        technician_pay: 40,
      })
      .select('id')
      .single();
    if (error) throw new Error(`prop insert ${p.address}: ${error.message}`);
    propId.set(key, ins!.id as string);
    propsNew++;
  }
  console.log(`  properties: ${CLIENTS.length} (${propsNew} new)`);

  // Routes + stops + Mon–Fri schedules (revive soft-deleted)
  const dowToday = new Date(`${todayInTz()}T12:00:00Z`).getUTCDay();
  const routeIds: string[] = [];
  for (let ti = 0; ti < TECHS.length; ti++) {
    const tech = TECHS[ti];
    const techId = techIds[ti];
    const { data: existingRoutes } = await sb
      .from('cadenza_routes')
      .select('id, is_deleted')
      .eq('company_id', C)
      .eq('name', tech.routeName);

    let routeId = existingRoutes?.find((r) => !r.is_deleted)?.id as string | undefined;
    const soft = existingRoutes?.find((r) => r.is_deleted);
    if (!routeId && soft) {
      await must(
        sb
          .from('cadenza_routes')
          .update({ is_deleted: false, is_active: true, technician_id: techId, day_of_week: dowToday })
          .eq('id', soft.id)
          .eq('company_id', C),
        `revive route ${tech.routeName}`,
      );
      routeId = soft.id as string;
    }
    if (!routeId) {
      const { data: ins, error } = await sb
        .from('cadenza_routes')
        .insert({
          company_id: C,
          name: tech.routeName,
          technician_id: techId,
          day_of_week: dowToday,
          is_active: true,
          is_deleted: false,
        })
        .select('id')
        .single();
      if (error) throw new Error(`route insert: ${error.message}`);
      routeId = ins!.id as string;
    } else {
      await must(
        sb
          .from('cadenza_routes')
          .update({ technician_id: techId, is_active: true, day_of_week: dowToday })
          .eq('id', routeId)
          .eq('company_id', C),
        `route update ${tech.routeName}`,
      );
    }
    routeIds.push(routeId);

    const clients = CLIENTS.filter((c) => c.techIndex === ti);
    for (const c of clients) {
      const pid = propId.get(propKey(c.customer_name))!;
      const { data: stops } = await sb
        .from('cadenza_route_stops')
        .select('id, is_deleted')
        .eq('route_id', routeId)
        .eq('property_id', pid);

      let stopId = stops?.find((s) => !s.is_deleted)?.id as string | undefined;
      const softStop = stops?.find((s) => s.is_deleted);
      if (!stopId && softStop) {
        await must(
          sb
            .from('cadenza_route_stops')
            .update({
              is_deleted: false,
              stop_order: c.routeOrder,
              day_of_week: dowToday,
              service_frequency: 'weekly',
            })
            .eq('id', softStop.id),
          'revive stop',
        );
        stopId = softStop.id as string;
      }
      // Stops still require day_of_week + service_frequency (legacy columns; schedules own the pattern).
      // Use today's weekday so cron + --today stay aligned; --today also inserts jobs directly.
      if (!stopId) {
        const { data: ins, error } = await sb
          .from('cadenza_route_stops')
          .insert({
            route_id: routeId,
            property_id: pid,
            stop_order: c.routeOrder,
            day_of_week: dowToday,
            service_frequency: 'weekly',
            week_ordinal: null,
            is_deleted: false,
          })
          .select('id')
          .single();
        if (error) throw new Error(`stop insert: ${error.message}`);
        stopId = ins!.id as string;
      } else {
        await must(
          sb
            .from('cadenza_route_stops')
            .update({
              stop_order: c.routeOrder,
              day_of_week: dowToday,
              service_frequency: 'weekly',
            })
            .eq('id', stopId),
          'stop update',
        );
      }

      // One schedule segment per stop (unique on route_stop_id + effective_from)
      const { data: sch } = await sb
        .from('cadenza_route_stop_schedules')
        .select('id, is_deleted, day_of_week')
        .eq('route_stop_id', stopId)
        .eq('effective_from', '2020-01-01')
        .limit(5);
      const activeSch = sch?.find((s) => !s.is_deleted);
      const softSch = sch?.find((s) => s.is_deleted);
      if (activeSch) {
        if (activeSch.day_of_week !== dowToday) {
          await must(
            sb
              .from('cadenza_route_stop_schedules')
              .update({ day_of_week: dowToday, service_frequency: 'weekly' })
              .eq('id', activeSch.id),
            'schedule dow',
          );
        }
      } else if (softSch) {
        await must(
          sb
            .from('cadenza_route_stop_schedules')
            .update({ is_deleted: false, day_of_week: dowToday, service_frequency: 'weekly' })
            .eq('id', softSch.id),
          'revive schedule',
        );
      } else {
        const { error } = await sb.from('cadenza_route_stop_schedules').insert({
          route_stop_id: stopId,
          day_of_week: dowToday,
          service_frequency: 'weekly',
          week_ordinal: null,
          effective_from: '2020-01-01',
          is_deleted: false,
        });
        if (error && !/unique|duplicate/i.test(error.message)) {
          throw new Error(`schedule insert: ${error.message}`);
        }
      }
    }
  }
  console.log(`  routes: ${routeIds.length} (5 stops each)`);
  console.log('✅ Full seed done');
}

async function resetTodayArtifacts(sb: SB, date: string): Promise<{ reports: number; photos: number; notes: number }> {
  assertCompanyGuard(SIM_COMPANY_ID);
  const C = SIM_COMPANY_ID;

  const { data: jobs, error: jErr } = await sb
    .from('cadenza_service_jobs')
    .select('id')
    .eq('company_id', C)
    .eq('scheduled_date', date)
    .eq('is_deleted', false);
  if (jErr) throw new Error(`today jobs: ${jErr.message}`);
  const jobIds = (jobs ?? []).map((j) => j.id as string);
  if (!jobIds.length) return { reports: 0, photos: 0, notes: 0 };

  const { data: reports, error: rErr } = await sb
    .from('cadenza_service_reports')
    .select('id')
    .eq('company_id', C)
    .eq('is_deleted', false)
    .in('job_id', jobIds);
  if (rErr) throw new Error(`reports: ${rErr.message}`);
  const reportIds = (reports ?? []).map((r) => r.id as string);

  let photos = 0;
  if (reportIds.length) {
    const { data: photoRows, error: pErr } = await sb
      .from('cadenza_report_photos')
      .update({ is_deleted: true })
      .eq('company_id', C)
      .eq('is_deleted', false)
      .in('report_id', reportIds)
      .select('id');
    if (pErr) throw new Error(`soft-delete photos: ${pErr.message}`);
    photos = photoRows?.length ?? 0;
  }

  // cadenza_job_voice_notes has no is_deleted column (not a soft-delete table): remove today's rows
  // for this company's jobs only, so replays start clean.
  const { data: noteRows, error: nErr } = await sb
    .from('cadenza_job_voice_notes')
    .delete()
    .eq('company_id', C)
    .in('job_id', jobIds)
    .select('id');
  if (nErr) throw new Error(`delete voice notes: ${nErr.message}`);
  const notes = noteRows?.length ?? 0;

  let reportsN = 0;
  if (reportIds.length) {
    const { data: repRows, error: ruErr } = await sb
      .from('cadenza_service_reports')
      .update({ is_deleted: true })
      .eq('company_id', C)
      .eq('is_deleted', false)
      .in('id', reportIds)
      .select('id');
    if (ruErr) throw new Error(`soft-delete reports: ${ruErr.message}`);
    reportsN = repRows?.length ?? 0;
  }

  return { reports: reportsN, photos, notes };
}

async function seedToday(sb: SB, o: Opts): Promise<void> {
  assertCompanyGuard(SIM_COMPANY_ID);
  const C = SIM_COMPANY_ID;
  const date = todayInTz();
  console.log(`📅 --today ${date} (${TZ}) ${SIM_COMPANY_NAME}`);

  if (o.resetToday) {
    const cleared = await resetTodayArtifacts(sb, date);
    console.log(`  reset-today: soft-deleted reports=${cleared.reports} photos=${cleared.photos} voice_notes=${cleared.notes}`);
  }

  // Load routes for this company
  const { data: routes, error: rErr } = await sb
    .from('cadenza_routes')
    .select('id, name, technician_id')
    .eq('company_id', C)
    .eq('is_deleted', false)
    .eq('is_active', true);
  if (rErr) throw new Error(`routes: ${rErr.message}`);
  if (!routes?.length) throw new Error('No sim routes — run full seed first (without --today)');

  let created = 0;
  let reset = 0;

  for (const route of routes) {
    const { data: stops, error: sErr } = await sb
      .from('cadenza_route_stops')
      .select('id, property_id, stop_order')
      .eq('route_id', route.id)
      .eq('is_deleted', false)
      .order('stop_order');
    if (sErr) throw new Error(`stops: ${sErr.message}`);

    for (const stop of stops ?? []) {
      const { data: existing } = await sb
        .from('cadenza_service_jobs')
        .select('id, status, is_deleted')
        .eq('company_id', C)
        .eq('property_id', stop.property_id)
        .eq('scheduled_date', date)
        .eq('route_id', route.id);

      const active = existing?.find((j) => !j.is_deleted);
      const soft = existing?.find((j) => j.is_deleted);

      if (active) {
        await must(
          sb
            .from('cadenza_service_jobs')
            .update({
              status: 'pending',
              en_route_at: null,
              technician_id: route.technician_id,
              route_order: stop.stop_order,
              is_deleted: false,
            })
            .eq('id', active.id)
            .eq('company_id', C),
          'reset job pending',
        );
        reset++;
        continue;
      }

      if (soft) {
        await must(
          sb
            .from('cadenza_service_jobs')
            .update({
              status: 'pending',
              en_route_at: null,
              technician_id: route.technician_id,
              route_order: stop.stop_order,
              is_deleted: false,
            })
            .eq('id', soft.id)
            .eq('company_id', C),
          'revive job',
        );
        reset++;
        continue;
      }

      const { error } = await sb.from('cadenza_service_jobs').insert({
        company_id: C,
        property_id: stop.property_id,
        route_id: route.id,
        technician_id: route.technician_id,
        status: 'pending',
        en_route_at: null,
        job_source: 'route',
        scheduled_date: date,
        route_order: stop.stop_order,
        estimated_duration_min: 30,
        has_paid_extras: false,
        send_paid_extra_report: false,
        is_deleted: false,
      });
      if (error) throw new Error(`job insert: ${error.message}`);
      created++;
    }
  }

  console.log(`  jobs today: +${created} new, ${reset} reset to pending`);
  console.log('✅ --today done');
}

/** Completed jobs on the previous 14 weekdays (never today) so payroll / reports have data. Idempotent. */
async function seedHistory(sb: SB): Promise<void> {
  assertCompanyGuard(SIM_COMPANY_ID);
  const C = SIM_COMPANY_ID;
  const today = todayInTz();
  const { data: routes, error: rErr } = await sb
    .from('cadenza_routes')
    .select('id, technician_id')
    .eq('company_id', C)
    .eq('is_deleted', false)
    .eq('is_active', true);
  if (rErr) throw new Error(`routes: ${rErr.message}`);
  if (!routes?.length) throw new Error('No sim routes — run the full seed first');
  const dates: string[] = [];
  for (let back = 1; dates.length < 14; back++) {
    const d = new Date(`${today}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - back);
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) dates.push(d.toISOString().slice(0, 10));
  }
  let created = 0;
  let updated = 0;
  for (const route of routes) {
    const { data: stops } = await sb
      .from('cadenza_route_stops')
      .select('property_id, stop_order')
      .eq('route_id', route.id)
      .eq('is_deleted', false)
      .order('stop_order');
    for (const date of dates) {
      for (const stop of stops ?? []) {
        const { data: existing } = await sb
          .from('cadenza_service_jobs')
          .select('id')
          .eq('company_id', C)
          .eq('property_id', stop.property_id)
          .eq('scheduled_date', date)
          .eq('route_id', route.id)
          .limit(1);
        if (existing?.length) {
          await must(
            sb
              .from('cadenza_service_jobs')
              .update({ status: 'completed', is_deleted: false, technician_id: route.technician_id })
              .eq('id', existing[0].id)
              .eq('company_id', C),
            'history update',
          );
          updated++;
          continue;
        }
        const { error } = await sb.from('cadenza_service_jobs').insert({
          company_id: C,
          property_id: stop.property_id,
          route_id: route.id,
          technician_id: route.technician_id,
          status: 'completed',
          job_source: 'route',
          scheduled_date: date,
          route_order: stop.stop_order,
          estimated_duration_min: 30,
          has_paid_extras: false,
          send_paid_extra_report: false,
          is_deleted: false,
        });
        if (error) throw new Error(`history insert: ${error.message}`);
        created++;
      }
    }
  }
  console.log(`✅ --history: ${created} completed jobs created, ${updated} refreshed (${dates[dates.length - 1]} … ${dates[0]})`);
}

function dryRunPlan(o: Opts): void {
  const date = todayInTz();
  const mode = o.today ? (o.resetToday ? 'today+reset' : 'today') : 'full';
  console.log(
    JSON.stringify(
      {
        dryRun: true,
        mode,
        company_id: SIM_COMPANY_ID,
        company_name: SIM_COMPANY_NAME,
        timezone: TZ,
        date,
        users: 1 + TECHS.length,
        properties: CLIENTS.length,
        routes: TECHS.length,
        jobs_per_tech_today: 5,
        emails: [OWNER.email, ...TECHS.map((t) => t.email)],
        plan_id: PLAN_ID,
        provider_subscription_id: PROVIDER_SUB_ID,
        env_file: o.envFile,
        note: 'Emails use qa-sim-* (not qa-billing-*) so billing QA cleanup will not delete them.',
      },
      null,
      2,
    ),
  );
}

/**
 * --billing-free: cancel ONLY the seeded fake subscription (sub_qa_sim_pools) of the QA Sim owner so the
 * owner is back on Free and a real Stripe **test-mode** Checkout is allowed. Never touches real Stripe rows.
 * A later full seed re-adds the fake Standard row only if the owner has no active subscription.
 */
async function billingFree(sb: SB): Promise<void> {
  const { data: owner } = await sb
    .from('cadenza_profiles')
    .select('id')
    .eq('company_id', SIM_COMPANY_ID)
    .eq('full_name', OWNER.fullName)
    .maybeSingle();
  if (!owner) throw new Error('QA Sim owner not found — run the full seed first');
  const { data, error } = await sb
    .from('cadenza_billing_subscriptions')
    .update({ status: 'canceled' })
    .eq('user_id', (owner as { id: string }).id)
    .eq('provider_subscription_id', PROVIDER_SUB_ID)
    .in('status', ['active', 'trialing', 'past_due'])
    .select('id');
  if (error) throw new Error(`billing-free: ${error.message}`);
  console.log(`✅ --billing-free: canceled ${data?.length ?? 0} fake subscription row(s); owner is on Free`);
}

async function main(): Promise<void> {
  const o = parseArgs(process.argv.slice(2));

  if (o.dryRun) {
    dryRunPlan(o);
    return;
  }

  assertNotCi();

  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Missing SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and/or SUPABASE_SERVICE_ROLE_KEY');
  }
  process.env.SUPABASE_URL = url;

  const sb = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  if (o.billingFree) {
    await billingFree(sb);
    return;
  }

  if (o.history) {
    await seedHistory(sb);
    return;
  }

  if (o.today) {
    // Ensure tenant exists first if someone only ever ran --today on a fresh DB
    const { data: company } = await sb.from('cadenza_companies').select('id').eq('id', SIM_COMPANY_ID).maybeSingle();
    if (!company) {
      console.log('Company missing — running full seed first…');
      await seedFull(sb, o);
    }
    await seedToday(sb, o);
    return;
  }

  await seedFull(sb, o);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
