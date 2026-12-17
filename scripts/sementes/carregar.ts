// Grava as sementes (Regras e Feriados) no emulador ou no projeto de teste.
// Uso: node sementes/carregar.ts --destino emulador|dev
// Produção (escalafacil-prod) só com --destino prod --confirmo-producao, e só com o pedido explícito do Jezuis.
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { FERIADOS } from './feriados.ts';
import { REGRAS } from './regras.ts';

const PROJETOS: Record<string, string> = {
  emulador: 'demo-escalafacil', dev: 'escalafacil-dev-44012',
  ...(process.argv.includes('--confirmo-producao') ? { prod: 'escalafacil-prod-83fed' } : {}),
};
const destino = process.argv[process.argv.indexOf('--destino') + 1] ?? '';
const projectId = PROJETOS[destino];
if (!projectId) {
  console.error('Use --destino emulador ou --destino dev (prod: --destino prod --confirmo-producao).');
  process.exit(1);
}
if (destino === 'emulador') process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';

const db = getFirestore(initializeApp({ projectId }));
const lote = db.batch();
REGRAS.forEach(r => lote.set(db.doc(`regras/${r.id}`), r));
Object.entries(FERIADOS).forEach(([id, f]) => lote.set(db.doc(`feriados/${id}`), f));
await lote.commit();
console.warn(`Sementes gravadas em ${projectId}: ${REGRAS.length} pacotes de regras, ${Object.keys(FERIADOS).length} listas de feriados.`);
