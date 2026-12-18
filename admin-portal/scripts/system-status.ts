/**
 * KAN-293 — activate/deactivate global system status banner (service role).
 *
 * Usage (local .env.local with SUPABASE_SERVICE_ROLE_KEY — never paste into chat):
 *   npx tsx scripts/system-status.ts activate --severity critical --en "..." --es "..."
 *   npx tsx scripts/system-status.ts activate --severity warning --en "..." --es "..." --link https://...
 *   npx tsx scripts/system-status.ts deactivate
 */

import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

dotenv.config({ path: '.env.local' });
dotenv.config({ path: '.env' });

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

type Severity = 'info' | 'warning' | 'critical';

function usage(exitCode = 1): never {
  console.error(`Usage:
  npx tsx scripts/system-status.ts activate --severity <info|warning|critical> --en "..." --es "..." [--link URL] [--ends-at ISO]
  npx tsx scripts/system-status.ts deactivate
`);
  process.exit(exitCode);
}

function parseArgs(argv: string[]) {
  const [command, ...rest] = argv;
  const flags: Record<string, string> = {};
  for (let i = 0; i < rest.length; i++) {
    const token = rest[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const value = rest[i + 1];
    if (!value || value.startsWith('--')) {
      console.error(`Missing value for --${key}`);
      usage();
    }
    flags[key] = value;
    i++;
  }
  return { command, flags };
}

async function main() {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
    console.error(
      'Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY (load from .env.local).',
    );
    process.exit(1);
  }

  const { command, flags } = parseArgs(process.argv.slice(2));
  if (command !== 'activate' && command !== 'deactivate') {
    usage();
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  if (command === 'deactivate') {
    const { data: active, error: selectError } = await supabase
      .from('cadenza_system_status')
      .select('id')
      .eq('active', true);

    if (selectError) {
      console.error('Failed to list active statuses:', selectError.message);
      process.exit(1);
    }

    if (!active?.length) {
      console.log('No active system status rows.');
      return;
    }

    const { error } = await supabase
      .from('cadenza_system_status')
      .update({ active: false, updated_at: new Date().toISOString() })
      .eq('active', true);

    if (error) {
      console.error('Failed to deactivate:', error.message);
      process.exit(1);
    }

    console.log(`Deactivated ${active.length} row(s).`);
    return;
  }

  const severity = flags.severity as Severity | undefined;
  const messageEn = flags.en?.trim();
  const messageEs = flags.es?.trim();
  if (!severity || !['info', 'warning', 'critical'].includes(severity)) {
    console.error('--severity must be info, warning, or critical');
    usage();
  }
  if (!messageEn || !messageEs) {
    console.error('--en and --es are required and must be non-empty');
    usage();
  }

  // Deactivate previous active rows first (singleton-style).
  const { error: deactivateError } = await supabase
    .from('cadenza_system_status')
    .update({ active: false, updated_at: new Date().toISOString() })
    .eq('active', true);

  if (deactivateError) {
    console.error('Failed to clear previous active rows:', deactivateError.message);
    process.exit(1);
  }

  const row = {
    active: true,
    severity,
    message_en: messageEn,
    message_es: messageEs,
    link_url: flags.link?.trim() || null,
    starts_at: new Date().toISOString(),
    ends_at: flags['ends-at']?.trim() || null,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from('cadenza_system_status')
    .insert(row)
    .select('id, severity, active')
    .single();

  if (error) {
    console.error('Failed to activate:', error.message);
    process.exit(1);
  }

  console.log('Activated system status:', data);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
