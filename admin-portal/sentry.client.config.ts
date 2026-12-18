import * as Sentry from '@sentry/nextjs';
import { getSharedSentryOptions } from './src/lib/observability/sentry-config';

const options = getSharedSentryOptions();

if (options.dsn) {
  Sentry.init({
    ...options,
    integrations: [],
  });
}
