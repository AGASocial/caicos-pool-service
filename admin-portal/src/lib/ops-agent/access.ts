/**
 * Request gate shared by `POST /api/ops-agent/chat` and `GET /api/ops-agent/status` (KAN-202).
 *
 * Order matters: authentication, then the kill switch, then the role. Nothing here calls the
 * model or any tool, and everything uses the caller's user-scoped client.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAuthenticatedRouteClient } from '@/lib/supabase-server';
import { canUseOpsAgent, isOpsAgentEnabled } from '@/lib/ops-agent/config';

export type OpsAgentDenial =
  | { status: 401; code: 'UNAUTHORIZED'; error: string }
  | { status: 403; code: 'OPS_AGENT_DISABLED'; error: string }
  | { status: 403; code: 'FORBIDDEN'; error: string };

export type OpsAgentAccess =
  | {
      ok: true;
      client: SupabaseClient;
      userId: string;
      companyId: string;
      role: string;
    }
  | { ok: false; denial: OpsAgentDenial };

export async function resolveOpsAgentAccess(): Promise<OpsAgentAccess> {
  const { supabase, user } = await createAuthenticatedRouteClient();
  if (!user) {
    return { ok: false, denial: { status: 401, code: 'UNAUTHORIZED', error: 'Unauthorized' } };
  }

  if (!isOpsAgentEnabled()) {
    return {
      ok: false,
      denial: { status: 403, code: 'OPS_AGENT_DISABLED', error: 'The operations assistant is turned off.' },
    };
  }

  const client = supabase as unknown as SupabaseClient;
  const { data: profile } = await client
    .from('cadenza_profiles')
    .select('company_id, role')
    .eq('id', user.id)
    .maybeSingle();

  const row = profile as { company_id?: string | null; role?: string | null } | null;
  if (!row?.company_id || !canUseOpsAgent(row.role)) {
    return {
      ok: false,
      denial: { status: 403, code: 'FORBIDDEN', error: 'You do not have access to the operations assistant.' },
    };
  }

  return { ok: true, client, userId: user.id, companyId: String(row.company_id), role: String(row.role) };
}
