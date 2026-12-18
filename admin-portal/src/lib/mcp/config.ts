/**
 * KAN-292: MCP connector configuration (env names only; no secrets in code).
 */

export const MCP_RESOURCE_PATH = '/api/mcp';
export const MCP_MAX_SAMPLE_ROWS = 25;
export const MCP_RATE_LIMIT_PER_MINUTE = Number(
  process.env.MCP_RATE_LIMIT_PER_MINUTE ?? '60',
);
export const MCP_RATE_WINDOW_MS = 60_000;

export function getSupabaseUrl(): string {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '');
  if (!url) throw new Error('NEXT_PUBLIC_SUPABASE_URL is not configured');
  return url;
}

/** Authorization server issuer (Supabase Auth). */
export function getAuthServerIssuer(): string {
  return `${getSupabaseUrl()}/auth/v1`;
}

/**
 * Public MCP resource URL. Prefer explicit env on Vercel; fall back to production host.
 */
export function getMcpResourceUrl(): string {
  const fromEnv = process.env.MCP_RESOURCE_URL?.replace(/\/$/, '');
  if (fromEnv) return fromEnv;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '');
  if (appUrl) return `${appUrl}${MCP_RESOURCE_PATH}`;
  return `https://admin.cadenzaops.com${MCP_RESOURCE_PATH}`;
}

/**
 * Optional allowlist of OAuth client_ids (comma-separated).
 * Empty = accept any token that carries a client_id (manual + DCR clients).
 */
export function getOAuthClientAllowlist(): string[] {
  return (process.env.MCP_OAUTH_CLIENT_ALLOWLIST ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/** OpenAI domain verification token (set when publishing; empty until then). */
export function getOpenAiAppsChallenge(): string {
  return process.env.OPENAI_APPS_CHALLENGE ?? '';
}
