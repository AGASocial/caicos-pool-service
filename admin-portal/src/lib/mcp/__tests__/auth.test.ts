import { extractClientId } from '@/lib/mcp/claims';

describe('KAN-292 MCP auth claims', () => {
  it('requires client_id for OAuth tokens', () => {
    expect(extractClientId({ sub: 'u1' } as { client_id?: unknown })).toBeNull();
    expect(extractClientId({ client_id: '  ' })).toBeNull();
    expect(extractClientId({ client_id: 'claude-client' })).toBe('claude-client');
  });
});
