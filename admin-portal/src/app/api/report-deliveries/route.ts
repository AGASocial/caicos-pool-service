import { NextRequest, NextResponse } from 'next/server';
import { withApiTiming } from '@/lib/api-timing';
import { createAuthenticatedRouteClient } from '@/lib/supabase-server';
import type { CadenzaSupabaseClient } from '@/lib/supabase-cadenza';
import { entitlementError, hasEntitlement } from '@/lib/entitlements';
import { parseDeliveryLogQuery } from '@/lib/customer-reports/delivery-log-query';
import { fetchDeliveryLogPage } from '@/lib/customer-reports/delivery-log-fetch';

/**
 * GET /api/report-deliveries
 * Company-scoped customer report delivery log (KAN-152).
 * Query: status (all|unsent|sent|failed|pending|skipped), q, property_id, job_id,
 *        date_from, date_to (YYYY-MM-DD), page, limit.
 */
export async function GET(request: NextRequest) {
  return withApiTiming('GET /api/report-deliveries', async () => {
    const { supabase, user } = await createAuthenticatedRouteClient();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const client = supabase as unknown as CadenzaSupabaseClient;
    const { data: profile, error: profileError } = await client
      .from('cadenza_profiles')
      .select('company_id, role')
      .eq('id', user.id)
      .single();

    if (profileError || !profile?.company_id) {
      return NextResponse.json({ error: 'Company not found' }, { status: 403 });
    }
    if (!hasEntitlement(profile.role as string, 'report', 'view')) {
      return NextResponse.json(entitlementError('report', 'view'), { status: 403 });
    }
    const companyId = profile.company_id as string;

    const parsed = parseDeliveryLogQuery(new URL(request.url).searchParams);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    const query = parsed.query;

    const result = await fetchDeliveryLogPage(client, companyId, query);
    if (!result.ok) {
      if (result.schemaPending) {
        return NextResponse.json({ error: result.error, code: 'SCHEMA_PENDING' }, { status: 503 });
      }
      return NextResponse.json({ error: result.error }, { status: 500 });
    }

    return NextResponse.json({
      data: result.data,
      pagination: result.pagination,
      unsent_count: result.unsentCount,
    });
  });
}
