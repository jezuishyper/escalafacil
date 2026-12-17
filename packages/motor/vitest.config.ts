import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Os testes de caracterização carregam o legado, que usa datas no fuso local.
    env: { TZ: 'America/Sao_Paulo' },
    // O cenário sorteado mais pesado leva perto de 5 s numa máquina comum.
    testTimeout: 30000,
    include: ['src/**/*.test.ts', 'testes/**/*.test.ts'],
  },
});
