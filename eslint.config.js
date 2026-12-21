import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const restrictedTestProps = ['it', 'test', 'describe'].flatMap((object) =>
  ['skip', 'only', 'todo'].map((property) => ({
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
    files: ['*.config.{js,ts}'],
    extends: [tseslint.configs.disableTypeChecked],
  },
  {
    // Kern: nur relative Imports (abhängigkeitsfrei). Tests dürfen vitest nutzen.
    files: ['src/core/**/*.ts'],
    ignores: ['src/core/**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^(?!\\.{1,2}(/|$))',
              message: 'src/core darf nur relative Imports innerhalb von src/core verwenden.',
            },
            {
              regex: '^(\\.\\./){2,}|^\\.\\./(?!\\.)',
              message: 'src/core darf nichts außerhalb von src/core importieren.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/core/**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^(?!\\.{1,2}(/|$)|vitest$)',
              message: 'Core-Tests dürfen nur relative Imports und vitest verwenden.',
            },
          ],
        },
      ],
    },
  },
  {
    // Anwendungsschicht: kein React, kein Dexie, kein UI/Storage.
    files: ['src/app/**/*.ts'],
    ignores: ['src/app/**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'react', message: 'src/app darf React nicht importieren.' },
            { name: 'react-dom', message: 'src/app darf React nicht importieren.' },
            { name: 'dexie', message: 'src/app darf Dexie nicht importieren (Ports nutzen).' },
          ],
          patterns: [
            { regex: '(^|/)ui(/|$)', message: 'src/app darf die UI-Schicht nicht importieren.' },
            { regex: '(^|/)storage(/|$)', message: 'src/app darf die Storage-Schicht nicht importieren.' },
          ],
        },
      ],
    },
  },
  {
    files: ['src/**/*.test.{ts,tsx}'],
    rules: { '@typescript-eslint/no-non-null-assertion': 'error' },
  },
);
