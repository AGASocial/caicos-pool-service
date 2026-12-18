/**
 * @jest-environment node
 */
describe('RFC 9728 oauth-protected-resource routes', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = {
      ...originalEnv,
      MCP_RESOURCE_URL: 'https://admin.cadenzaops.com/api/mcp',
      NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
    };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('serves the same PRM JSON at the origin and path-inserted URLs', async () => {
    const root = await import('../route');
    const nested = await import('../api/mcp/route');

    const rootRes = await root.GET();
    const nestedRes = await nested.GET();

    expect(rootRes.status).toBe(200);
    expect(nestedRes.status).toBe(200);

    const rootBody = await rootRes.json();
    const nestedBody = await nestedRes.json();
    expect(nestedBody).toEqual(rootBody);
    expect(rootBody).toEqual({
      resource: 'https://admin.cadenzaops.com/api/mcp',
      authorization_servers: ['https://example.supabase.co/auth/v1'],
    });
  });
});
