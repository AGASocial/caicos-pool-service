import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { SystemStatusBanner } from '../SystemStatusBanner';

const selectEq = jest.fn();

jest.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: selectEq,
      }),
    }),
  },
}));

jest.mock('next-intl', () => ({
  useLocale: () => 'en',
  useTranslations: () => (key: string) => {
    const map: Record<string, string> = {
      'systemStatus.severityInfo': 'Notice',
      'systemStatus.severityWarning': 'Service disruption',
      'systemStatus.severityCritical': 'Maintenance',
      'systemStatus.dismiss': 'Dismiss',
      'systemStatus.learnMore': 'Learn more',
    };
    return map[key] ?? key;
  },
}));

function renderBanner() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return render(<SystemStatusBanner />, { wrapper });
}

describe('SystemStatusBanner', () => {
  beforeEach(() => {
    selectEq.mockReset();
    sessionStorage.clear();
  });

  it('renders nothing when inactive / empty (AC-9)', async () => {
    selectEq.mockResolvedValue({ data: [], error: null });
    const { container, unmount } = renderBanner();
    await waitFor(() => expect(selectEq).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
    unmount();
  });

  it('renders critical banner without dismiss (AC-7, AC-10)', async () => {
    selectEq.mockResolvedValue({
      data: [
        {
          id: 's1',
          active: true,
          severity: 'critical',
          message_en: 'Billing outage',
          message_es: 'Fallo de facturación',
          link_url: null,
          starts_at: '2026-03-17T12:00:00.000Z',
          ends_at: null,
        },
      ],
      error: null,
    });
    const { unmount } = renderBanner();
    expect(await screen.findByTestId('system-status-banner')).toHaveAttribute(
      'role',
      'alert',
    );
    expect(screen.getByText('Billing outage')).toBeInTheDocument();
    expect(screen.queryByLabelText('Dismiss')).not.toBeInTheDocument();
    unmount();
  });

  it('allows dismissing info banners for the session (AC-10)', async () => {
    selectEq.mockResolvedValue({
      data: [
        {
          id: 's2',
          active: true,
          severity: 'info',
          message_en: 'Scheduled work',
          message_es: 'Trabajo programado',
          link_url: null,
          starts_at: '2026-03-17T12:00:00.000Z',
          ends_at: null,
        },
      ],
      error: null,
    });
    const { unmount } = renderBanner();
    expect(await screen.findByText('Scheduled work')).toBeInTheDocument();
    await userEvent.click(screen.getByLabelText('Dismiss'));
    await waitFor(() => {
      expect(screen.queryByTestId('system-status-banner')).not.toBeInTheDocument();
    });
    unmount();
  });

  it('fails silently when the table is missing', async () => {
    selectEq.mockResolvedValue({
      data: null,
      error: { message: 'relation does not exist', code: '42P01' },
    });
    const { container, unmount } = renderBanner();
    await waitFor(() => expect(selectEq).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
    unmount();
  });
});
