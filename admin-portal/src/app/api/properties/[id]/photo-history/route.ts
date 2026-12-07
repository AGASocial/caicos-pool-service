/**
 * GET /api/properties/[id]/photo-history?page=1&page_size=10
 * Visits (newest first) with their report photos. Hot photos are signed against report-photos and
 * archived photos against R2 (KAN-32); a photo that cannot be signed comes back with url=null.
 * RLS-scoped route client + explicit company_id filter.
 */
import { NextRequest, NextResponse } from 'next/server';
import { withApiTiming } from '@/lib/api-timing';
import { createAuthenticatedRouteClient } from '@/lib/supabase-server';
import type { CadenzaSupabaseClient } from '@/lib/supabase-cadenza';
import { mapHistory, parsePaging, type RawHistoryJob } from '@/lib/photo-history';
import { signReportPhotoUrls } from '@/lib/photo-urls';

const HISTORY_SELECT = `
  id, scheduled_date, status,
  technician:cadenza_profiles!technician_id ( full_name ),
  reports:cadenza_service_reports!job_id (
    id, departure_time, notes, is_deleted,
    photos:cadenza_report_photos ( id, company_id, storage_path, caption, photo_type, created_at, is_deleted, storage_tier, archive_key, archived_at )
  )
`;

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withApiTiming('GET /api/properties/[id]/photo-history', async () => {
    const { id } = await params;
    const { supabase, user } = await createAuthenticatedRouteClient();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const client = supabase as unknown as CadenzaSupabaseClient;

    const { data: profile } = await client
      .from('cadenza_profiles')
      .select('company_id')
      .eq('id', user.id)
      .single();
    if (!profile?.company_id) return NextResponse.json({ error: 'Company not found' }, { status: 404 });
    const companyId = profile.company_id as string;

    const { data: prop } = await client
      .from('cadenza_properties')
      .select('id')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle();
    if (!prop) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const { page, pageSize } = parsePaging(new URL(request.url).searchParams);
    const from = (page - 1) * pageSize;
    const { data, error, count } = await client
      .from('cadenza_service_jobs')
      .select(HISTORY_SELECT, { count: 'exact' })
      .eq('company_id', companyId)
      .eq('property_id', id)
      .eq('is_deleted', false)
      .in('status', ['completed', 'skipped'])
      .order('scheduled_date', { ascending: false })
      .order('id', { ascending: false })
      .range(from, from + pageSize - 1);
    if (error) {
      console.error('photo-history error', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const { visits, toSign, photoRefs } = mapHistory((data ?? []) as unknown as RawHistoryJob[]);
    const urls = await signReportPhotoUrls(supabase, toSign, { companyId });
    photoRefs.forEach((p, i) => {
      p.url = urls[i] ?? null;
    });
    const total = count ?? visits.length;
    return NextResponse.json(
      { visits, page, pageSize, total, hasMore: from + visits.length < total },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  });
}
