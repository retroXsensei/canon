import js from '@eslint/js';

const nodeGlobals = Object.fromEntries(
  ['process', 'console', 'URL', 'URLSearchParams', 'fetch', 'Response', 'AbortSignal', 'AbortController', 'TextEncoder', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Buffer', 'structuredClone'].map((g) => [g, 'readonly']),
);

export default [
  { ignores: ['coverage/**', 'node_modules/**'] },
  js.configs.recommended,
  {
    files: ['**/*.js', '../shared/**/*.js'],
    languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: nodeGlobals },
    rules: {
      'no-console': ['error', { allow: ['error'] }],
      'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      eqeqeq: ['error', 'smart'],
    },
  },
  { files: ['scripts/**/*.js'], rules: { 'no-console': 'off' } },
];
