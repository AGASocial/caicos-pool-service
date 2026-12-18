/**
 * KAN-292: Remote MCP endpoint (Streamable HTTP) for ChatGPT / Claude.
 * Auth: OAuth 2.1 Bearer JWT with client_id (Supabase OAuth Server).
 */
import { createMcpHandler, withMcpAuth } from 'mcp-handler';
import { verifyMcpAccessToken } from '@/lib/mcp/auth';
import { getMcpResourceUrl } from '@/lib/mcp/config';
import { registerMcpV1Tools } from '@/lib/mcp/tools/register';

export const runtime = 'nodejs';
export const maxDuration = 60;

const handler = createMcpHandler(
  (server) => {
    registerMcpV1Tools(server);
  },
  {
    serverInfo: {
      name: 'cadenza-mcp',
      version: '1.0.0',
    },
  },
);

function buildAuthHandler() {
  let resourceUrl: string | undefined;
  try {
    resourceUrl = getMcpResourceUrl();
  } catch {
    resourceUrl = undefined;
  }

  return withMcpAuth(handler, async (_req, bearerToken) => verifyMcpAccessToken(bearerToken), {
    required: true,
    requiredScopes: ['openid'],
    resourceMetadataPath: '/.well-known/oauth-protected-resource',
    ...(resourceUrl ? { resourceUrl } : {}),
  });
}

const authHandler = buildAuthHandler();

export { authHandler as GET, authHandler as POST };
