import { defineConfig } from 'vitest/config';

const strict = { lines: 90, branches: 90, functions: 90, statements: 90 };

export default defineConfig({
  test: {
    environment: 'node',
    fileParallelism: false, // API suites share one test database
    env: { NODE_ENV: 'test' },
    testTimeout: 15000,
    coverage: {
      provider: 'v8',
      allowExternal: true,
      include: ['**/*.js', '../shared/**/*.js'],
      exclude: ['tests/**', 'scripts/**', 'index.js', '*.config.js', 'node_modules/**'],
      reporter: ['text-summary', 'json-summary', 'lcov'],
      thresholds: {
        lines: 80,
        statements: 80,
        'services/rankingEngine.js': strict,
        'services/compatibility.js': strict,
        '**/shared/validation.js': strict,
        'services/scraper/robots.js': strict,
        'services/scraper/matcher.js': strict,
        'services/scraper/parse.js': strict,
      },
    },
  },
});
