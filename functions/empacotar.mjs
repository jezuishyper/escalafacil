// Junta as Functions e o motor (@escalafacil/motor, que não está no npm) num arquivo só, lib/index.js.
// firebase-admin, firebase-functions e pdfkit ficam de fora: o Cloud Functions instala pelo package.json.
import { build } from 'esbuild';

await build({
  entryPoints: ['src/index.ts'],
  outfile: 'lib/index.js',
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  sourcemap: true,
  // pdfkit lê as fontes da própria pasta (node_modules/pdfkit/js/data): não pode entrar no pacote.
  external: ['firebase-admin', 'firebase-admin/*', 'firebase-functions', 'firebase-functions/*', 'pdfkit'],
  logLevel: 'warning',
});
