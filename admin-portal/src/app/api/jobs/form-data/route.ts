import { NextResponse } from 'next/server';
import { createAuthenticatedRouteClient } from '@/lib/supabase-server';
import type { CadenzaSupabaseClient } from '@/lib/supabase-cadenza';
import { ensureDefaultVisitReasons } from '@/lib/default-visit-reasons';

/** Composite endpoint for new job form (US-B-014). */
export async function GET() {
  const { supabase, user } = await createAuthenticatedRouteClient();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const client = supabase as unknown as CadenzaSupabaseClient;

  const { data: profile } = await client
    .from('cadenza_profiles')
    .select('company_id')
    .eq('id', user.id)
    .maybeSingle();

  const companyId = (profile?.company_id as string | undefined) ?? null;

  const [propertiesRes, routesRes, teamRes, reasonsResult] = await Promise.all([
    client
      .from('cadenza_properties')
      .select('id, customer_name, address, cadenza_route_stops(route_id, cadenza_routes(id, name))')
      .eq('is_active', true)
      .order('customer_name', { ascending: true })
      .limit(51),
    client.from('cadenza_routes').select('id, name').order('name', { ascending: true }).limit(51),
    client.from('cadenza_profiles').select('id, full_name, role, is_active').order('full_name', { ascending: true }),
    companyId
      ? ensureDefaultVisitReasons(
          client as unknown as Parameters<typeof ensureDefaultVisitReasons>[0],
          companyId,
        )
      : Promise.resolve({ reasons: [] as { id: string; slug: string; label: string; sort_order: number }[], seeded: false }),
  ]);

  if (propertiesRes.error) {
    return NextResponse.json({ error: propertiesRes.error.message }, { status: 500 });
  }

  return NextResponse.json({
    properties: propertiesRes.data ?? [],
    routes: routesRes.data ?? [],
    visitReasons: reasonsResult.reasons,
    team: teamRes.data ?? [],
  });
}
