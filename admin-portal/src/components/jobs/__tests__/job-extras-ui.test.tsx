import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { JobExtraAmounts, EMPTY_JOB_EXTRA_TEXTS } from '../JobExtraAmounts';
import NewJobPage from '@/app/[locale]/(dashboard)/jobs/new/page';
import { useAuth } from '@/lib/auth';

jest.mock('@/lib/auth', () => ({ useAuth: jest.fn() }));
jest.mock('@/lib/team', () => ({ useTeam: () => ({ data: [] }) }));
jest.mock('@/lib/data-queries', () => ({ useInvalidateListQueries: () => ({ invalidateJobs: jest.fn() }) }));

const mockAuth = useAuth as jest.Mock;
const asRole = (role: string) =>
  mockAuth.mockReturnValue({ user: { id: 'u1', profile: { role, company_id: 'c1' } }, loading: false });

describe('JobExtraAmounts (KAN-157, AC-1)', () => {
  it('renders both inputs with USD preview and reports changes', () => {
    const onChange = jest.fn();
    render(
      <JobExtraAmounts
        values={{ extra_customer_price: '20.00', extra_technician_pay: '' }}
        onChange={onChange}
      />,
    );
    expect(screen.getByTestId('extra-customer-price')).toHaveValue(20);
    expect(screen.getByTestId('extra-technician-pay')).toHaveValue(null);
    expect(screen.getByTestId('extra-customer-price-display')).toHaveTextContent('$20.00');
    expect(screen.queryByTestId('extra-technician-pay-display')).not.toBeInTheDocument();
    fireEvent.change(screen.getByTestId('extra-technician-pay'), { target: { value: '12.5' } });
    expect(onChange).toHaveBeenCalledWith('extra_technician_pay', '12.5');
  });
});

describe('New job page extra amounts (KAN-157, AC-1)', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    fetchMock.mockImplementation(async (url: string, init?: { method?: string }) => {
      if (init?.method === 'POST') return { ok: true, json: async () => ({ id: 'new-job' }) };
      if (String(url).startsWith('/api/properties')) {
        return { ok: true, json: async () => [{ id: 'p1', customer_name: 'QA Billing A' }] };
      }
      return { ok: true, json: async () => [] };
    });
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  const postedBody = () => {
    const call = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    return call ? JSON.parse(call[1].body as string) : null;
  };

  const fillAndSubmit = async () => {
    await waitFor(() => expect(screen.getByRole('option', { name: 'QA Billing A' })).toBeInTheDocument());
    fireEvent.change(document.getElementById('property_id')!, { target: { value: 'p1' } });
    fireEvent.change(document.getElementById('scheduled_date')!, { target: { value: '2026-12-01' } });
    fireEvent.submit(document.querySelector('form')!);
  };

  it.each(['owner', 'admin', 'operations'])('%s sees the fields and they are submitted on create', async (role) => {
    asRole(role);
    render(<NewJobPage />);
    fireEvent.change(screen.getByTestId('extra-customer-price'), { target: { value: '20' } });
    fireEvent.change(screen.getByTestId('extra-technician-pay'), { target: { value: '12.50' } });
    await fillAndSubmit();
    await waitFor(() => expect(postedBody()).not.toBeNull());
    expect(postedBody()).toMatchObject({ extra_customer_price: 20, extra_technician_pay: 12.5 });
  });

  it('leaves the fields out of the request when empty', async () => {
    asRole('admin');
    render(<NewJobPage />);
    await fillAndSubmit();
    await waitFor(() => expect(postedBody()).not.toBeNull());
    expect(postedBody()).not.toHaveProperty('extra_customer_price');
    expect(postedBody()).not.toHaveProperty('extra_technician_pay');
  });

  it('rejects an invalid amount client-side and posts nothing', async () => {
    asRole('admin');
    render(<NewJobPage />);
    fireEvent.change(screen.getByTestId('extra-customer-price'), { target: { value: '-5' } });
    await fillAndSubmit();
    await waitFor(() => expect(screen.getByText('pricing_invalidAmount')).toBeInTheDocument());
    expect(postedBody()).toBeNull();
  });

  it('a technician does not see the fields and never sends them', async () => {
    asRole('technician');
    render(<NewJobPage />);
    expect(screen.queryByTestId('extra-customer-price')).not.toBeInTheDocument();
    expect(screen.queryByTestId('extra-technician-pay')).not.toBeInTheDocument();
    await fillAndSubmit();
    await waitFor(() => expect(postedBody()).not.toBeNull());
    expect(postedBody()).not.toHaveProperty('extra_customer_price');
    expect(postedBody()).not.toHaveProperty('extra_technician_pay');
  });
});

describe('EMPTY_JOB_EXTRA_TEXTS', () => {
  it('starts unset', () => {
    expect(EMPTY_JOB_EXTRA_TEXTS).toEqual({ extra_customer_price: '', extra_technician_pay: '' });
  });
});
