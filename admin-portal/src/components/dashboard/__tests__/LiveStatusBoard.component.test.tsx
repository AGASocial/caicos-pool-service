import React from 'react';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
import enMessages from '../../../../messages/en.json';
import { LiveStatusBoard } from '../LiveStatusBoard';

// Minimal ICU-ish translator over the real en messages: {name} placeholders and
// {count, plural, one {...} other {...}} (the only ICU form the board uses).
function mockTranslate(key: string, values: Record<string, string | number> = {}): string {
  const raw = (enMessages as Record<string, unknown>)[key];
  if (typeof raw !== 'string') return key;
  const plural = raw.match(/^\{(\w+), plural, one \{(.*?)\} other \{(.*?)\}\}$/);
  let template = raw;
  if (plural) {
    const n = Number(values[plural[1]]);
    template = new Intl.PluralRules('en').select(n) === 'one' ? plural[2] : plural[3];
    template = template.replace('#', String(n));
  }
  return template.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? `{${name}}`));
}

jest.mock('next-intl', () => ({
  useTranslations: () => mockTranslate,
  useLocale: () => 'en',
}));

type JobsResult = { data: unknown[] | null; error: { message: string } | null };
let mockJobsResults: Array<JobsResult | 'throw'> = [];
let mockJobsCalls = 0;

jest.mock('@supabase/ssr', () => ({
  createBrowserClient: () => {
    const builder: Record<string, unknown> = {};
    builder.select = () => builder;
    builder.eq = () => builder;
    builder.order = () => {
      const idx = Math.min(mockJobsCalls, mockJobsResults.length - 1);
      mockJobsCalls += 1;
      const next = mockJobsResults[idx];
      if (next === 'throw') return Promise.reject(new Error('network down'));
      return Promise.resolve(next);
    };
    const channel: Record<string, unknown> = {};
    channel.on = () => channel;
    channel.subscribe = () => channel;
    return {
      from: () => builder,
      channel: () => channel,
      removeChannel: jest.fn(),
    };
  },
}));

const fetchMock = jest.fn();

const planResponse = (features: Record<string, unknown>) =>
  Promise.resolve({ ok: true, json: async () => ({ planId: 'plan_x', features }) });

const job = (over: Record<string, unknown>) => ({
  id: 'j',
  status: 'pending',
  scheduled_date: '2026-12-06',
  scheduled_time: null,
  en_route_at: null,
  technician_id: 't1',
  route_id: 'r1',
  technician: { id: 't1', full_name: 'QA Tech One' },
  route: { id: 'r1', name: 'QA Route 1' },
  property: { id: 'p', customer_name: 'QA Property A', address: '1 QA Way' },
  cadenza_service_reports: [],
  ...over,
});

beforeEach(() => {
  mockJobsResults = [{ data: [], error: null }];
  mockJobsCalls = 0;
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('LiveStatusBoard component (KAN-64)', () => {
  it('AC-5: free plan shows the upgrade card, no board and no job rows', async () => {
    fetchMock.mockImplementation(() => planResponse({ live_status_board: false }));
    mockJobsResults = [{ data: [job({ id: 'a' })], error: null }];

    render(<LiveStatusBoard />);

    const link = await screen.findByRole('link', { name: 'Upgrade Now' });
    expect(link).toHaveAttribute('href', '/billing/plans');
    expect(link.className).toContain('min-h-11');
    expect(screen.getByText(enMessages.upgradeForLiveStatus)).toBeInTheDocument();
    expect(screen.queryByTestId('live-status-board')).not.toBeInTheDocument();
    expect(screen.queryByText('QA Property A')).not.toBeInTheDocument();
    expect(mockJobsCalls).toBe(0);
  });

  it('KAN-282 AC-6: trialing Standard (plan-features board true) does not show upgrade copy', async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve({
        ok: true,
        json: async () => ({
          planId: 'plan_necessary_month',
          features: { live_status_board: true },
        }),
      }),
    );
    mockJobsResults = [{ data: [job({ id: 'a' })], error: null }];

    render(<LiveStatusBoard />);

    expect(await screen.findByTestId('live-status-board')).toBeInTheDocument();
    expect(screen.queryByText(enMessages.upgradeForLiveStatus)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Upgrade Now' })).not.toBeInTheDocument();
    expect(await screen.findByText('QA Property A')).toBeInTheDocument();
  });

  it('AC-7: plan-features failure shows error + Retry, never the board, and retry re-runs the check', async () => {
    fetchMock
      .mockImplementationOnce(() => Promise.resolve({ ok: false, status: 500, json: async () => ({}) }))
      .mockImplementation(() => planResponse({ live_status_board: true }));
    mockJobsResults = [{ data: [job({ id: 'a' })], error: null }];

    render(<LiveStatusBoard />);

    expect(await screen.findByTestId('live-status-error')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load today's status.");
    expect(screen.queryByTestId('live-status-board')).not.toBeInTheDocument();
    expect(screen.queryByText('QA Property A')).not.toBeInTheDocument();
    expect(mockJobsCalls).toBe(0);

    const retry = screen.getByTestId('live-status-retry');
    expect(retry).toHaveTextContent('Retry');
    expect(retry.className).toContain('min-h-11');
    fireEvent.click(retry);

    expect(await screen.findByTestId('live-status-board')).toBeInTheDocument();
    expect(await screen.findByText('QA Property A')).toBeInTheDocument();
    expect(screen.queryByTestId('live-status-error')).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('AC-7: a thrown plan-features request also shows error + Retry', async () => {
    fetchMock.mockImplementation(() => Promise.reject(new Error('offline')));

    render(<LiveStatusBoard />);

    expect(await screen.findByTestId('live-status-error')).toBeInTheDocument();
    expect(screen.queryByTestId('live-status-board')).not.toBeInTheDocument();
    expect(screen.queryByText(enMessages.upgradeForLiveStatus)).not.toBeInTheDocument();
  });

  it('AC-7: jobs load failure keeps header + filters, shows error (not empty) and Retry reloads', async () => {
    fetchMock.mockImplementation(() => planResponse({ live_status_board: true }));
    mockJobsResults = [
      { data: null, error: { message: 'boom' } },
      { data: [job({ id: 'a', status: 'en_route', en_route_at: new Date().toISOString() })], error: null },
    ];

    render(<LiveStatusBoard />);

    expect(await screen.findByTestId('live-status-error')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load today's status.");
    expect(screen.getByTestId('live-status-board')).toBeInTheDocument();
    expect(screen.getByText('Live Status Board')).toBeInTheDocument();
    expect(screen.getByTestId('live-status-filter-route')).toBeInTheDocument();
    expect(screen.getByTestId('live-status-filter-technician')).toBeInTheDocument();
    expect(screen.queryByText(enMessages.noJobsForToday)).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('live-status-retry'));

    expect(await screen.findByText('QA Property A')).toBeInTheDocument();
    expect(screen.getByTestId('live-status-badge-en_route')).toHaveTextContent('On the way');
    expect(screen.queryByTestId('live-status-error')).not.toBeInTheDocument();
  });

  it('a thrown jobs query shows the error state', async () => {
    fetchMock.mockImplementation(() => planResponse({ live_status_board: true }));
    mockJobsResults = ['throw'];

    render(<LiveStatusBoard />);

    expect(await screen.findByTestId('live-status-error')).toBeInTheDocument();
    expect(screen.queryByText(enMessages.noJobsForToday)).not.toBeInTheDocument();
  });

  it('empty state: no jobs today shows the empty message, not an error', async () => {
    fetchMock.mockImplementation(() => planResponse({ live_status_board: true }));
    mockJobsResults = [{ data: [], error: null }];

    render(<LiveStatusBoard />);

    expect(await screen.findByText(enMessages.noJobsForToday)).toBeInTheDocument();
    expect(screen.queryByTestId('live-status-error')).not.toBeInTheDocument();
  });

  it('AC-4/AC-9: unassigned group is labeled and counts use the ICU plural', async () => {
    fetchMock.mockImplementation(() => planResponse({ live_status_board: true }));
    mockJobsResults = [
      {
        data: [
          job({ id: 'a', status: 'pending' }),
          job({ id: 'b', status: 'completed', property: { id: 'p2', customer_name: 'QA Property B', address: '2 QA Way' } }),
          job({
            id: 'c',
            status: 'cancelled',
            technician_id: null,
            technician: null,
            route_id: null,
            route: null,
            property: { id: 'p3', customer_name: 'QA Property C', address: '3 QA Way' },
          }),
        ],
        error: null,
      },
    ];

    render(<LiveStatusBoard />);

    const unassigned = await screen.findByTestId('live-status-group-unassigned');
    expect(within(unassigned).getByText('Unassigned')).toBeInTheDocument();
    expect(within(unassigned).getByText('1 job')).toBeInTheDocument();
    expect(within(unassigned).getByTestId('live-status-badge-cancelled')).toHaveTextContent('Cancelled');

    const tech = screen.getByTestId('live-status-group-t1');
    expect(within(tech).getByText('QA Tech One')).toBeInTheDocument();
    expect(within(tech).getByText('2 jobs')).toBeInTheDocument();
    expect(within(tech).getByTestId('live-status-badge-pending')).toHaveTextContent('Pending');
    expect(within(tech).getByTestId('live-status-badge-completed')).toHaveTextContent('Done');
  });

  it('AC-UX-4: filters have accessible names, min-h-11, and narrow the list', async () => {
    fetchMock.mockImplementation(() => planResponse({ live_status_board: true }));
    mockJobsResults = [
      {
        data: [
          job({ id: 'a' }),
          job({
            id: 'b',
            technician_id: 't2',
            technician: { id: 't2', full_name: 'QA Tech Two' },
            route_id: 'r2',
            route: { id: 'r2', name: 'QA Route 2' },
            property: { id: 'p2', customer_name: 'QA Property B', address: '2 QA Way' },
          }),
        ],
        error: null,
      },
    ];

    render(<LiveStatusBoard />);
    await screen.findByText('QA Property A');

    const route = screen.getByRole('combobox', { name: 'Filter by route' });
    const technician = screen.getByRole('combobox', { name: 'Filter by technician' });
    for (const el of [route, technician]) {
      expect(el.className).toContain('min-h-11');
      expect(el.className).toContain('w-full');
      expect(el.className).toContain('sm:w-auto');
      expect(el.className).not.toMatch(/(^|\s)h-10(\s|$)/);
    }
    expect(route).toHaveAttribute('data-testid', 'live-status-filter-route');
    expect(technician).toHaveAttribute('data-testid', 'live-status-filter-technician');

    fireEvent.change(route, { target: { value: 'r2' } });
    expect(screen.queryByText('QA Property A')).not.toBeInTheDocument();
    expect(screen.getByText('QA Property B')).toBeInTheDocument();

    fireEvent.change(route, { target: { value: 'all' } });
    fireEvent.change(technician, { target: { value: 't1' } });
    expect(screen.getByText('QA Property A')).toBeInTheDocument();
    expect(screen.queryByText('QA Property B')).not.toBeInTheDocument();

    fireEvent.change(technician, { target: { value: 'all' } });
    expect(screen.getByText('QA Property A')).toBeInTheDocument();
    expect(screen.getByText('QA Property B')).toBeInTheDocument();
  });

  it('a11y: loading spinner is a labeled status and the pulse icon respects reduced motion', async () => {
    fetchMock.mockImplementation(() => new Promise(() => {}));
    const { unmount } = render(<LiveStatusBoard />);
    expect(screen.getByRole('status', { name: 'Loading...' })).toBeInTheDocument();
    unmount();

    fetchMock.mockImplementation(() => planResponse({ live_status_board: true }));
    const { container } = render(<LiveStatusBoard />);
    await waitFor(() => expect(screen.getByTestId('live-status-board')).toBeInTheDocument());
    const pulse = container.querySelector('svg.motion-safe\\:animate-pulse');
    expect(pulse).not.toBeNull();
    expect(container.querySelector('svg.animate-pulse')).toBeNull();
  });
});
