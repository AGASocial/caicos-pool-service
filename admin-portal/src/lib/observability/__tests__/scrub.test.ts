/**
 * @jest-environment node
 */
import {
  buildSafeUserContext,
  scrubSentryEvent,
  scrubUser,
} from '../scrub';
import { getSharedSentryOptions } from '../sentry-config';

describe('scrubSentryEvent (AC-2)', () => {
  it('removes email, Authorization, cookies, and payment-like bodies', () => {
    const event = scrubSentryEvent({
      user: {
        id: 'user-1',
        email: 'owner@example.com',
        username: 'Owner Name',
      },
      request: {
        headers: {
          Authorization: 'Bearer secret-token',
          Cookie: 'session=abc',
          'content-type': 'application/json',
        },
        data: {
          card: '4242424242424242',
          cvc: '123',
          email: 'payer@example.com',
        },
        cookies: { session: 'abc' },
      },
      extra: {
        email: 'leak@example.com',
        access_code: '123456',
        company_id: 'co-1',
      },
    });

    expect(event.user).toEqual({ id: 'user-1' });
    expect(event.request?.headers?.Authorization).toBe('[filtered]');
    expect(event.request?.headers?.Cookie).toBe('[filtered]');
    expect(event.request?.headers?.['content-type']).toBe('application/json');
    expect(event.request?.data).toBe('[filtered]');
    expect(event.request?.cookies).toBe('[filtered]');
    expect(event.extra?.email).toBe('[filtered]');
    expect(event.extra?.access_code).toBe('[filtered]');
    expect(event.extra?.company_id).toBe('co-1');
  });
});

describe('user context (AC-3)', () => {
  it('scrubUser keeps id only', () => {
    expect(
      scrubUser({ id: 'u1', email: 'a@b.com', username: 'Ada' }),
    ).toEqual({ id: 'u1' });
  });

  it('buildSafeUserContext exposes id + company_id + role tags only', () => {
    const ctx = buildSafeUserContext({
      id: 'u1',
      companyId: 'c1',
      role: 'owner',
    });
    expect(ctx.user).toEqual({ id: 'u1' });
    expect(ctx.tags).toEqual({ company_id: 'c1', role: 'owner' });
    expect(JSON.stringify(ctx)).not.toMatch(/@/);
  });
});

describe('production sampling defaults (quota)', () => {
  const originalEnv = process.env;

  afterEach(() => {
    process.env = originalEnv;
  });

  it('disables replays and tracing when configured', () => {
    process.env = {
      ...originalEnv,
      NEXT_PUBLIC_SENTRY_DSN: 'https://abc@o.ingest.sentry.io/1',
      VERCEL_ENV: 'production',
    };
    const options = getSharedSentryOptions();
    expect(options.tracesSampleRate).toBe(0);
    expect(options.replaysSessionSampleRate).toBe(0);
    expect(options.replaysOnErrorSampleRate).toBe(0);
    expect(options.enabled).toBe(true);
  });

  it('is disabled when DSN is missing', () => {
    process.env = {
      ...originalEnv,
      NEXT_PUBLIC_SENTRY_DSN: '',
      SENTRY_DSN: '',
    };
    delete process.env.NEXT_PUBLIC_SENTRY_DSN;
    delete process.env.SENTRY_DSN;
    const options = getSharedSentryOptions();
    expect(options.enabled).toBe(false);
    expect(options.dsn).toBeUndefined();
  });
});
