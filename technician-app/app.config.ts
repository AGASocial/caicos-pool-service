import type { ConfigContext, ExpoConfig } from 'expo/config';
import appJson from './app.json';

/**
 * Expo config with optional Sentry plugin (KAN-293).
 * Source maps upload runs only when SENTRY_ORG + SENTRY_PROJECT (+ auth token in EAS) are set.
 * DSN itself is runtime-only via EXPO_PUBLIC_SENTRY_DSN — unset = full no-op init.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const base = appJson.expo as ExpoConfig;
  const plugins: ExpoConfig['plugins'] = [...(base.plugins ?? [])];

  const organization = process.env.SENTRY_ORG?.trim();
  const project = process.env.SENTRY_PROJECT?.trim();

  if (organization && project) {
    plugins.push([
      '@sentry/react-native/expo',
      {
        url: 'https://sentry.io/',
        organization,
        project,
      },
    ]);
  }

  return {
    ...base,
    ...config,
    plugins,
  };
};
