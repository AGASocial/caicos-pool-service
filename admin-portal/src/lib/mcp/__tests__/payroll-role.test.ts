/**
 * Role matrix for get_payroll_summary (ADR-004): owner/admin only.
 */
import { loadPayrollSummary } from '@/lib/mcp/tools/handlers';
import type { McpToolContext } from '@/lib/mcp/context';

function mockCtx(role: McpToolContext['role']): McpToolContext {
  return {
    client: {} as McpToolContext['client'],
    cadenza: {
      from: () => {
        throw new Error('should not query when denied');
      },
    } as unknown as McpToolContext['cadenza'],
    userId: 'user-1',
    companyId: 'company-1',
    role,
    oauthClientId: 'client-1',
    accessToken: 'token',
    today: '2026-04-02',
  };
}

describe('KAN-292 get_payroll_summary role gate', () => {
  it('denies operations and technician', async () => {
    for (const role of ['operations', 'technician'] as const) {
      const result = await loadPayrollSummary(mockCtx(role), {
        date_from: '2026-04-01',
        date_to: '2026-04-02',
      });
      expect(result.result.error).toBe('denied');
      expect(result.summary.denied).toBe(true);
    }
  });
});
