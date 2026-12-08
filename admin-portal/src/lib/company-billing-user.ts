/**
 * Resolve the company owner used as the billing identity (no Next.js imports).
 */

import type { SupabaseClient } from '@supabase/supabase-js';

export async function resolveCompanyBillingUserId(
  supabase: SupabaseClient,
  userId: string,
): Promise<string> {
  const { data: profile } = await supabase
    .from('cadenza_profiles')
    .select('company_id')
    .eq('id', userId)
    .maybeSingle();

  const companyId = profile?.company_id as string | undefined;
  if (!companyId) return userId;

  const { data: owner } = await supabase
    .from('cadenza_profiles')
    .select('id')
    .eq('company_id', companyId)
    .eq('role', 'owner')
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  return (owner?.id as string | undefined) ?? userId;
}
