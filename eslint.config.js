import js from '@eslint/js'
import globals from 'globals'
import react from 'eslint-plugin-react'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import eslintComments from '@eslint-community/eslint-plugin-eslint-comments'

const firebaseImportMessage =
  'Call Firebase only from src/services/* (CLAUDE.md: service layer only).'

export default [
  // functions/ has its own Google-style config (linted via its predeploy hook);
  // video/build is generated webpack output.
  { ignores: ['dist', 'dev-dist', 'functions', 'video'] },
  {
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    settings: { react: { version: '18.2' } },
  },
  js.configs.recommended,
  react.configs.flat.recommended,
  react.configs.flat['jsx-runtime'],
  reactHooks.configs['recommended-latest'],
  {
    plugins: { 'react-refresh': reactRefresh },
    rules: {
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
      'react/prop-types': 'off',
      // eslint 9 changed the default to 'all'; keep eslint 8's behavior so an
      // unused `catch (error)` binding stays allowed.
      'no-unused-vars': ['error', { caughtErrors: 'none' }],
    },
  },
  {
    // Node context: vite config reads process.env; the test suite runs under
    // `node --test` and sets process.env.TZ to prove hub-timezone helpers ignore
    // the local zone.
    files: ['vite.config.js', 'test/**/*.js', 'scripts/**/*.{js,mjs}'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
  },
  {
    // Clean-code caps, scoped to app code. Build-blocking: the lint script
    // runs with --max-warnings 0.
    files: ['src/**/*.{js,jsx}'],
    plugins: { 'eslint-comments': eslintComments },
    rules: {
      // The caps below may not be switched off inline: split the function.
      'eslint-comments/no-restricted-disable': [
        'error',
        'complexity',
        'max-statements',
        'max-params',
        'max-depth',
        'max-nested-callbacks',
      ],
      // Service layer only: Firestore/Auth/Storage calls live in src/services.
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['firebase/*'], message: firebaseImportMessage }] },
      ],
      complexity: ['error', 10], // cyclomatic complexity ≤ 10
      'max-statements': ['error', 30], // statements per function ≤ 30
      'max-params': ['error', 5], // arguments per function ≤ 5
      'max-depth': ['error', 4], // nested blocks ≤ 4
      'max-nested-callbacks': ['error', 4], // callback nesting ≤ 4
      // React Query v5: anything but a literal object filter silently widens
      // the match. `invalidateQueries(['key'])` destructures the array to an
      // empty filter (see PR #20) and `invalidateQueries()` has no filter at
      // all — both invalidate EVERY cached query. Requiring the first
      // argument to be an ObjectExpression rejects those, plus the variable
      // form `invalidateQueries(filter)`, which is unreviewable at the call
      // site. Build a filter object inline, or pass it through the
      // useInvalidateQueries hook.
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "CallExpression[callee.property.name=/^(invalidateQueries|refetchQueries|removeQueries|resetQueries|cancelQueries)$/]:not([arguments.0.type='ObjectExpression'])",
          message:
            "React Query v5 requires a literal object filter: use { queryKey: [...] }. A positional array, a variable, or no argument at all silently matches ALL queries.",
        },
      ],
    },
  },
  {
    files: ['src/services/**/*.{js,jsx}'],
    rules: { 'no-restricted-imports': 'off' },
  },
  {
    // AuthContext is the auth wrapper: it may use firebase/auth directly, but
    // its Firestore reads and writes go through src/services/members.js.
    files: ['src/contexts/AuthContext.jsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['firebase/*', '!firebase/auth'], message: firebaseImportMessage },
          ],
        },
      ],
    },
  },
]
