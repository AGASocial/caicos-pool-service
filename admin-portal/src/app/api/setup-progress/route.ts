/**
 * GET /api/setup-progress — derived onboarding wizard progress (KAN-281)
 */

import { NextResponse } from 'next/server';
import { createAuthenticatedRouteClient } from '@/lib/supabase-server';
import type { CadenzaSupabaseClient } from '@/lib/supabase-cadenza';
import { fetchSetupProgress } from '@/lib/setup-progress';

const OFFICE_ROLES = new Set(['owner', 'admin', 'operations']);

export async function GET() {
  const { supabase, user } = await createAuthenticatedRouteClient();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const client = supabase as unknown as CadenzaSupabaseClient;
  const { data: profile } = await client
    .from('cadenza_profiles')
    .select('company_id, role')
    .eq('id', user.id)
    .single();

  if (!profile?.company_id) {
    return NextResponse.json({ error: 'Profile not found' }, { status: 404 });
  }

  if (!OFFICE_ROLES.has(String(profile.role))) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    const progress = await fetchSetupProgress(client, profile.company_id);
    return NextResponse.json({ progress });
  } catch (e) {
    console.error('GET /api/setup-progress', e);
    return NextResponse.json({ error: 'Failed to load setup progress' }, { status: 500 });
  }
}
