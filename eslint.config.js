// The linter: reads the code without running it and flags likely mistakes, such as a variable that is never
// used, a misspelt name or code that can never run. Part of npm run check. Formatting is Prettier's job.
import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['build/', 'release/', 'node_modules/', 'types/'] },
  js.configs.recommended,
  {
    files: ['**/*.{js,jsx,mjs}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: {
      // _name marks something kept on purpose, such as an argument a callback must accept.
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none', ignoreRestSiblings: true }],
      // Empty catch blocks are allowed when they say why.
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
  // Shared code runs in the dashboard, the extension and the desktop app.
  { files: ['core/**/*.js', 'shared/**/*.js'], languageOptions: { globals: { ...globals.browser, ...globals.node } } },
  { files: ['ui/**/*.{js,jsx}'], languageOptions: { globals: { ...globals.browser, __VERSION__: 'readonly' } } },
  {
    files: ['extension/**/*.{js,jsx}'],
    languageOptions: { globals: { ...globals.browser, ...globals.webextensions, __VERSION__: 'readonly' } },
  },
  { files: ['desktop/**/*.js'], languageOptions: { globals: { ...globals.node } } },
  { files: ['desktop/preload.js'], languageOptions: { sourceType: 'commonjs', globals: { ...globals.node, ...globals.browser } } },
  { files: ['scripts/**/*.{mjs,js}', 'eslint.config.js'], languageOptions: { globals: { ...globals.node } } },
  { files: ['scripts/**/*.cjs'], languageOptions: { sourceType: 'commonjs', globals: { ...globals.node } } },
  // Check scripts also run code inside pages they open.
  { files: ['scripts/checks/**/*.mjs'], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
];
