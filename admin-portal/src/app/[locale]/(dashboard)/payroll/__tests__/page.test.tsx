import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import PayrollPage from '../page';
import { previousWeekRange, chicagoToday } from '@/lib/payroll-dates';

const replace = jest.fn();
const push = jest.fn();
let search = new URLSearchParams();

jest.mock('next/navigation', () => ({
  useSearchParams: () => search,
}));

jest.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useRouter: () => ({ replace, push }),
}));

jest.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: { id: 'u1', profile: { role: 'admin', company_id: 'c1' } }, loading: false }),
}));

jest.mock('next-intl', () => ({
  useTranslations: () => (key: string, values?: Record<string, unknown>) => {
    if (values) return `${key}:${JSON.stringify(values)}`;
    return key;
  },
  useLocale: () => 'en',
}));

jest.mock('@/lib/team', () => ({
  useTeam: () => ({
    data: [
      { id: '11111111-1111-1111-1111-111111111111', full_name: 'QA Tech A', role: 'technician' },
      { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', full_name: 'QA Admin', role: 'admin' },
    ],
  }),
}));

jest.mock('@/lib/data-queries', () => ({
  useRoutes: () => ({
    data: { data: [{ id: '33333333-3333-3333-3333-333333333333', name: 'QA Route 1' }] },
  }),
}));

const refetch = jest.fn();
let previewState: {
  data: unknown;
  isLoading: boolean;
  isFetching: boolean;
  error: unknown;
} = {
  data: null,
  isLoading: false,
  isFetching: false,
  error: null,
};

jest.mock('@/lib/payroll', () => ({
  usePayrollPreview: () => ({ ...previewState, refetch }),
  downloadPayroll: jest.fn(),
  PayrollApiError: class PayrollApiError extends Error {
    status: number;
    code?: string;
    constructor(message: string, status: number, code?: string) {
      super(message);
      this.status = status;
      this.code = code;
    }
  },
}));

describe('/payroll page', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    search = new URLSearchParams();
    const range = previousWeekRange(chicagoToday());
    previewState = {
      data: {
        rows: [],
        rowCount: 0,
        totals: {
          completed: 0,
          technicianPay: 0,
          extraTechnicianPay: 0,
          technicianTotal: 0,
          customerPrice: 0,
          extraCustomerPrice: 0,
          customerTotal: 0,
          missingTechnicianPay: 0,
        },
        technicianTotals: [],
        warnings: [],
        completed: 0,
      },
      isLoading: false,
      isFetching: false,
      error: null,
    };
    // Ensure defaults exist for assertions
    void range;
  });

  it('writes previous Mon–Sun into the URL on first visit', () => {
    render(<PayrollPage />);
    expect(replace).toHaveBeenCalled();
    const href = replace.mock.calls[0][0] as string;
    expect(href).toMatch(/^\/payroll\?/);
    const params = new URLSearchParams(href.split('?')[1]);
    const expected = previousWeekRange(chicagoToday());
    expect(params.get('date_from')).toBe(expected.from);
    expect(params.get('date_to')).toBe(expected.to);
  });

  it('round-trips filters through Apply into the URL', () => {
    search = new URLSearchParams('date_from=2026-10-05&date_to=2026-10-11');
    render(<PayrollPage />);
    fireEvent.change(screen.getByTestId('payroll-date-from'), { target: { value: '2026-09-01' } });
    fireEvent.change(screen.getByTestId('payroll-date-to'), { target: { value: '2026-09-07' } });
    fireEvent.change(screen.getByTestId('payroll-technician'), {
      target: { value: '11111111-1111-1111-1111-111111111111' },
    });
    fireEvent.click(screen.getByTestId('payroll-apply'));
    expect(push).toHaveBeenCalledWith(
      '/payroll?date_from=2026-09-01&date_to=2026-09-07&technician_id=11111111-1111-1111-1111-111111111111',
    );
  });

  it('shows empty state when there are no rows', () => {
    search = new URLSearchParams('date_from=2026-10-05&date_to=2026-10-11');
    render(<PayrollPage />);
    expect(screen.getByTestId('payroll-empty')).toBeInTheDocument();
    expect(screen.getByTestId('payroll-download-csv')).toBeDisabled();
  });

  it('shows summary cards matching totals and pay-not-set', () => {
    search = new URLSearchParams('date_from=2026-10-05&date_to=2026-10-11');
    previewState = {
      data: {
        rows: [
          {
            jobId: 'j1',
            technicianId: 't1',
            technicianName: 'QA Tech A',
            date: '2026-10-06',
            customer: 'QA Property',
            address: '1 A St',
            completedAt: null,
            propertyId: 'p1',
            routeId: null,
            routeName: '',
            customerPrice: 45,
            technicianPay: null,
            extra_customer_price: null,
            extra_technician_pay: null,
            customerTotal: 45,
            technicianTotal: 0,
            ratesFrom: 'current',
          },
        ],
        rowCount: 1,
        totals: {
          completed: 1,
          technicianPay: 0,
          extraTechnicianPay: 0,
          technicianTotal: 0,
          customerPrice: 45,
          extraCustomerPrice: 0,
          customerTotal: 45,
          missingTechnicianPay: 1,
        },
        technicianTotals: [
          {
            technicianId: 't1',
            fullName: 'QA Tech A',
            completed: 1,
            technicianPay: 0,
            extraTechnicianPay: 0,
            technicianTotal: 0,
            customerTotal: 45,
            missingTechnicianPay: 1,
          },
        ],
        warnings: [],
        completed: 1,
      },
      isLoading: false,
      isFetching: false,
      error: null,
    };
    render(<PayrollPage />);
    expect(screen.getByTestId('payroll-summary-cards')).toBeInTheDocument();
    expect(screen.getByTestId('payroll-card-missing-pay')).toHaveTextContent('1');
    expect(screen.getAllByText('payroll_payNotSet').length).toBeGreaterThan(0);
  });
});
