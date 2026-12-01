import React from 'react';
import { render, screen } from '@testing-library/react';
import TeamPage from '../page';

jest.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: { id: 'u1', profile: { role: 'admin', company_id: 'c1' } }, loading: false }),
}));

jest.mock('@/lib/company-access-queries', () => ({
  useIsReadOnly: () => false,
}));

jest.mock('@/lib/team', () => ({
  useTeam: () => ({ data: [], isLoading: false, error: null }),
  useSeats: () => ({ data: null }),
  useSetTeamMemberActive: () => ({ mutate: jest.fn() }),
}));

jest.mock('@/lib/invite-codes', () => ({
  usePendingInvites: () => ({ data: [] }),
  buildInviteRegisterUrl: (c: string) => c,
}));

jest.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
  useLocale: () => 'en',
}));

jest.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useRouter: () => ({ replace: jest.fn(), push: jest.fn() }),
}));

jest.mock('sonner', () => ({ toast: { success: jest.fn(), info: jest.fn(), error: jest.fn() } }));

describe('team page payroll entry (KAN-158)', () => {
  it('shows a Payroll action linking to /payroll', () => {
    render(<TeamPage />);
    const link = screen.getByTestId('team-payroll-link');
    expect(link).toHaveAttribute('href', '/payroll');
    expect(link).toHaveTextContent('payroll_openPayroll');
  });
});
