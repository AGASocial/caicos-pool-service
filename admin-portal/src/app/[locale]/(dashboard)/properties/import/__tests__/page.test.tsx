import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import enMessages from '../../../../../../../messages/en.json';
import PropertyImportPage from '../page';

let mockRole: string | undefined = 'owner';
let mockReadOnly = false;
const mockReplace = jest.fn();

jest.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: { profile: { role: mockRole } }, loading: false }),
}));

jest.mock('@/lib/company-access-queries', () => ({
  useIsReadOnly: () => mockReadOnly,
}));

jest.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useRouter: () => ({ replace: mockReplace }),
}));

jest.mock('next-intl', () => ({
  useTranslations: () => (key: string, params?: Record<string, unknown>) => {
    const raw = (enMessages as Record<string, unknown>)[key];
    let out = typeof raw === 'string' ? raw : key;
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        out = out.replace(`{${k}}`, String(v));
      }
    }
    return out;
  },
}));

describe('PropertyImportPage (/properties/import)', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    mockRole = 'owner';
    mockReadOnly = false;
    mockReplace.mockReset();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('blocks technician via EntitlementGate', () => {
    mockRole = 'technician';
    render(<PropertyImportPage />);
    expect(screen.queryByTestId('import-upload-form')).not.toBeInTheDocument();
    expect(mockReplace).toHaveBeenCalledWith('/dashboard');
  });

  it('shows read-only banner and disables file input when read-only', () => {
    mockReadOnly = true;
    render(<PropertyImportPage />);
    expect(screen.getByTestId('import-readonly-banner')).toBeInTheDocument();
    expect(screen.getByTestId('import-file-input')).toBeDisabled();
    expect(screen.getByTestId('import-preview-button')).toBeDisabled();
  });

  it('supports upload -> preview (valid + errors) -> confirm -> result', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          preview_token: 'a'.repeat(64),
          summary: {
            totalRows: 2,
            validChangesCount: 1,
            errorRowsCount: 1,
            unchangedCount: 0,
          },
          warnings: { unknownColumns: ['extra_col'] },
          errors: [
            {
              row: 3,
              property_id: '99999999-9999-9999-9999-999999999999',
              field: 'property_id',
              code: 'UNKNOWN_PROPERTY',
              message: 'Unknown property',
            },
          ],
          changes: [
            {
              row: 2,
              property_id: '11111111-1111-1111-1111-111111111111',
              customer_name: 'QA Property A',
              address: '100 QA Way',
              fields: [{ field: 'customer_price', old_value: 45, new_value: 50 }],
            },
          ],
          plannedRows: [
            {
              property_id: '11111111-1111-1111-1111-111111111111',
              patch: { customer_price: 50 },
            },
          ],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          batch_id: 'cccccccc-cccc-cccc-cccc-cccccccccccc',
          updated_count: 1,
        }),
      }) as unknown as typeof fetch;

    render(<PropertyImportPage />);

    const fileInput = screen.getByTestId('import-file-input');
    const file = new File(['property_id,customer_price\n'], 'qa.csv', { type: 'text/csv' });
    fireEvent.change(fileInput, { target: { files: [file] } });
    fireEvent.click(screen.getByTestId('import-preview-button'));

    await waitFor(() => {
      expect(screen.getByTestId('import-preview')).toBeInTheDocument();
    });
    expect(screen.getByTestId('import-unknown-columns')).toHaveTextContent('extra_col');
    expect(screen.getByTestId('import-errors-section')).toBeInTheDocument();
    expect(screen.getByTestId('import-changes-section')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('import-apply-button'));
    expect(screen.getByTestId('import-confirm-box')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('import-confirm-apply'));
    await waitFor(() => {
      expect(screen.getByTestId('import-result')).toBeInTheDocument();
    });
    expect(screen.getByTestId('import-batch-id')).toHaveTextContent(
      'cccccccc-cccc-cccc-cccc-cccccccccccc',
    );
  });

  it('disables Apply when validChangesCount is 0', async () => {
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        preview_token: 'a'.repeat(64),
        summary: {
          totalRows: 1,
          validChangesCount: 0,
          errorRowsCount: 0,
          unchangedCount: 1,
        },
        warnings: { unknownColumns: [] },
        errors: [],
        changes: [],
        plannedRows: [],
      }),
    }) as unknown as typeof fetch;

    render(<PropertyImportPage />);
    const file = new File(['property_id\n'], 'qa.csv', { type: 'text/csv' });
    fireEvent.change(screen.getByTestId('import-file-input'), { target: { files: [file] } });
    fireEvent.click(screen.getByTestId('import-preview-button'));

    await waitFor(() => {
      expect(screen.getByTestId('import-no-valid-changes')).toBeInTheDocument();
    });
    expect(screen.getByTestId('import-apply-button')).toBeDisabled();
  });
});
