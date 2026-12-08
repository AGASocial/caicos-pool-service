import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import type { SupabaseClient } from '@supabase/supabase-js';
import enMessages from '../../../../messages/en.json';

const FAKE_TOKEN = 'pk.e2e-stub-token-not-real';

function mockTranslate(key: string, values: Record<string, string | number> = {}): string {
  const raw = (enMessages as Record<string, unknown>)[key];
  if (typeof raw !== 'string') return key;
  return raw.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? `{${name}}`));
}

jest.mock('next-intl', () => ({
  useTranslations: () => mockTranslate,
  useLocale: () => 'en',
}));

/** Capture Mapbox canvas props so tests can fire onError / onMapLoaded. */
const mapboxPropsRef: { current: Record<string, unknown> | null } = { current: null };

jest.mock('next/dynamic', () => ({
  __esModule: true,
  default: (loader: () => Promise<{ default: React.ComponentType }>) => {
    const src = String(loader);
    if (src.includes('TechnicianMapMapbox')) {
      return function MockMapboxCanvas(props: Record<string, unknown>) {
        mapboxPropsRef.current = props;
        return <div data-testid="mock-mapbox-canvas" />;
      };
    }
    return function MockMaplibreCanvas(props: Record<string, unknown>) {
      return (
        <div data-testid="mock-maplibre-canvas">
          {((props.technicians as { id: string }[]) ?? []).map((t) => (
            <div key={t.id} data-testid="tech-map-tech-dot" data-tech-id={t.id} />
          ))}
          {((props.jobs as { id: string }[]) ?? []).map((j) => (
            <div key={j.id} data-testid="tech-map-job-pin" />
          ))}
        </div>
      );
    };
  },
}));

import { TechnicianMap } from '../TechnicianMap';

const TECH_ID = '00000000-0000-4000-8000-0000000000a1';
const COMPANY = 'mock-company';

function makeClient(): SupabaseClient {
  const channel: Record<string, unknown> = {};
  channel.on = () => channel;
  channel.subscribe = (cb?: (status: string) => void) => {
    cb?.('SUBSCRIBED');
    return channel;
  };

  const locations = [
    {
      technician_id: TECH_ID,
      company_id: COMPANY,
      lat: 26.07,
      lng: -80.26,
      heading: null,
      speed_mps: null,
      current_job_id: null,
      is_simulated: true,
      updated_at: new Date().toISOString(),
      technician: { full_name: 'QA Tech' },
    },
  ];
  const jobs = [
    {
      id: 'j1',
      status: 'en_route',
      technician_id: TECH_ID,
      route_order: 1,
      technician: { id: TECH_ID, full_name: 'QA Tech' },
      property: { id: 'p1', customer_name: 'QA Property', address: 'Davie, FL', lat: 26.08, lng: -80.25 },
    },
  ];

  return {
    auth: {
      getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }),
    },
    from: (table: string) => {
      if (table === 'cadenza_profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { company_id: COMPANY }, error: null }),
            }),
          }),
        };
      }
      const rows = table === 'cadenza_technician_locations' ? locations : jobs;
      const builder: Record<string, unknown> = {};
      const terminal = () => Promise.resolve({ data: rows, error: null });
      builder.select = () => builder;
      builder.eq = () => builder;
      builder.order = terminal;
      // locations chain ends on .eq (no .order)
      Object.defineProperty(builder, 'then', {
        get: () => (resolve: (v: unknown) => void, reject?: (e: unknown) => void) =>
          terminal().then(resolve, reject),
      });
      return builder;
    },
    channel: () => channel,
    removeChannel: jest.fn(),
  } as unknown as SupabaseClient;
}

describe('TechnicianMap Mapbox → MapLibre fallback', () => {
  const originalToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;

  beforeEach(() => {
    process.env.NEXT_PUBLIC_MAPBOX_TOKEN = FAKE_TOKEN;
    mapboxPropsRef.current = null;
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    process.env.NEXT_PUBLIC_MAPBOX_TOKEN = originalToken;
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  async function renderReady() {
    const view = render(<TechnicianMap client={makeClient()} />);
    await waitFor(() => {
      expect(screen.getByTestId('technician-map')).toHaveAttribute('data-provider', 'mapbox');
    });
    await waitFor(() => {
      expect(mapboxPropsRef.current).not.toBeNull();
    });
    return view;
  }

  it('starts on Mapbox with a pk. token', async () => {
    await renderReady();
    expect(screen.getByTestId('mock-mapbox-canvas')).toBeInTheDocument();
    expect(screen.getByTestId('technician-map')).toHaveAttribute('data-provider', 'mapbox');
  });

  it('falls back to MapLibre on Mapbox 401 and warns once without the token', async () => {
    await renderReady();
    const onError = mapboxPropsRef.current!.onError as (e: unknown) => void;

    act(() => {
      onError({ status: 401, message: 'Unauthorized' });
    });

    await waitFor(() => {
      expect(screen.getByTestId('technician-map')).toHaveAttribute('data-provider', 'maplibre');
    });
    expect(screen.getByTestId('mock-maplibre-canvas')).toBeInTheDocument();
    expect(console.warn).toHaveBeenCalledTimes(1);
    const warnArgs = (console.warn as jest.Mock).mock.calls[0].map(String).join(' ');
    expect(warnArgs).toContain('falling back to MapLibre');
    expect(warnArgs).toContain('auth_401');
    expect(warnArgs).not.toContain(FAKE_TOKEN);
  });

  it('ignores a 500 after onMapLoaded (stays on Mapbox)', async () => {
    await renderReady();
    const onError = mapboxPropsRef.current!.onError as (e: unknown) => void;
    const onMapLoaded = mapboxPropsRef.current!.onMapLoaded as () => void;

    act(() => {
      onMapLoaded();
    });
    act(() => {
      onError({ status: 500, message: 'tile error' });
    });

    expect(screen.getByTestId('technician-map')).toHaveAttribute('data-provider', 'mapbox');
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('does not start the 10s timeout while data is still loading (canvas not mounted)', async () => {
    jest.useFakeTimers({ advanceTimers: true });
    const client = makeClient();
    (client.auth as unknown as { getUser: () => Promise<unknown> }).getUser = () => new Promise(() => {});
    render(<TechnicianMap client={client} />);

    act(() => {
      jest.advanceTimersByTime(30_000);
    });

    expect(screen.getByTestId('technician-map')).toHaveAttribute('data-provider', 'mapbox');
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('falls back after 10s with no onMapLoaded (timeout)', async () => {
    jest.useFakeTimers({ advanceTimers: true });
    await renderReady();

    act(() => {
      jest.advanceTimersByTime(10_000);
    });

    await waitFor(() => {
      expect(screen.getByTestId('technician-map')).toHaveAttribute('data-provider', 'maplibre');
    });
    expect(console.warn).toHaveBeenCalledTimes(1);
    const warnArgs = (console.warn as jest.Mock).mock.calls[0].map(String).join(' ');
    expect(warnArgs).toContain('timeout');
    expect(warnArgs).not.toContain(FAKE_TOKEN);
  });
});
