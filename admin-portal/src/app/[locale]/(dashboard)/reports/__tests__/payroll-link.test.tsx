import React from 'react';
import { render, screen } from '@testing-library/react';
import ReportsPage from '../page';

jest.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: { id: 'u1', profile: { role: 'admin', company_id: 'c1' } }, loading: false }),
}));

jest.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
}));

jest.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useRouter: () => ({ replace: jest.fn(), push: jest.fn() }),
}));

describe('reports page payroll link (KAN-158)', () => {
  beforeEach(() => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        total: 0,
        byStatus: { pending: 0, in_progress: 0, completed: 0, skipped: 0, cancelled: 0 },
        completionRate: 0,
        byTechnician: [],
      }),
    }) as unknown as typeof fetch;
  });

  it('links to /payroll with the Reports date range and does not download directly', async () => {
    render(<ReportsPage />);
    const link = await screen.findByTestId('reports-payroll-link');
    const href = link.getAttribute('href') || '';
    expect(href.startsWith('/payroll?')).toBe(true);
    expect(href).toContain('date_from=');
    expect(href).toContain('date_to=');
    expect(href).not.toContain('/api/reports/jobs/payroll');
    expect(screen.queryByTestId('payroll-export-csv')).not.toBeInTheDocument();
  });
});
