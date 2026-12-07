import React from 'react';
import { render, screen, within } from '@testing-library/react';
import enMessages from '../../../messages/en.json';
import Navigation from '../Navigation';

let mockRole: string | undefined = 'owner';

jest.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: { profile: { role: mockRole } } }),
}));

jest.mock('next-intl', () => ({
  useTranslations: () => (key: string) => {
    const value = (enMessages as Record<string, unknown>)[key];
    return typeof value === 'string' ? value : key;
  },
}));

describe('Navigation (KAN-212 section headers)', () => {
  beforeEach(() => {
    mockRole = 'owner';
  });

  it('groups the existing items under section headers in the approved order, with no new items', () => {
    render(<Navigation />);

    const groups = screen.getAllByRole('group');
    expect(groups.map((g) => g.getAttribute('aria-labelledby') && g.querySelector('[id]')?.textContent)).toEqual([
      'Today',
      'Operations',
      'Clients',
      'Team & payroll',
      'Reports',
    ]);

    const hrefsIn = (name: string) =>
      within(screen.getByRole('group', { name }))
        .getAllByRole('link')
        .map((a) => a.getAttribute('href'));

    expect(hrefsIn('Today')).toEqual(['/dashboard']);
    expect(hrefsIn('Operations')).toEqual(['/jobs', '/open-issues', '/routes']);
    expect(hrefsIn('Clients')).toEqual(['/properties']);
    expect(hrefsIn('Team & payroll')).toEqual(['/team']);
    expect(hrefsIn('Reports')).toEqual(['/reports', '/reports/deliveries']);
    expect(screen.queryByRole('link', { name: /payroll|nómina/i })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link').some((a) => a.getAttribute('href') === '/payroll')).toBe(false);
    expect(
      screen.getAllByRole('link').some((a) => a.getAttribute('href') === '/invoices/exceptions'),
    ).toBe(false);
    expect(
      screen.getAllByRole('link').some((a) => a.getAttribute('href') === '/properties/import'),
    ).toBe(false);
    expect(screen.getAllByRole('link')).toHaveLength(8);
    expect(screen.queryByRole('link', { name: /plan & subscription/i })).not.toBeInTheDocument();
  });

  it.each(['owner', 'admin', 'operations', 'technician'])(
    'KAN-64 AC-8: no sidebar link or label for a live status board page (%s)',
    (role) => {
      mockRole = role;
      render(<Navigation />);
      const links = screen.getAllByRole('link');
      expect(links.some((a) => /live-status|live-board|status-board/i.test(a.getAttribute('href') ?? ''))).toBe(
        false,
      );
      expect(screen.queryByRole('link', { name: /live (status )?board|tablero|panel de estado/i })).not.toBeInTheDocument();
      expect(screen.queryByText(/live status board|tablero en vivo|panel de estado en vivo/i)).not.toBeInTheDocument();
      // The board lives on Today (/dashboard) only.
      expect(links.some((a) => a.getAttribute('href') === '/dashboard')).toBe(true);
    },
  );

  it.each(['owner', 'admin', 'operations', 'technician'])(
    'KAN-32 AC-UX-1 / AC-8: no photo archive link, route, or label (%s)',
    (role) => {
      mockRole = role;
      render(<Navigation />);
      const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href') ?? '');
      expect(hrefs.some((h) => /\/(archive|photos)(\/|$)/i.test(h))).toBe(false);
      expect(screen.queryByRole('link', { name: /photo archive|archivo de fotos|archive|archivo/i })).not.toBeInTheDocument();
      expect(screen.queryByText(/photo archive|archivo de fotos/i)).not.toBeInTheDocument();
      // Photo history stays on the property page under Properties.
      expect(hrefs).toContain('/properties');
    },
  );

  it('uses the glossary labels for renamed items', () => {
    render(<Navigation />);
    for (const label of ['Today', 'Issues', 'Performance', 'Sent reports']) {
      expect(screen.getByRole('link', { name: label })).toBeInTheDocument();
    }
    expect(screen.queryByText('Dashboard')).not.toBeInTheDocument();
    expect(screen.queryByText('Open issues')).not.toBeInTheDocument();
  });

  it('renders section headers as non-interactive text', () => {
    render(<Navigation />);
    const header = screen.getByText('Operations');
    expect(header.tagName).toBe('P');
    expect(header.closest('a,button')).toBeNull();
  });

  it('hides header text (but keeps accessible names) when collapsed', () => {
    render(<Navigation collapsed />);
    const header = screen.getByText('Operations');
    expect(header).toHaveClass('sr-only');
    expect(screen.getByRole('group', { name: 'Operations' })).toBeInTheDocument();
  });

  it('only shows sections with entitled items (technician)', () => {
    mockRole = 'technician';
    render(<Navigation />);
    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/dashboard', '/jobs', '/properties']);
    expect(screen.queryByRole('group', { name: 'Reports' })).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Team & payroll' })).not.toBeInTheDocument();
  });
});
