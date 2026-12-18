import { withSentryConfig } from '@sentry/nextjs/config';
import createNextIntlPlugin from 'next-intl/plugin';
import type { NextConfig } from 'next';

const withNextIntl = createNextIntlPlugin();

/** @type {import('next').NextConfig} */
const nextConfig: NextConfig = {
  // Optimize image loading
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'appleid.cdn-apple.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'www.gstatic.com',
        pathname: '/**',
      },
      {
        protocol: 'http',
        hostname: 'localhost',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        pathname: '/**',
      },
    ],
    minimumCacheTTL: 60,
  },
  // Enable React strict mode for better development
  reactStrictMode: true,
  // Turbopack configuration
  turbopack: {
    // Pin the workspace root to this app directory. Without this, Next 16
    // infers the git repo root (cadenza/) as the root and resolves CSS module
    // imports like `@import "tailwindcss"` against cadenza/node_modules, which
    // doesn't exist — spamming "Can't resolve 'tailwindcss'" on every compile.
    root: __dirname,
    resolveAlias: {
      '@/*': ['./src/*'],
    },
  },
  // Exclude FFmpeg from bundling (native binaries)
  serverExternalPackages: ['@ffmpeg-installer/ffmpeg', 'fluent-ffmpeg'],
  // Ensure FFmpeg binary is included in function bundle
  outputFileTracingIncludes: {
    '/api/videos/compress': ['./node_modules/@ffmpeg-installer/**/*'],
  },
};

const sentryAuthToken = process.env.SENTRY_AUTH_TOKEN?.trim();
const sentryOrg = process.env.SENTRY_ORG?.trim();
const sentryProject = process.env.SENTRY_PROJECT?.trim();
const uploadSourceMaps = Boolean(sentryAuthToken && sentryOrg && sentryProject);

const configWithIntl = withNextIntl(nextConfig);

export default withSentryConfig(configWithIntl, {
  org: sentryOrg,
  project: sentryProject,
  authToken: sentryAuthToken,
  silent: !uploadSourceMaps,
  // Skip source map upload when secrets are absent (safe local/CI default).
  sourcemaps: {
    disable: !uploadSourceMaps,
    delete: uploadSourceMaps,
  },
  widenClientFileUpload: uploadSourceMaps,
});
