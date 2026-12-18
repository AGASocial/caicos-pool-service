/**
 * Create a user-scoped Supabase client from an OAuth access token (never service role).
 */
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase';
import type { CadenzaSupabaseClient } from '@/lib/supabase-cadenza';
import { getSupabaseUrl } from '@/lib/mcp/config';

const SUPABASE_FETCH_TIMEOUT_MS = 15_000;

function fetchWithTimeout(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), SUPABASE_FETCH_TIMEOUT_MS);
  const signal = init?.signal
    ? AbortSignal.any([init.signal, controller.signal])
    : controller.signal;
  return fetch(input, { ...init, signal }).finally(() => clearTimeout(timeoutId));
}

export async function createMcpUserClient(
  accessToken: string,
): Promise<{ supabase: SupabaseClient<Database>; user: User | null; cadenza: CadenzaSupabaseClient }> {
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!anonKey) throw new Error('NEXT_PUBLIC_SUPABASE_ANON_KEY is not configured');

  const supabase = createClient<Database>(getSupabaseUrl(), anonKey, {
    global: {
      fetch: fetchWithTimeout,
      headers: { Authorization: `Bearer ${accessToken}` },
    },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser(accessToken);

  return {
    supabase,
    user,
    cadenza: supabase as unknown as CadenzaSupabaseClient,
  };
}
