import * as Sentry from '@sentry/react-native';

const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN?.trim() || '';

export function isSentryEnabled(): boolean {
  return Boolean(dsn);
}

/**
 * Init Sentry for Expo. No-op when EXPO_PUBLIC_SENTRY_DSN is unset (KAN-293).
 * Tracing and session replay stay off in production v1.
 */
export function initSentry(): void {
  if (!dsn) return;

  const environment =
    process.env.EXPO_PUBLIC_SENTRY_ENVIRONMENT ||
    (typeof __DEV__ !== 'undefined' && __DEV__ ? 'develop' : 'production');

  const release =
    process.env.EXPO_PUBLIC_SENTRY_RELEASE ||
    process.env.EAS_BUILD_GIT_COMMIT_HASH ||
    undefined;

  Sentry.init({
    dsn,
    enabled: true,
    environment,
    release,
    tracesSampleRate: 0,
    enableAutoSessionTracking: true,
    sendDefaultPii: false,
    beforeSend(event) {
      if (event.user) {
        event.user = event.user.id ? { id: String(event.user.id) } : undefined;
      }
      if (event.request) {
        if (event.request.headers) {
          const headers = { ...event.request.headers } as Record<string, string>;
          for (const key of Object.keys(headers)) {
            if (/authorization|cookie/i.test(key)) {
              headers[key] = '[filtered]';
            }
          }
          event.request.headers = headers;
        }
        if ('data' in event.request) {
          (event.request as { data?: unknown }).data = '[filtered]';
        }
      }
      return event;
    },
  });
}

export { Sentry };
