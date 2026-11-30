const nextJest = require('next/jest')

const createJestConfig = nextJest({
  // Provide the path to your Next.js app to load next.config.js and .env files in your test environment
  dir: './',
})

// Add any custom config to be passed to Jest
const customJestConfig = {
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  testEnvironment: 'jest-environment-jsdom',
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  collectCoverageFrom: [
    'src/**/*.{js,jsx,ts,tsx}',
    '!src/**/*.d.ts',
    '!src/**/__tests__/**',
    '!src/**/*.test.{js,jsx,ts,tsx}',
    '!src/**/*.spec.{js,jsx,ts,tsx}',
  ],
  testMatch: [
    '**/__tests__/**/*.[jt]s?(x)',
    '**/?(*.)+(spec|test).[jt]s?(x)',
  ],
  testPathIgnorePatterns: [
    '/node_modules/',
    '/.next/',
    '/e2e/',
  ],
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx'],
  transform: {
    '^.+\\.(ts|tsx)$': ['ts-jest', {
      tsconfig: {
        jsx: 'react',
      },
    }],
  },
}

// react-markdown (and the unified/remark/hast stack) ships ESM; let Next's SWC transform it.
const markdownEsm =
  'node_modules/(?!.pnpm)(?!(react-markdown|devlop|estree-util-is-identifier-name|hast-util-.+|html-url-attributes|mdast-util-.+|micromark.*|property-information|remark-.+|rehype-.+|space-separated-tokens|comma-separated-tokens|trim-lines|trough|unified|unist-util-.+|vfile.*|decode-named-character-reference|character-entities.*|ccount|escape-string-regexp|markdown-table|zwitch|longest-streak|bail|is-plain-obj|style-to-js|style-to-object|inline-style-parser|mdast-util-to-hast|stringify-entities)/)'

// createJestConfig is exported this way to ensure that next/jest can load the Next.js config which is async
module.exports = async () => {
  const config = await createJestConfig(customJestConfig)()
  const previous = config.transformIgnorePatterns ?? []
  config.transformIgnorePatterns = [
    markdownEsm,
    ...previous.filter((pattern) => !String(pattern).includes('node_modules')),
  ]
  return config
}
