import React from 'react';
import { render, screen } from '@testing-library/react';
import enMessages from '../../../../../../messages/en.json';
import PropertiesClient from '../PropertiesClient';

let mockRole: string | undefined = 'owner';
let mockReadOnly = false;

jest.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: { profile: { role: mockRole } } }),
}));

jest.mock('@/lib/company-access-queries', () => ({
  useIsReadOnly: () => mockReadOnly,
}));

jest.mock('next-intl', () => ({
  useTranslations: () => (key: string) => {
    const value = (enMessages as Record<string, unknown>)[key];
    return typeof value === 'string' ? value : key;
  },
}));

describe('PropertiesClient (KAN-160 Export/Import actions)', () => {
  beforeEach(() => {
    mockRole = 'owner';
    mockReadOnly = false;
  });

  it('shows Export and Import actions for office roles when writable', () => {
    render(<PropertiesClient properties={[]} />);
    expect(screen.getByTestId('properties-export-link')).toBeInTheDocument();
    expect(screen.getByTestId('properties-import-link')).toHaveAttribute('href', '/properties/import');
  });

  it('shows Export but hides Import when company is read-only', () => {
    mockReadOnly = true;
    render(<PropertiesClient properties={[]} />);
    expect(screen.getByTestId('properties-export-link')).toBeInTheDocument();
    expect(screen.queryByTestId('properties-import-link')).not.toBeInTheDocument();
  });

  it('hides both Export and Import for technician role', () => {
    mockRole = 'technician';
    render(<PropertiesClient properties={[]} />);
    expect(screen.queryByTestId('properties-export-link')).not.toBeInTheDocument();
    expect(screen.queryByTestId('properties-import-link')).not.toBeInTheDocument();
  });
});
