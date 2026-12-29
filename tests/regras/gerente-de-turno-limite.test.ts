// O limite de contas das regras do banco (1.000 por gravação) com a regra por turno, no pior caso: 20 turnos na lista
// do gerente (o máximo da loja), o turno usado no fim dela, os 7 dias mudados e com todos os campos. Medido em
// 29/12/2026: sobram 198 contas (pessoa do turno) e 89 (folguista sem turno preferido). O último teste gasta 60 a mais.
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, setDoc, writeBatch } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { CPF_BIA, SEMANA, colaborador, criarAmbiente, semear } from './ambiente.js';

const TURNOS = Array.from({ length: 20 }, (_, i) => `turno_${String(i).padStart(2, '0')}`);
const ULTIMO = 'turno_19';
const L = 'orgs/A/lojas/loja1';
const cheia = (turnoId: string, versao: number) => ({
  dias: Array.from({ length: 7 }, () => ({ tipo: 'TURNO', turnoId, manual: true, setorId: 'sec_1' })),
  ausencias: Array.from({ length: 7 }, (_, dia) => ({ dia, motivo: 'outro' })), versao, atualizadoPor: 'ger_t',
});

let amb: RulesTestEnvironment;
beforeAll(async () => { amb = await criarAmbiente(); });
beforeEach(preparar);
async function preparar() {
  await semear(amb);
  await amb.withSecurityRulesDisabled(async c => {
    const db = c.firestore();
    await setDoc(doc(db, 'orgs/A/members/ger_t'), { uid: 'ger_t', nome: 'Gerente', email: 'g@x.com', papel: 'gerente', lojas: ['loja1'], ativo: true, turnosPorLoja: { loja1: TURNOS } });
    await setDoc(doc(db, `${L}/colaboradores/fixa`), { ...colaborador, turnoPadrao: ULTIMO });
    await setDoc(doc(db, `${L}/colaboradores/livre`), { ...colaborador, turnoPadrao: '', tipo: 'folguista' });
    for (const id of ['fixa', 'livre']) await setDoc(doc(db, `${L}/semanas/${SEMANA}/linhas/${id}`), cheia('turno_18', 1));
  });
}
afterAll(async () => { await amb.cleanup(); });

describe('limite de contas das regras com a regra por turno', () => {
  it.each(['fixa', 'livre'])('linha com os 7 dias mudados passa (%s)', async id => {
    const ref = doc(amb.authenticatedContext('ger_t').firestore(), `${L}/semanas/${SEMANA}/linhas/${id}`);
    await assertSucceeds(setDoc(ref, cheia(ULTIMO, 2)));
    await assertFails(setDoc(ref, cheia('turno_de_outro', 3)));
  });
  it('cadastro e CPF no mesmo lote passam', async () => {
    const db = amb.authenticatedContext('ger_t').firestore();
    const lote = writeBatch(db);
    lote.set(doc(db, `${L}/colaboradores/nova`), { ...colaborador, turnoPadrao: ULTIMO, tipo: 'fixa', diasSeguidosAntes: 1, domingosSeguidosAntes: 1, semanaDoHistorico: SEMANA });
    lote.set(doc(db, `${L}/documentos/nova`), { cpf: CPF_BIA, telefone: '81990000002' });
    await assertSucceeds(lote.commit());
    await assertSucceeds(getDoc(doc(db, `${L}/documentos/nova`)));
  });
  it('C2: ler CPF e celular gasta pouco: sobram pelo menos 700 contas por pessoa e na lista da loja, com 300 pessoas (medido: 820 e 844)', async () => {
    const regras = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
    const leitura = /allow (get|list): if temPapelNaLoja\(org, loja, \['dono', 'gerente'\]\) && /g;
    if (regras.match(leitura)?.length !== 2) throw new Error('a leitura de Documentos mudou de forma: ajuste este teste.');
    const cem = `[${Array(100).fill('1').join(',')}].size() > 0 && `;
    const [host = '127.0.0.1', port = '8080'] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':');
    await amb.withSecurityRulesDisabled(async c => {
      const lote = writeBatch(c.firestore());
      for (let i = 0; i < 300; i++) lote.set(doc(c.firestore(), `${L}/documentos/x${i}`), { telefone: '81990000001' });
      await lote.commit();
    });
    const mais = await initializeTestEnvironment({
      projectId: 'demo-escalafacil', firestore: { rules: regras.replace(leitura, m => m + cem.repeat(7)), host, port: Number(port) },
    });
    try {
      await assertSucceeds(getDoc(doc(mais.authenticatedContext('ger_t').firestore(), `${L}/documentos/fixa`)));
      await assertSucceeds(getDocs(collection(mais.authenticatedContext('ger1').firestore(), `${L}/documentos`)));
    } finally {
      await mais.cleanup();
      amb = await criarAmbiente();
    }
  });
  it('sobram pelo menos 60 contas: quem mexer nestas regras descobre aqui, e não no banco', async () => {
    const regras = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
    const inicio = 'function linhaValida(d) {\n      return ';
    if (!regras.includes(inicio)) throw new Error('linhaValida mudou de forma: ajuste este teste.');
    const trinta = `[${Array(30).fill('1').join(',')}].size() > 0`;
    const [host = '127.0.0.1', port = '8080'] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':');
    const mais = await initializeTestEnvironment({
      projectId: 'demo-escalafacil', firestore: { rules: regras.replace(inicio, `${inicio}${trinta} && ${trinta} && `), host, port: Number(port) },
    });
    try {
      for (const id of ['fixa', 'livre']) await assertSucceeds(setDoc(doc(mais.authenticatedContext('ger_t').firestore(), `${L}/semanas/${SEMANA}/linhas/${id}`), cheia(ULTIMO, 2)));
    } finally {
      await mais.cleanup();
      amb = await criarAmbiente(); // volta as regras de verdade no emulador
    }
  });
});
