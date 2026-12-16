import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Os testes de caracterização carregam o legado, que usa datas no fuso local.
    env: { TZ: 'America/Sao_Paulo' },
    include: ['src/**/*.test.ts', 'testes/**/*.test.ts'],
  },
});
