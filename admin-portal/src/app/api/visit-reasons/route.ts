import { NextResponse } from 'next/server';
import { createAuthenticatedRouteClient } from '@/lib/supabase-server';
import type { CadenzaSupabaseClient } from '@/lib/supabase-cadenza';
import { jsonWithCache } from '@/lib/api-timing';
import { ensureDefaultVisitReasons } from '@/lib/default-visit-reasons';

/** List active visit reasons — ensure defaults when empty (KAN-289, code-only). */
export async function GET() {
  const { supabase, user } = await createAuthenticatedRouteClient();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const client = supabase as unknown as CadenzaSupabaseClient;

  const { data: profile, error: profileError } = await client
    .from('cadenza_profiles')
    .select('company_id')
    .eq('id', user.id)
    .maybeSingle();

  if (profileError || !profile?.company_id) {
    return NextResponse.json({ error: 'User profile or company not found.' }, { status: 403 });
  }

  const { reasons, seeded, error } = await ensureDefaultVisitReasons(
    client as unknown as Parameters<typeof ensureDefaultVisitReasons>[0],
    profile.company_id as string,
  );

  if (error && reasons.length === 0) {
    console.error('visit-reasons ensure error:', error);
    return NextResponse.json({ error }, { status: 500 });
  }

  // Fresh after seed: avoid caching empty lists for an hour
  const cacheControl = seeded
    ? 'private, no-store'
    : 'private, s-maxage=60, stale-while-revalidate=300';

  return jsonWithCache(reasons, { cacheControl });
}
