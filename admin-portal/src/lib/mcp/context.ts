/**
 * Resolve MCP caller context from AuthInfo (tenant + role from JWT profile, never model args).
 */
import type { AuthInfo } from '@modelcontextprotocol/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createMcpUserClient } from '@/lib/mcp/client';
import type { McpAuthExtra } from '@/lib/mcp/auth';
import type { CadenzaSupabaseClient } from '@/lib/supabase-cadenza';
import { normalizeRole, type Role } from '@/lib/entitlements';

export type McpToolContext = {
  client: SupabaseClient;
  cadenza: CadenzaSupabaseClient;
  userId: string;
  companyId: string;
  role: Role;
  oauthClientId: string;
  accessToken: string;
  /** Local calendar date YYYY-MM-DD for "today" defaults. */
  today: string;
};

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getMcpAuthExtra(authInfo: AuthInfo | undefined): McpAuthExtra | null {
  const extra = authInfo?.extra as McpAuthExtra | undefined;
  if (!extra?.userId || !extra.accessToken || !extra.clientId) return null;
  return extra;
}

export async function resolveMcpToolContext(
  authInfo: AuthInfo | undefined,
): Promise<McpToolContext | { error: string; code: 'unauthorized' | 'forbidden' }> {
  const extra = getMcpAuthExtra(authInfo);
  if (!extra) return { error: 'Missing OAuth credentials', code: 'unauthorized' };

  const { supabase, user, cadenza } = await createMcpUserClient(extra.accessToken);
  if (!user || user.id !== extra.userId) {
    return { error: 'Invalid user token', code: 'unauthorized' };
  }

  const { data: profileRaw, error } = await cadenza
    .from('cadenza_profiles')
    .select('company_id, role, is_active')
    .eq('id', user.id)
    .single();

  const profile = profileRaw as {
    company_id?: string;
    role?: string;
    is_active?: boolean;
  } | null;

  if (error || !profile?.company_id) {
    return { error: 'Company not found', code: 'forbidden' };
  }

  const role = normalizeRole(profile.role);
  if (!role) return { error: 'Unknown role', code: 'forbidden' };
  if (profile.is_active === false) return { error: 'User inactive', code: 'forbidden' };

  return {
    client: supabase,
    cadenza,
    userId: user.id,
    companyId: profile.company_id,
    role,
    oauthClientId: extra.clientId,
    accessToken: extra.accessToken,
    today: todayIsoDate(),
  };
}
