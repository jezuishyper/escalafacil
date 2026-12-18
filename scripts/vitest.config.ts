import { defineConfig } from 'vitest/config';

// Os testes de manutenção limpam e semeiam os mesmos emuladores: um arquivo por vez.
export default defineConfig({
  test: {
    fileParallelism: false,
  },
});
