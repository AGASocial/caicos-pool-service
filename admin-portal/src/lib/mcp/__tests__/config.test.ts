import {
  getMcpPublicOrigin,
  getMcpResourceMetadataUrl,
  getMcpResourceUrl,
} from '../config';

describe('KAN-292 MCP public URLs', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.MCP_RESOURCE_URL;
    delete process.env.NEXT_PUBLIC_APP_URL;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('keeps the MCP resource identifier on /api/mcp', () => {
    expect(getMcpResourceUrl()).toBe('https://admin.cadenzaops.com/api/mcp');
  });

  it('builds resource_metadata from the origin, not the MCP path', () => {
    expect(getMcpPublicOrigin()).toBe('https://admin.cadenzaops.com');
    expect(getMcpResourceMetadataUrl()).toBe(
      'https://admin.cadenzaops.com/.well-known/oauth-protected-resource',
    );
  });

  it('strips /api/mcp when MCP_RESOURCE_URL is the full resource URL', () => {
    process.env.MCP_RESOURCE_URL = 'https://admin.cadenzaops.com/api/mcp';
    expect(getMcpResourceMetadataUrl()).toBe(
      'https://admin.cadenzaops.com/.well-known/oauth-protected-resource',
    );
  });
});
