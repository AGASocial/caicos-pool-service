/**
 * @jest-environment node
 */
import { logError } from '../log-error';

const captureException = jest.fn();
const captureMessage = jest.fn();

jest.mock('@sentry/nextjs', () => ({
  captureException: (...args: unknown[]) => captureException(...args),
  captureMessage: (...args: unknown[]) => captureMessage(...args),
  setUser: jest.fn(),
  setTag: jest.fn(),
}));

describe('logError (AC-6)', () => {
  const originalEnv = process.env;
  let consoleError: jest.SpyInstance;

  beforeEach(() => {
    jest.resetModules();
    captureException.mockClear();
    captureMessage.mockClear();
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    consoleError.mockRestore();
    process.env = originalEnv;
  });

  it('always writes to console and no-ops Sentry when DSN missing', () => {
    delete process.env.NEXT_PUBLIC_SENTRY_DSN;
    delete process.env.SENTRY_DSN;
    logError('Webhook verification failed:', new Error('bad sig'));
    expect(consoleError).toHaveBeenCalled();
    expect(captureException).not.toHaveBeenCalled();
    expect(captureMessage).not.toHaveBeenCalled();
  });

  it('captures exceptions to Sentry when DSN is set', () => {
    process.env.NEXT_PUBLIC_SENTRY_DSN = 'https://abc@o.ingest.sentry.io/1';
    // Re-require to pick up env in isSentryEnabled — logError reads env at call time
    const err = new Error('stripe boom');
    logError('Error processing webhook:', err);
    expect(consoleError).toHaveBeenCalledWith('Error processing webhook:', err);
    expect(captureException).toHaveBeenCalledWith(
      err,
      expect.objectContaining({
        extra: expect.objectContaining({ logMessage: 'Error processing webhook:' }),
      }),
    );
  });
});
