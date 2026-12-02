import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import enMessages from '../../../../messages/en.json';
import { PropertyPricing } from '../PropertyPricing';

jest.mock('next-intl', () => ({
  useTranslations: () => (key: string) => {
    const value = (enMessages as Record<string, unknown>)[key];
    return typeof value === 'string' ? value : key;
  },
}));

describe('PropertyPricing (KAN-160 import source)', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('AC-8: renders Import label and batch_id when source === "import"', async () => {
    const batchId = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [
          {
            id: 'h-1',
            field: 'customer_price',
            old_value: 45,
            new_value: 50,
            source: 'import',
            batch_id: batchId,
            changed_by_name: 'QA Owner',
            created_at: '2026-12-02T12:00:00Z',
          },
        ],
      }),
    }) as unknown as typeof fetch;

    render(
      <PropertyPricing
        propertyId="11111111-1111-1111-1111-111111111111"
        customerPrice={50}
        technicianPay={25}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('price-history-row')).toBeInTheDocument();
    });
    expect(screen.getByText('Import')).toBeInTheDocument();
    expect(screen.getByText(new RegExp(batchId))).toBeInTheDocument();
  });
});
