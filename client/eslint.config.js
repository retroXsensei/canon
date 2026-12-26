import js from '@eslint/js';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';

const browserGlobals = Object.fromEntries(
  ['window', 'document', 'navigator', 'fetch', 'AbortController', 'FormData', 'HTMLElement', 'HTMLFormElement', 'URL', 'URLSearchParams', 'setTimeout', 'clearTimeout', 'requestAnimationFrame', 'TextEncoder', 'console', 'Intl', 'EventSource', 'HTMLIFrameElement'].map((g) => [g, 'readonly']),
);

export default [
  // public/arcade/** is vendored third-party game code (see each game's SOURCE.txt), served as-is.
  { ignores: ['dist/**', 'node_modules/**', 'public/arcade/**'] },
  js.configs.recommended,
  react.configs.flat.recommended,
  react.configs.flat['jsx-runtime'],
  reactHooks.configs.flat.recommended,
  {
    files: ['**/*.{js,jsx}'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { ...browserGlobals, process: 'readonly' }, parserOptions: { ecmaFeatures: { jsx: true } } },
    settings: { react: { version: 'detect' } },
    rules: {
      // CONSTRAINTS R3: media art only through <Poster>, user images only through <Avatar>.
      'react/forbid-elements': ['error', { forbid: [{ element: 'img', message: 'Use <Poster> for media art or <Avatar> for user images (CONSTRAINTS R3).' }] }],
      'react/no-danger': 'error', // CONSTRAINTS R6
      'react/prop-types': 'off', // JSDoc documents props; no runtime prop-types dependency
      'no-console': 'error',
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      eqeqeq: ['error', 'smart'],
    },
  },
  {
    // The only two components allowed to render a raw <img>.
    files: ['src/components/Poster.jsx', 'src/components/Avatar.jsx'],
    rules: { 'react/forbid-elements': 'off' },
  },
];
