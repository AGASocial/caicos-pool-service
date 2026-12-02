import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import enMessages from '../../../../../../../messages/en.json';
import BillingExceptionsPage from '../page';
import type { BillingExceptionsResponse } from '@/lib/billing-exceptions';

const mockPush = jest.fn();
const mockReplace = jest.fn();
let mockSearchParams = new URLSearchParams();

jest.mock('next/navigation', () => ({
  useSearchParams: () => mockSearchParams,
}));

jest.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
}));

jest.mock('next-intl', () => ({
  useTranslations: () => (key: string, values?: Record<string, string>) => {
    const raw = (enMessages as Record<string, unknown>)[key];
    if (typeof raw !== 'string') return key;
    if (!values) return raw;
    return Object.entries(values).reduce(
      (acc, [k, v]) => acc.replace(new RegExp(`\\{${k}\\}`, 'g'), v),
      raw,
    );
  },
}));

jest.mock('@/components/EntitlementGate', () => ({
  EntitlementGate: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

jest.mock('@/lib/payroll-dates', () => ({
  chicagoToday: () => '2026-10-14',
  previousWeekRange: () => ({ from: '2026-10-05', to: '2026-10-11' }),
}));

const mockRefetch = jest.fn();
let mockQueryResult: {
  data: BillingExceptionsResponse | undefined;
  isLoading: boolean;
  isFetching: boolean;
  error: Error | null;
  refetch: jest.Mock;
};

jest.mock('@/lib/billing-exceptions-client', () => ({
  BillingExceptionsApiError: class extends Error {
    constructor(
      message: string,
      readonly status: number,
    ) {
      super(message);
    }
  },
  useBillingExceptions: () => mockQueryResult,
}));

describe('BillingExceptionsPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSearchParams = new URLSearchParams();
    mockQueryResult = {
      data: undefined,
      isLoading: false,
      isFetching: false,
      error: null,
      refetch: mockRefetch,
    };
  });

  it('defaults to previous Mon–Sun Chicago and replaces URL on first visit without dates', () => {
    render(<BillingExceptionsPage />);
    expect(mockReplace).toHaveBeenCalledWith(
      '/invoices/exceptions?date_from=2026-10-05&date_to=2026-10-11',
    );
  });

  it('renders everything-clean state when all counts are zero', () => {
    mockSearchParams = new URLSearchParams('date_from=2026-10-05&date_to=2026-10-11');
    mockQueryResult.data = {
      dateFrom: '2026-10-05',
      dateTo: '2026-10-11',
      previousDateFrom: '2026-09-28',
      previousDateTo: '2026-10-04',
      type: null,
      counts: {
        unpricedService: 0,
        pricedNoService: 0,
        inactiveServiced: 0,
        wowVariance: 0,
        total: 0,
      },
      unpricedService: [],
      pricedNoService: [],
      inactiveServiced: [],
      wowVariance: [],
    };

    render(<BillingExceptionsPage />);
    expect(screen.getByTestId('exceptions-clean')).toBeInTheDocument();
    expect(screen.getByText('Everything looks clean')).toBeInTheDocument();
  });

  it('renders populated sections with deep links to property and job', () => {
    mockSearchParams = new URLSearchParams('date_from=2026-10-05&date_to=2026-10-11');
    mockQueryResult.data = {
      dateFrom: '2026-10-05',
      dateTo: '2026-10-11',
      previousDateFrom: '2026-09-28',
      previousDateTo: '2026-10-04',
      type: null,
      counts: {
        unpricedService: 1,
        pricedNoService: 0,
        inactiveServiced: 0,
        wowVariance: 0,
        total: 1,
      },
      unpricedService: [
        {
          jobId: 'job-1',
          propertyId: 'prop-1',
          scheduledDate: '2026-10-06',
          customerName: 'QA Property A',
          address: '10 Oak St',
          routeId: 'r1',
          routeName: 'QA Route 1',
        },
      ],
      pricedNoService: [],
      inactiveServiced: [],
      wowVariance: [],
    };

    render(<BillingExceptionsPage />);
    expect(screen.getByTestId('section-unpriced-service')).toBeInTheDocument();
    expect(screen.getAllByText('QA Property A').length).toBeGreaterThan(0);

    const propLinks = screen.getAllByRole('link', { name: 'View property' });
    expect(propLinks[0]).toHaveAttribute('href', '/properties/prop-1');
    const jobLinks = screen.getAllByRole('link', { name: 'View job' });
    expect(jobLinks[0]).toHaveAttribute('href', '/jobs/job-1');
  });

  it('pushes updated URL params when Apply is submitted', () => {
    mockSearchParams = new URLSearchParams('date_from=2026-10-05&date_to=2026-10-11');
    mockQueryResult.data = {
      dateFrom: '2026-10-05',
      dateTo: '2026-10-11',
      previousDateFrom: '2026-09-28',
      previousDateTo: '2026-10-04',
      type: null,
      counts: {
        unpricedService: 0,
        pricedNoService: 0,
        inactiveServiced: 0,
        wowVariance: 0,
        total: 0,
      },
      unpricedService: [],
      pricedNoService: [],
      inactiveServiced: [],
      wowVariance: [],
    };

    render(<BillingExceptionsPage />);
    fireEvent.change(screen.getByLabelText('Exception type'), {
      target: { value: 'wow_variance' },
    });
    fireEvent.click(screen.getByTestId('exceptions-apply'));

    expect(mockPush).toHaveBeenCalledWith(
      '/invoices/exceptions?date_from=2026-10-05&date_to=2026-10-11&type=wow_variance',
    );
  });

  it('renders error alert and retries on click', () => {
    mockSearchParams = new URLSearchParams('date_from=2026-10-05&date_to=2026-10-11');
    mockQueryResult.error = new Error('boom');

    render(<BillingExceptionsPage />);
    expect(screen.getByTestId('exceptions-error')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('exceptions-retry'));
    expect(mockRefetch).toHaveBeenCalledTimes(1);
  });
});
