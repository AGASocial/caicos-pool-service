/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';

jest.mock('@/lib/mcp/auth', () => ({
  verifyMcpAccessToken: jest.fn(async () => undefined),
}));

jest.mock('@/lib/mcp/tools/register', () => ({
  registerMcpV1Tools: jest.fn(),
}));

describe('POST /api/mcp unauthenticated challenge', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = {
      ...originalEnv,
      MCP_RESOURCE_URL: 'https://admin.cadenzaops.com/api/mcp',
    };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('returns 401 with resource_metadata at the origin well-known URL', async () => {
    const { POST } = await import('../route');
    const res = await POST(
      new NextRequest('https://admin.cadenzaops.com/api/mcp', { method: 'POST' }),
    );

    expect(res.status).toBe(401);
    const challenge = res.headers.get('www-authenticate') ?? '';
    expect(challenge).toContain(
      'resource_metadata="https://admin.cadenzaops.com/.well-known/oauth-protected-resource"',
    );
    expect(challenge).not.toContain('/api/mcp/.well-known/oauth-protected-resource');
  });
});
