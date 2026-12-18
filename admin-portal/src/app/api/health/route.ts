/**
 * GET /api/health — public DB reachability probe for uptime monitors (KAN-293).
 * No auth; no secrets or tenant data in the body.
 */

import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const DB_TIMEOUT_MS = 2_000;

function releaseSha(): string | undefined {
  return (
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.GITHUB_SHA ||
    process.env.SENTRY_RELEASE ||
    undefined
  );
}

async function pingDatabase(): Promise<boolean> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return false;

  const client = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const probe = client.from('cadenza_billing_plans').select('id').limit(1);
  const timeout = new Promise<'timeout'>((resolve) => {
    setTimeout(() => resolve('timeout'), DB_TIMEOUT_MS);
  });

  const result = await Promise.race([probe, timeout]);
  if (result === 'timeout') return false;

  const { error } = result;
  // Table missing or RLS denial still proves DB is reachable
  if (error && /fetch failed|network|timeout|ECONNREFUSED/i.test(error.message)) {
    return false;
  }
  return true;
}

export async function GET() {
  const release = releaseSha();
  try {
    const dbUp = await pingDatabase();
    if (!dbUp) {
      return NextResponse.json(
        { ok: false, db: 'down', ...(release ? { release } : {}) },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { ok: true, db: 'up', ...(release ? { release } : {}) },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      },
    );
  } catch {
    return NextResponse.json(
      { ok: false, db: 'down', ...(release ? { release } : {}) },
      { status: 503 },
    );
  }
}
