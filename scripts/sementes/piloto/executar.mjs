// Junta a semente do piloto com o código das funções (que usa imports de TypeScript) e roda.
import { build } from 'esbuild';

await build({
  entryPoints: ['sementes/piloto/carregar.ts'],
  outfile: 'lib/piloto.mjs',
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  external: ['firebase-admin', 'firebase-admin/*', 'firebase-functions', 'firebase-functions/*'],
  logLevel: 'warning',
});
await import('../../lib/piloto.mjs');
