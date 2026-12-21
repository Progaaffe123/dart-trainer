import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import layerImports from './eslint-rules/layer-imports.js';

const layers = { rules: { 'layer-imports': layerImports } };

const restrictedTestProps = ['it', 'test', 'describe'].flatMap((object) =>
  ['skip', 'only', 'todo', 'skipIf', 'runIf'].map((property) => ({
    object,
    property,
    message: 'Tests dürfen nicht übersprungen, fokussiert oder als TODO markiert werden.',
  })),
);

export default tseslint.config(
  { ignores: ['dist', 'coverage', 'test-results', 'playwright-report', 'node_modules', '.superpowers'] },
  {
    linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: 'error' },
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/ban-ts-comment': [
        'error',
        {
          'ts-expect-error': true,
          'ts-ignore': true,
          'ts-nocheck': true,
          'ts-check': true,
        },
      ],
      'no-restricted-properties': ['error', ...restrictedTestProps],
    },
  },
  {
    files: ['*.config.{js,ts}', 'eslint-rules/**/*.js', 'scripts/**/*.mjs'],
    extends: [tseslint.configs.disableTypeChecked],
  },
  {
    // Kern: nur Module, die innerhalb von src/core auflösen (Tests zusätzlich vitest).
    files: ['src/core/**/*.{ts,tsx}'],
    plugins: { layers },
    rules: {
      'layers/layer-imports': ['error', { onlyInside: 'src/core' }],
    },
  },
  {
    files: ['src/core/**/*.test.{ts,tsx}'],
    rules: {
      'layers/layer-imports': ['error', { onlyInside: 'src/core', allowPackages: ['vitest'] }],
    },
  },
  {
    // Anwendungsschicht: kein React, kein Dexie, kein UI/Storage (auch Subpfade).
    files: ['src/app/**/*.{ts,tsx}'],
    ignores: ['src/app/**/*.test.{ts,tsx}'],
    plugins: { layers },
    rules: {
      'layers/layer-imports': [
        'error',
        {
          forbidPackages: ['react', 'react-dom', 'dexie'],
          forbidDirs: ['src/ui', 'src/storage'],
        },
      ],
    },
  },
  {
    // UI: spricht nur mit src/app und src/core, nie direkt mit Speicher oder Dexie.
    files: ['src/ui/**/*.{ts,tsx}'],
    ignores: ['src/ui/**/*.test.{ts,tsx}', 'src/ui/testUtils.tsx'],
    plugins: { layers },
    rules: {
      'layers/layer-imports': [
        'error',
        {
          forbidPackages: ['dexie'],
          forbidDirs: ['src/storage'],
        },
      ],
    },
  },
  {
    // Speicher: implementiert die Ports; kein UI und kein React.
    files: ['src/storage/**/*.{ts,tsx}'],
    plugins: { layers },
    rules: {
      'layers/layer-imports': [
        'error',
        {
          forbidPackages: ['react', 'react-dom'],
          forbidDirs: ['src/ui'],
        },
      ],
    },
  },
  {
    files: ['src/**/*.test.{ts,tsx}'],
    rules: { '@typescript-eslint/no-non-null-assertion': 'error' },
  },
);
