import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import PriceBulkPage from '@/app/[locale]/(dashboard)/properties/price-bulk/page';
import { useAuth } from '@/lib/auth';
import { useIsReadOnly } from '@/lib/company-access-queries';

jest.mock('@/lib/auth', () => ({ useAuth: jest.fn() }));
jest.mock('@/lib/company-access-queries', () => ({ useIsReadOnly: jest.fn() }));

// Radix Switch measures itself with ResizeObserver, which jsdom lacks.
global.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const mockAuth = useAuth as jest.Mock;
const fetchMock = jest.fn();

const previewBody = {
  count: 1,
  items: [{ id: 'p1', customer_name: 'QA Billing A', address: '1 Test Pool Lane', current: 120, next: 120.5 }],
  preview_token: 'tok-1',
};

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const fail = (status: number, body: unknown) => ({ ok: false, status, statusText: 'err', json: async () => body });

function fillAndPreview() {
  fireEvent.change(screen.getByLabelText('pricing_bulk_match'), { target: { value: '120' } });
  fireEvent.change(screen.getByLabelText('pricing_bulk_amount'), { target: { value: '0.5' } });
  fireEvent.submit(screen.getByTestId('bulk-form'));
}

describe('bulk price page (KAN-156, AC-3/AC-4)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useIsReadOnly as jest.Mock).mockReturnValue(false);
    mockAuth.mockReturnValue({ user: { id: 'u1', profile: { role: 'admin', company_id: 'c1' } }, loading: false });
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it('is office only', () => {
    mockAuth.mockReturnValue({ user: { id: 'u1', profile: { role: 'technician', company_id: 'c1' } }, loading: false });
    render(<PriceBulkPage />);
    expect(screen.getByTestId('bulk-office-only')).toBeInTheDocument();
    expect(screen.queryByTestId('bulk-form')).not.toBeInTheDocument();
  });

  it('shows no apply button before a preview', () => {
    render(<PriceBulkPage />);
    expect(screen.queryByTestId('bulk-apply')).not.toBeInTheDocument();
  });

  it('previews, asks for confirmation, then applies with the preview token and shows count + batch id', async () => {
    fetchMock
      .mockResolvedValueOnce(ok(previewBody))
      .mockResolvedValueOnce(ok({ batch_id: 'batch-123', updated_count: 1 }));
    render(<PriceBulkPage />);
    fillAndPreview();

    expect(await screen.findByTestId('bulk-preview')).toBeInTheDocument();
    expect(screen.getByText('$120.00')).toBeInTheDocument();
    expect(screen.getByText('$120.50')).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toBe('/api/properties/price-bulk/preview');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      field: 'customer_price',
      match_value: 120,
      mode: 'add',
      amount: 0.5,
      include_inactive: false,
    });

    fireEvent.click(screen.getByTestId('bulk-apply'));
    expect(fetchMock).toHaveBeenCalledTimes(1); // first click only asks for confirmation
    fireEvent.click(screen.getByTestId('bulk-confirm-apply'));

    await waitFor(() => expect(screen.getByTestId('bulk-result')).toBeInTheDocument());
    expect(fetchMock.mock.calls[1][0]).toBe('/api/properties/price-bulk/apply');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({ preview_token: 'tok-1', match_value: 120 });
    expect(screen.getByTestId('bulk-updated-count')).toHaveTextContent('1');
    expect(screen.getByTestId('bulk-batch-id')).toHaveTextContent('batch-123');
    expect(screen.queryByTestId('bulk-preview')).not.toBeInTheDocument();
  });

  it('editing any input discards the preview, so apply needs a fresh preview', async () => {
    fetchMock.mockResolvedValueOnce(ok(previewBody));
    render(<PriceBulkPage />);
    fillAndPreview();
    expect(await screen.findByTestId('bulk-preview')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('pricing_bulk_amount'), { target: { value: '1' } });
    expect(screen.queryByTestId('bulk-preview')).not.toBeInTheDocument();
    expect(screen.queryByTestId('bulk-apply')).not.toBeInTheDocument();
  });

  it('a 409 shows the stale message and drops the preview', async () => {
    fetchMock
      .mockResolvedValueOnce(ok(previewBody))
      .mockResolvedValueOnce(fail(409, { error: 'stale', code: 'STALE_PREVIEW' }));
    render(<PriceBulkPage />);
    fillAndPreview();
    await screen.findByTestId('bulk-preview');
    fireEvent.click(screen.getByTestId('bulk-apply'));
    fireEvent.click(screen.getByTestId('bulk-confirm-apply'));

    expect(await screen.findByText('pricing_bulk_stale')).toBeInTheDocument();
    expect(screen.queryByTestId('bulk-preview')).not.toBeInTheDocument();
    expect(screen.queryByTestId('bulk-result')).not.toBeInTheDocument();
  });

  it('"not set" matching sends match_value null and forces mode set', async () => {
    fetchMock.mockResolvedValueOnce(ok({ ...previewBody, items: [], count: 0 }));
    render(<PriceBulkPage />);
    fireEvent.click(screen.getByLabelText('pricing_bulk_matchUnset'));
    fireEvent.change(screen.getByLabelText('pricing_bulk_amount'), { target: { value: '99' } });
    fireEvent.submit(screen.getByTestId('bulk-form'));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ match_value: null, mode: 'set', amount: 99 });
  });

  it('rejects an invalid amount client-side without calling the API', () => {
    render(<PriceBulkPage />);
    fireEvent.change(screen.getByLabelText('pricing_bulk_match'), { target: { value: '120' } });
    fireEvent.change(screen.getByLabelText('pricing_bulk_amount'), { target: { value: '0.505' } });
    fireEvent.submit(screen.getByTestId('bulk-form'));
    expect(screen.getByTestId('bulk-error')).toHaveTextContent('pricing_invalidAmount');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
