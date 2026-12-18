/**
 * Thin client for Supabase Auth OAuth Server endpoints (GoTrue).
 * Portal keeps @supabase/supabase-js without auth.oauth helpers.
 */
import { getSupabaseUrl } from '@/lib/mcp/config';

export type OAuthAuthorizationDetails = {
  authorization_id?: string;
  redirect_url?: string;
  redirect_uri?: string | null;
  client?: {
    id?: string;
    name?: string | null;
    uri?: string | null;
    logo_uri?: string | null;
  } | null;
  scope?: string | null;
};

export type OAuthGrant = {
  client?: {
    id?: string;
    name?: string | null;
    uri?: string | null;
  } | null;
  client_id?: string;
  client_name?: string | null;
  scopes?: string[] | null;
  granted_at?: string | null;
  created_at?: string | null;
};

type ApiResult<T> = { data: T | null; error: { message: string } | null };

function anonKey(): string {
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!key) throw new Error('NEXT_PUBLIC_SUPABASE_ANON_KEY is not configured');
  return key;
}

async function oauthFetch(
  path: string,
  init: RequestInit & { accessToken: string },
): Promise<Response> {
  const { accessToken, ...rest } = init;
  return fetch(`${getSupabaseUrl()}/auth/v1${path}`, {
    ...rest,
    headers: {
      apikey: anonKey(),
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(rest.headers ?? {}),
    },
  });
}

async function readError(res: Response): Promise<string> {
  try {
    const json = (await res.json()) as { msg?: string; error_description?: string; message?: string };
    return json.msg || json.error_description || json.message || `HTTP ${res.status}`;
  } catch {
    return `HTTP ${res.status}`;
  }
}

export async function getAuthorizationDetails(
  accessToken: string,
  authorizationId: string,
): Promise<ApiResult<OAuthAuthorizationDetails>> {
  try {
    const res = await oauthFetch(
      `/oauth/authorizations/${encodeURIComponent(authorizationId)}`,
      { method: 'GET', accessToken },
    );
    if (!res.ok) return { data: null, error: { message: await readError(res) } };
    return { data: (await res.json()) as OAuthAuthorizationDetails, error: null };
  } catch (err) {
    return { data: null, error: { message: err instanceof Error ? err.message : 'request failed' } };
  }
}

export async function approveAuthorization(
  accessToken: string,
  authorizationId: string,
): Promise<ApiResult<{ redirect_url?: string }>> {
  try {
    const res = await oauthFetch(
      `/oauth/authorizations/${encodeURIComponent(authorizationId)}/consent`,
      {
        method: 'POST',
        accessToken,
        body: JSON.stringify({ action: 'approve' }),
      },
    );
    if (!res.ok) return { data: null, error: { message: await readError(res) } };
    return { data: (await res.json()) as { redirect_url?: string }, error: null };
  } catch (err) {
    return { data: null, error: { message: err instanceof Error ? err.message : 'request failed' } };
  }
}

export async function denyAuthorization(
  accessToken: string,
  authorizationId: string,
): Promise<ApiResult<{ redirect_url?: string }>> {
  try {
    const res = await oauthFetch(
      `/oauth/authorizations/${encodeURIComponent(authorizationId)}/consent`,
      {
        method: 'POST',
        accessToken,
        body: JSON.stringify({ action: 'deny' }),
      },
    );
    if (!res.ok) return { data: null, error: { message: await readError(res) } };
    return { data: (await res.json()) as { redirect_url?: string }, error: null };
  } catch (err) {
    return { data: null, error: { message: err instanceof Error ? err.message : 'request failed' } };
  }
}

export async function listGrants(accessToken: string): Promise<ApiResult<OAuthGrant[]>> {
  try {
    const res = await oauthFetch('/user/oauth/grants', { method: 'GET', accessToken });
    if (!res.ok) return { data: null, error: { message: await readError(res) } };
    const json = await res.json();
    const grants = Array.isArray(json) ? json : (json as { grants?: OAuthGrant[] }).grants;
    return { data: (grants as OAuthGrant[]) ?? [], error: null };
  } catch (err) {
    return { data: null, error: { message: err instanceof Error ? err.message : 'request failed' } };
  }
}

export async function revokeGrant(
  accessToken: string,
  clientId: string,
): Promise<ApiResult<null>> {
  try {
    const res = await oauthFetch(
      `/user/oauth/grants?client_id=${encodeURIComponent(clientId)}`,
      { method: 'DELETE', accessToken },
    );
    if (!res.ok && res.status !== 204) {
      return { data: null, error: { message: await readError(res) } };
    }
    return { data: null, error: null };
  } catch (err) {
    return { data: null, error: { message: err instanceof Error ? err.message : 'request failed' } };
  }
}
