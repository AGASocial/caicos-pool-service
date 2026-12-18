import { NextRequest, NextResponse } from 'next/server';
import { resolveOpsAgentAccess } from '@/lib/ops-agent/access';
import { MENTION_QUERY_MAX_CHARS, MENTION_SEARCH_LIMIT, toIlikePattern } from '@/lib/ops-agent/mentions';
import { logError } from '@/lib/observability/log-error';

export const dynamic = 'force-dynamic';

type ProfileRow = {
  id: string;
  full_name: string | null;
  role: string | null;
  is_active: boolean | null;
  avatar_url: string | null;
  scheduled_deactivation_at: string | null;
};

/**
 * GET /api/ops-agent/mentions?q= — teammates the caller can @mention in the assistant (KAN-217).
 *
 * Same gate as chat/status (401, 403 OPS_AGENT_DISABLED, 403 FORBIDDEN). Cap-reached does not
 * block it: it never calls the model. Queries `cadenza_profiles` with the caller's user-scoped
 * client only (RLS) plus an explicit `company_id` filter. Returns no email or phone. Inactive
 * profiles sort last; a future `scheduled_deactivation_at` still counts as active.
 */
export async function GET(request: NextRequest) {
  const access = await resolveOpsAgentAccess();
  if (!access.ok) {
    const { status, code, error } = access.denial;
    return NextResponse.json({ error, code }, { status });
  }
  const { client, companyId } = access;

  const q = (request.nextUrl.searchParams.get('q') ?? '').trim().slice(0, MENTION_QUERY_MAX_CHARS).trim();

  let query = client
    .from('cadenza_profiles')
    .select('id, full_name, role, is_active, avatar_url, scheduled_deactivation_at')
    .eq('company_id', companyId);
  if (q) query = query.ilike('full_name', toIlikePattern(q));

  const { data, error } = await query
    .order('is_active', { ascending: false, nullsFirst: false })
    .order('full_name', { ascending: true })
    .limit(MENTION_SEARCH_LIMIT);

  if (error) {
    logError('GET /api/ops-agent/mentions failed:', error.message ?? 'query failed');
    return NextResponse.json({ error: 'Could not load teammates.' }, { status: 500 });
  }

  const rows = ((data ?? []) as ProfileRow[]).filter((row) => row.full_name?.trim());
  return NextResponse.json(
    {
      data: rows.map((row) => ({
        userId: row.id,
        displayName: String(row.full_name).trim(),
        role: row.role ?? '',
        isActive: row.is_active !== false,
        avatarUrl: row.avatar_url ?? null,
        scheduledDeactivationAt: row.scheduled_deactivation_at ?? null,
      })),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
