/**
 * @jest-environment jsdom
 */
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { SetupProgressCard } from '../SetupProgressCard';

jest.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
}));

jest.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const fetchMock = jest.fn();

beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});

describe('SetupProgressCard (KAN-281 AC-7)', () => {
  it('renders when showDashboardCard is true', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        progress: {
          company: false,
          technicians: false,
          customer: false,
          route: false,
          complete: false,
          completedCount: 0,
          showDashboardCard: true,
          firstIncomplete: 'company',
        },
      }),
    });

    render(<SetupProgressCard />);
    expect(await screen.findByTestId('setup-progress-card')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'setupCardCta' })).toHaveAttribute('href', '/wizard');
  });

  it('hides when grandfather / complete (showDashboardCard false)', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        progress: {
          company: true,
          technicians: true,
          customer: true,
          route: true,
          complete: true,
          completedCount: 4,
          showDashboardCard: false,
          firstIncomplete: null,
        },
      }),
    });

    const { container } = render(<SetupProgressCard />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(container.querySelector('[data-testid="setup-progress-card"]')).toBeNull();
  });
});
