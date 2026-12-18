// Auditoria antes do prod, frente 1 (isolamento): testes das regras no emulador.
// Relatório: docs/auditoria-pre-prod/relatorio.md, seção "Frente 1 – Isolamento".
//
// Os testes "ACHADO" reproduzem um problema: passam HOJE, mostrando o acesso que não deveria existir.
// Quando a correção entrar, eles devem ser invertidos (assertSucceeds → assertFails).
// Os testes "OK" conferem um isolamento que já funciona e que nenhum outro teste cobria.
import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, collectionGroup, doc, getDoc, getDocs, query, setDoc, where } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { colaborador, criarAmbiente, semear } from './ambiente.js';

let amb: RulesTestEnvironment;
beforeAll(async () => { amb = await criarAmbiente(); });
beforeEach(async () => { await semear(amb); });
afterAll(async () => { await amb.cleanup(); });

const db = (uid: string) => amb.authenticatedContext(uid).firestore();

describe('CORRIGIDO 1.3: ninguém lê a caixa Disponibilidade pelo navegador', () => {
  beforeEach(async () => {
    // A caixa guarda nome, função e horas livres (packages/tipos/src/index.ts:87). Hoje nenhuma função grava nela;
    // o documento entra aqui como o servidor gravaria.
    await amb.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), 'orgs/A/disponibilidade/loja2_2026-12-14'), {
        loja: 'loja2', semana: '2026-12-14', pessoas: [{ nome: 'Ana', funcao: 'Caixa', minutosLivres: 480 }],
      });
    });
  });
  it('nem o gerente de outra loja, nem o da loja suspensa, nem o dono leem ou listam a caixa', async () => {
    // Antes, a regra só olhava o papel: o gerente da loja1 (e o da loja3, suspensa) lia a disponibilidade da loja2.
    // Quem pode vir cobrir sai agora da função disponiveisParaCobrir (só nome, função e o dia; achado 1.1).
    for (const uid of ['ger1', 'ger3', 'dono_a']) {
      await assertFails(getDoc(doc(db(uid), 'orgs/A/disponibilidade/loja2_2026-12-14')));
      await assertFails(getDocs(collection(db(uid), 'orgs/A/disponibilidade')));
    }
  });
  it('(o papel leitura e a outra empresa não leem: a regra só olha o papel, não a loja)', async () => {
    await assertFails(getDoc(doc(db('leit1'), 'orgs/A/disponibilidade/loja2_2026-12-14')));
    await assertFails(getDoc(doc(db('dono_b'), 'orgs/A/disponibilidade/loja2_2026-12-14')));
  });
});

describe('ACHADO 1.2 (parte do banco): o app escolhe o id do colaborador novo', () => {
  it('gerente da loja1 cria na loja1 um colaborador com o mesmo id de uma pessoa da loja2', async () => {
    // "ana" já existe na loja2 (ambiente.ts). As jornadas da empresa são guardadas por {colaborador}_{semana},
    // então dois cadastros com o mesmo id em lojas diferentes caem no mesmo documento (ver functions/testes/auditoria-isolamento.test.ts).
    await assertSucceeds(setDoc(doc(db('ger1'), 'orgs/A/lojas/loja1/colaboradores/ana-da-loja2'), { ...colaborador, nome: 'Outra pessoa' }));
    await assertSucceeds(setDoc(doc(db('ger2'), 'orgs/A/lojas/loja2/colaboradores/ana-da-loja2'), { ...colaborador, nome: 'Ana da loja 2' }));
  });
});

describe('OK: consultas largas não atravessam empresa nem loja', () => {
  it('ninguém lista a coleção de empresas', async () => {
    await assertFails(getDocs(collection(db('dono_a'), 'orgs')));
    await assertFails(getDocs(collection(db('ger1'), 'orgs')));
  });
  it('consulta por todas as empresas (collection group) só existe para members, e só do próprio uid', async () => {
    for (const grupo of ['colaboradores', 'documentos', 'linhas', 'semanas', 'publicacoes', 'coberturas', 'jornadas', 'auditoria', 'ferias', 'resumos', 'envios']) {
      await assertFails(getDocs(collectionGroup(db('dono_a'), grupo)));
    }
    await assertFails(getDocs(collectionGroup(db('dono_a'), 'members')));
    await assertFails(getDocs(query(collectionGroup(db('dono_a'), 'members'), where('uid', '==', 'dono_b'))));
    await assertSucceeds(getDocs(query(collectionGroup(db('dono_a'), 'members'), where('uid', '==', 'dono_a'))));
  });
  it('dono da A não lê grupos, coberturas, auditoria, jornadas nem disponibilidade da B', async () => {
    const d = db('dono_a');
    for (const c of ['grupos', 'coberturas', 'auditoria', 'jornadas', 'disponibilidade', 'members']) {
      await assertFails(getDocs(collection(d, `orgs/B/${c}`)));
    }
  });
  it('gerente da loja1 não lista coberturas sem filtro nem as de outras lojas', async () => {
    await assertFails(getDocs(collection(db('ger1'), 'orgs/A/coberturas')));
    await assertFails(getDocs(query(collection(db('ger1'), 'orgs/A/coberturas'), where('lojaDestino', '==', 'loja3'))));
  });
  it('supervisor lê a auditoria só das lojas dele; gerente não lê auditoria', async () => {
    await assertSucceeds(getDocs(query(collection(db('sup_a'), 'orgs/A/auditoria'), where('lojaId', '==', 'loja1'))));
    await assertFails(getDocs(query(collection(db('sup_a'), 'orgs/A/auditoria'), where('lojaId', '==', 'loja3'))));
    await assertFails(getDocs(query(collection(db('ger1'), 'orgs/A/auditoria'), where('lojaId', '==', 'loja1'))));
  });
  it('gerente da loja1 não lê publicações, PDFs registrados, envios nem férias da loja2', async () => {
    for (const c of ['publicacoes', 'envios', 'ferias', 'resumos', 'documentos', 'semanas']) {
      await assertFails(getDocs(collection(db('ger1'), `orgs/A/lojas/loja2/${c}`)));
    }
    await assertFails(getDoc(doc(db('ger1'), 'orgs/A/lojas/loja2/config/atual')));
  });
});
