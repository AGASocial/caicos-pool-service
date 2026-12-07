import { NextRequest, NextResponse } from 'next/server';
import { runPhotoArchive } from '@/lib/photo-archive';
import { createR2Client, getR2Config } from '@/lib/r2';
import { supabaseAdmin } from '@/lib/supabase-admin';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

/**
 * GET|POST /api/cron/archive-photos[?dry_run=1]
 * Secured with Authorization: Bearer <CRON_SECRET>. Scheduled in vercel.json (daily 08:00 UTC).
 *
 * KAN-32: moves visit photos past the plan's hot window to R2. A no-op unless
 * PHOTO_ARCHIVE_ENABLED is 1 / true / yes, the R2 variables are set, and a company allowlist
 * (or PHOTO_ARCHIVE_ALL_COMPANIES) is configured. The response holds ids and counts only.
 */
async function handle(request: NextRequest) {
  const authHeader = request.headers.get('authorization');
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE });
  }

  const dryRunParam = (request.nextUrl.searchParams.get('dry_run') ?? '').toLowerCase();
  const dryRun = ['1', 'true', 'yes'].includes(dryRunParam);

  try {
    const config = getR2Config();
    const result = await runPhotoArchive({
      admin: supabaseAdmin,
      r2: config ? createR2Client(config) : null,
      bucket: config?.bucket ?? null,
      dryRun,
    });
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (error) {
    console.error('archive-photos failed:', error instanceof Error ? error.name : 'unknown');
    return NextResponse.json({ error: 'Photo archive failed' }, { status: 500, headers: NO_STORE });
  }
}

export const GET = handle;
export const POST = handle;
