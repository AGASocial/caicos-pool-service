import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PropertyForm } from '../PropertyForm';
import PropertiesClient from '@/app/[locale]/(dashboard)/properties/PropertiesClient';
import { useAuth } from '@/lib/auth';
import { useIsReadOnly } from '@/lib/company-access-queries';

jest.mock('@/lib/auth', () => ({ useAuth: jest.fn() }));
jest.mock('@/lib/company-access-queries', () => ({ useIsReadOnly: jest.fn() }));

// Radix Switch (is_shared toggle) measures itself with ResizeObserver, which jsdom lacks.
global.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const mockAuth = useAuth as jest.Mock;
const mockReadOnly = useIsReadOnly as jest.Mock;

const asRole = (role: string) =>
  mockAuth.mockReturnValue({ user: { id: 'u1', profile: { role, company_id: 'c1' } }, loading: false });

const properties = [
  { id: 'p1', customer_name: 'QA Billing A', address: '1 Test Pool Lane', customer_price: 120, technician_pay: 80.5 },
  { id: 'p2', customer_name: 'QA Billing B', address: '2 Test Pool Lane', customer_price: null, technician_pay: null },
];

describe('PropertiesClient pricing columns (KAN-156, AC-1)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockReadOnly.mockReturnValue(false);
  });

  it.each(['owner', 'admin', 'operations'])('%s sees USD amounts and the bulk update link', (role) => {
    asRole(role);
    render(<PropertiesClient properties={properties} />);
    expect(screen.getAllByTestId('list-customer-price').map((n) => n.textContent)).toEqual(['$120.00', 'pricing_notSet']);
    expect(screen.getAllByTestId('list-technician-pay').map((n) => n.textContent)).toEqual(['$80.50', 'pricing_notSet']);
    expect(screen.getByTestId('bulk-price-link')).toHaveAttribute('href', '/properties/price-bulk');
  });

  it('a technician sees neither amounts nor the bulk link', () => {
    asRole('technician');
    render(<PropertiesClient properties={properties} />);
    expect(screen.queryByTestId('list-customer-price')).not.toBeInTheDocument();
    expect(screen.queryByTestId('list-technician-pay')).not.toBeInTheDocument();
    expect(screen.queryByTestId('bulk-price-link')).not.toBeInTheDocument();
    expect(screen.queryByText(/\$120/)).not.toBeInTheDocument();
  });

  it('hides the bulk link when the company is read-only', () => {
    asRole('admin');
    mockReadOnly.mockReturnValue(true);
    render(<PropertiesClient properties={properties} />);
    expect(screen.queryByTestId('bulk-price-link')).not.toBeInTheDocument();
  });
});

describe('PropertyForm pricing inputs (KAN-156, AC-1)', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockReadOnly.mockReturnValue(false);
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) });
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  const submit = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    return JSON.parse(fetchMock.mock.calls[0][1].body as string);
  };

  const initial = {
    customer_name: 'QA Billing A',
    address: '1 Test Pool Lane',
    customer_price: '120.00',
    technician_pay: '80.00',
  };

  it('a technician does not get the inputs and never sends the amounts', async () => {
    asRole('technician');
    render(<PropertyForm propertyId="p1" initialValues={initial} title="Edit" />);
    expect(screen.queryByLabelText('pricing_customerPrice')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('pricing_technicianPay')).not.toBeInTheDocument();
    const body = await submit();
    expect(body).not.toHaveProperty('customer_price');
    expect(body).not.toHaveProperty('technician_pay');
  });

  it('office sees the inputs prefilled and only sends amounts that changed', async () => {
    asRole('admin');
    render(<PropertyForm propertyId="p1" initialValues={initial} title="Edit" />);
    expect(screen.getByLabelText('pricing_customerPrice')).toHaveValue(120);
    fireEvent.change(screen.getByLabelText('pricing_customerPrice'), { target: { value: '125.5' } });
    const body = await submit();
    expect(body.customer_price).toBe(125.5);
    expect(body).not.toHaveProperty('technician_pay');
  });

  it('clearing an input sends null (clear the amount)', async () => {
    asRole('owner');
    render(<PropertyForm propertyId="p1" initialValues={initial} title="Edit" />);
    fireEvent.change(screen.getByLabelText('pricing_technicianPay'), { target: { value: '' } });
    const body = await submit();
    expect(body.technician_pay).toBeNull();
  });

  it('rejects a negative or 3-decimal amount in the form without calling the API', async () => {
    asRole('owner');
    const { container } = render(<PropertyForm propertyId="p1" initialValues={initial} title="Edit" />);
    fireEvent.change(screen.getByLabelText('pricing_customerPrice'), { target: { value: '1.234' } });
    // The browser's own step validation also blocks this; submit directly to test our check.
    fireEvent.submit(container.querySelector('form')!);
    expect(await screen.findByText('pricing_invalidAmount')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('disables the inputs when the company is read-only', () => {
    asRole('admin');
    mockReadOnly.mockReturnValue(true);
    render(<PropertyForm propertyId="p1" initialValues={initial} title="Edit" />);
    expect(screen.getByLabelText('pricing_customerPrice')).toBeDisabled();
  });
});
