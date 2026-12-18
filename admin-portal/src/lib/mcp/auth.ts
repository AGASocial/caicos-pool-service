/**
 * KAN-292: Validate OAuth access tokens for the MCP resource server (ADR-005).
 * Requires JWKS signature, iss, exp, aud=authenticated, and a client_id claim.
 */
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import type { AuthInfo } from '@modelcontextprotocol/server';
import {
  getAuthServerIssuer,
  getOAuthClientAllowlist,
  getSupabaseUrl,
} from '@/lib/mcp/config';
import { extractClientId } from '@/lib/mcp/claims';

export type McpAuthExtra = {
  userId: string;
  accessToken: string;
  clientId: string;
};

export { extractClientId };

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

function getJwks() {
  if (!jwks) {
    const url = new URL(`${getSupabaseUrl()}/auth/v1/.well-known/jwks.json`);
    jwks = createRemoteJWKSet(url);
  }
  return jwks;
}

function audienceIncludesAuthenticated(aud: string | string[] | undefined): boolean {
  if (aud == null) return false;
  if (typeof aud === 'string') return aud === 'authenticated';
  return aud.includes('authenticated');
}

/**
 * Verify a Bearer token for MCP. Returns undefined when the token must be rejected.
 */
export async function verifyMcpAccessToken(
  bearerToken?: string,
): Promise<AuthInfo | undefined> {
  if (!bearerToken?.trim()) return undefined;

  let payload: JWTPayload;
  try {
    const verified = await jwtVerify(bearerToken, getJwks(), {
      issuer: getAuthServerIssuer(),
    });
    payload = verified.payload;
  } catch {
    return undefined;
  }

  if (!audienceIncludesAuthenticated(payload.aud)) return undefined;

  const clientId = extractClientId(payload as { client_id?: unknown });
  if (!clientId) return undefined;

  const allowlist = getOAuthClientAllowlist();
  if (allowlist.length > 0 && !allowlist.includes(clientId)) return undefined;

  const userId = typeof payload.sub === 'string' ? payload.sub : null;
  if (!userId) return undefined;

  const extra: McpAuthExtra = {
    userId,
    accessToken: bearerToken,
    clientId,
  };

  return {
    token: bearerToken,
    clientId,
    scopes: ['openid', 'email', 'profile'],
    extra,
  };
}
