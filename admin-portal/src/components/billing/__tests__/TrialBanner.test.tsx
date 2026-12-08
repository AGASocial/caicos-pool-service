import React from 'react';
import { render, screen } from '@testing-library/react';
import { TrialBanner } from '../TrialBanner';
import { useTrialStatus } from '@/lib/company-access-queries';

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
}));

jest.mock('@/lib/company-access-queries', () => ({
  useTrialStatus: jest.fn(),
}));

const mockUseTrialStatus = useTrialStatus as jest.Mock;

describe('TrialBanner', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders nothing when level is none or cannot manage billing', () => {
    mockUseTrialStatus.mockReturnValue({
      isLoading: false,
      data: {
        canManageBilling: true,
        banner: { level: 'none', day: null, daysLeft: null, trialEndsAt: null },
      },
    });
    const { container } = render(<TrialBanner />);
    expect(container).toBeEmptyDOMElement();
  });

  it.each([
    ['info', 'status'],
    ['prominent', 'status'],
    ['urgent', 'alert'],
    ['paused', 'alert'],
  ] as const)('renders %s with role %s', (level, role) => {
    mockUseTrialStatus.mockReturnValue({
      isLoading: false,
      data: {
        canManageBilling: true,
        banner: {
          level,
          day: 1,
          daysLeft: 5,
          trialEndsAt: '2026-02-01T00:00:00.000Z',
        },
      },
    });
    render(<TrialBanner />);
    const el = screen.getByTestId('trial-banner');
    expect(el).toHaveAttribute('data-level', level);
    expect(el).toHaveAttribute('role', role);
    expect(screen.getByText('trialAddCardCta')).toBeInTheDocument();
  });
});
