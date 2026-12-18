import { containsSecretKey, stripSecrets } from '@/lib/mcp/sanitize';

describe('KAN-292 MCP sanitize', () => {
  it('strips gate_code from nested payloads', () => {
    const input = {
      customer: {
        id: 'p1',
        customer_name: 'Pool Co',
        gate_code: 'SECRET123',
        address: '1 Main',
      },
      nested: [{ gateCode: 'x', ok: true }],
    };
    const out = stripSecrets(input);
    expect(out.customer).toEqual({
      id: 'p1',
      customer_name: 'Pool Co',
      address: '1 Main',
    });
    expect(out.nested).toEqual([{ ok: true }]);
    expect(containsSecretKey(out)).toBe(false);
    expect(containsSecretKey(input)).toBe(true);
  });
});
