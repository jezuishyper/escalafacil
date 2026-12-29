import { defineConfig } from 'vitest/config';

export default defineConfig({
  // No ar, o Hosting manda /pdf/<token> para a função baixarPdf; na máquina, o Vite manda para o emulador.
  server: {
    proxy: {
      '/pdf': { target: 'http://127.0.0.1:5001', rewrite: caminho => `/demo-escalafacil/southamerica-east1/baixarPdf${caminho}` },
    },
  },
  build: {
    outDir: 'dist',
    target: 'es2022',
    sourcemap: true,
    // O Firebase fica num arquivo próprio: ele muda pouco, e uma publicação do app não faz baixar tudo de novo.
    rollupOptions: { output: { manualChunks: id => (/node_modules[\\/](@firebase|firebase|idb|re2js)[\\/]/.test(id) ? 'firebase' : undefined) } },
  },
  test: {
    include: ['src/**/*.test.ts'],
  },
});
