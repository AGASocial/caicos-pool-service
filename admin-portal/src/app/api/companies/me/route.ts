/**
 * GET/PATCH /api/companies/me — thin company profile for setup wizard (KAN-281)
 * Updates name / phone / address only. No city/timezone columns (no migration).
 */

import { NextRequest, NextResponse } from 'next/server';
import { createAuthenticatedRouteClient } from '@/lib/supabase-server';
import type { CadenzaSupabaseClient } from '@/lib/supabase-cadenza';

const OFFICE_ROLES = new Set(['owner', 'admin', 'operations']);

async function requireOfficeCompany(supabase: CadenzaSupabaseClient, userId: string) {
  const { data: profile } = await supabase
    .from('cadenza_profiles')
    .select('company_id, role')
    .eq('id', userId)
    .single();

  if (!profile?.company_id) {
    return { error: NextResponse.json({ error: 'Profile not found' }, { status: 404 }) };
  }
  if (!OFFICE_ROLES.has(String(profile.role))) {
    return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  }
  return { companyId: profile.company_id as string };
}

export async function GET() {
  const { supabase, user } = await createAuthenticatedRouteClient();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const client = supabase as unknown as CadenzaSupabaseClient;
  const gate = await requireOfficeCompany(client, user.id);
  if ('error' in gate && gate.error) return gate.error;

  const { data, error } = await client
    .from('cadenza_companies')
    .select('id, name, phone, email, address')
    .eq('id', gate.companyId!)
    .single();

  if (error || !data) {
    return NextResponse.json({ error: 'Company not found' }, { status: 404 });
  }

  return NextResponse.json({ company: data });
}

export async function PATCH(request: NextRequest) {
  const { supabase, user } = await createAuthenticatedRouteClient();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const client = supabase as unknown as CadenzaSupabaseClient;
  const gate = await requireOfficeCompany(client, user.id);
  if ('error' in gate && gate.error) return gate.error;

  let body: { name?: string; phone?: string; address?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const patch: Record<string, string> = {};
  if (typeof body.name === 'string') patch.name = body.name.trim();
  if (typeof body.phone === 'string') patch.phone = body.phone.trim();
  if (typeof body.address === 'string') patch.address = body.address.trim();

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: 'No fields to update' }, { status: 400 });
  }

  const { data, error } = await client
    .from('cadenza_companies')
    .update(patch)
    .eq('id', gate.companyId!)
    .select('id, name, phone, email, address')
    .single();

  if (error || !data) {
    console.error('PATCH /api/companies/me', error);
    return NextResponse.json({ error: error?.message || 'Update failed' }, { status: 500 });
  }

  return NextResponse.json({ company: data });
}
