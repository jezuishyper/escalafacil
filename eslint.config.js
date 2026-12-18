// Configuração única do ESLint para o monorepo.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

export default tseslint.config(
  {
    ignores: [
      'legado/**',
      // Worktrees do Claude Code: cópias do repositório, cada uma com o seu tsconfig e o seu lint.
      '.claude/**',
      '**/dist/**',
      '**/lib/**',
      '**/node_modules/**',
      '**/coverage/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', destructuredArrayIgnorePattern: '^_' }],
      eqeqeq: ['error', 'always'],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
    },
  },
  {
    // O motor é função pura: sem relógio, sem aleatoriedade, sem rede.
    files: ['packages/motor/src/**/*.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'fetch', message: 'O motor não acessa rede.' },
        { name: 'window', message: 'O motor não acessa a tela.' },
        { name: 'document', message: 'O motor não acessa a tela.' },
        { name: 'localStorage', message: 'O motor não guarda estado.' },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "NewExpression[callee.name='Date'][arguments.length=0]",
          message: 'O motor não lê o relógio: receba a data de hoje como parâmetro.',
        },
        {
          selector: "CallExpression[callee.object.name='Date'][callee.property.name='now']",
          message: 'O motor não lê o relógio: receba a data de hoje como parâmetro.',
        },
        {
          selector: "CallExpression[callee.object.name='Math'][callee.property.name='random']",
          message: 'O motor é determinístico: sem Math.random.',
        },
      ],
    },
  },
  {
    files: ['functions/**/*.ts', 'scripts/**/*.ts', 'tests/**/*.ts', '**/*.config.{js,ts}', 'apps/web/scripts/**/*.mjs', 'functions/*.mjs', 'scripts/**/*.mjs'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['apps/web/src/**/*.ts'],
    languageOptions: { globals: globals.browser },
  },
);
