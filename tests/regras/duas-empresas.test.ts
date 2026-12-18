// Uma conta ATIVA em duas empresas (o dono do Santana e da Panini, cada uma com o seu CNPJ): as regras
// olham o papel e as lojas de cada empresa pelo caminho (orgs/{org}/members/{uid}); nada de uma vale na outra.
// As duas empresas têm uma loja com o mesmo id ("loja1"): ter a loja1 na lista de A não abre a loja1 de B.
import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collectionGroup, doc, getDoc, getDocs, query, setDoc, where } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { colaborador, criarAmbiente, linha, semear, SEMANA } from './ambiente.js';

let amb: RulesTestEnvironment;
beforeAll(async () => { amb = await criarAmbiente(); });
afterAll(async () => { await amb.cleanup(); });

const membro = (uid: string, papel: string, lojas: string[], extra: object = {}) =>
  ({ uid, nome: uid, email: `${uid}@x.com`, papel, lojas, ativo: true, ...extra });

beforeEach(async () => {
  await semear(amb);
  await amb.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    const set = (caminho: string, dados: object) => setDoc(doc(db, caminho), dados);
    // B ganha o que A já tem na semente: documentos e um rascunho da semana.
    await set('orgs/B/lojas/loja1/documentos/ze', { telefone: '81990000009' });
    await set(`orgs/B/lojas/loja1/semanas/${SEMANA}`, { status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' });
    await set(`orgs/B/lojas/loja1/semanas/${SEMANA}/linhas/ze`, linha(1, 'dono_b'));
    // dono_ab: dono das duas (o caso do piloto).
    await set('orgs/A/members/dono_ab', membro('dono_ab', 'dono', []));
    await set('orgs/B/members/dono_ab', membro('dono_ab', 'dono', []));
    // misto: dono em A, só leitura da loja1 em B.
    await set('orgs/A/members/misto', membro('misto', 'dono', []));
    await set('orgs/B/members/misto', membro('misto', 'leitura', ['loja1']));
    // ger_ab: gerente da loja1 em A, desligado em B.
    await set('orgs/A/members/ger_ab', membro('ger_ab', 'gerente', ['loja1']));
    await set('orgs/B/members/ger_ab', membro('ger_ab', 'gerente', ['loja1'], { ativo: false }));
    // convidado: dono em A, com convite pendente em B (ainda não aceitou).
    await set('orgs/A/members/convidado', membro('convidado', 'dono', []));
    await set('orgs/B/members/convidado', membro('convidado', 'dono', [], { ativo: false, convitePendente: { nomeEmpresa: 'Empresa B', convidadoPor: 'admin', em: '2026-12-18T00:00:00.000Z' } }));
  });
});

const db = (uid: string) => amb.authenticatedContext(uid).firestore();
const minhas = async (uid: string) =>
  (await getDocs(query(collectionGroup(db(uid), 'members'), where('uid', '==', uid)))).docs.map(d => d.ref.parent.parent?.id).sort();

describe('conta ativa em duas empresas: o dono das duas', () => {
  it('a consulta do login acha as duas empresas, e só os documentos da própria conta', async () => {
    expect(await minhas('dono_ab')).toEqual(['A', 'B']);
    expect(await minhas('dono_a')).toEqual(['A']);
  });
  it('lê equipe, escala e documentos de cada empresa no caminho dela, e grava o rascunho nas duas', async () => {
    const d = db('dono_ab');
    for (const [org, colab] of [['A', 'ana'], ['B', 'ze']] as const) {
      await assertSucceeds(getDoc(doc(d, `orgs/${org}`)));
      await assertSucceeds(getDoc(doc(d, `orgs/${org}/lojas/loja1/colaboradores/${colab}`)));
      await assertSucceeds(getDoc(doc(d, `orgs/${org}/lojas/loja1/documentos/${colab}`)));
      await assertSucceeds(getDoc(doc(d, `orgs/${org}/lojas/loja1/semanas/${SEMANA}/linhas/${colab}`)));
      await assertSucceeds(setDoc(doc(d, `orgs/${org}/lojas/loja1/semanas/${SEMANA}/linhas/${colab}`), linha(2, 'dono_ab')));
    }
  });
  it('quem é só de uma empresa continua sem ver a outra, mesmo com o dono em comum', async () => {
    for (const [uid, outra, colab] of [['dono_a', 'B', 'ze'], ['ger1', 'B', 'ze'], ['dono_b', 'A', 'ana']] as const) {
      await assertFails(getDoc(doc(db(uid), `orgs/${outra}`)));
      await assertFails(getDoc(doc(db(uid), `orgs/${outra}/lojas/loja1/colaboradores/${colab}`)));
      await assertFails(getDoc(doc(db(uid), `orgs/${outra}/lojas/loja1/documentos/${colab}`)));
      await assertFails(getDoc(doc(db(uid), `orgs/${outra}/lojas/loja1/semanas/${SEMANA}`)));
    }
  });
});

describe('o papel de uma empresa não vale na outra', () => {
  it('dono em A e leitura em B: em B não lê documentos nem grava equipe ou escala da loja1 (que tem o mesmo id da loja1 de A)', async () => {
    const d = db('misto');
    await assertSucceeds(getDoc(doc(d, 'orgs/A/lojas/loja1/documentos/ana')));
    await assertSucceeds(setDoc(doc(d, `orgs/A/lojas/loja1/semanas/${SEMANA}/linhas/ana`), linha(2, 'misto')));
    await assertSucceeds(getDoc(doc(d, 'orgs/B/lojas/loja1/colaboradores/ze')));
    await assertFails(getDoc(doc(d, 'orgs/B/lojas/loja1/documentos/ze')));
    await assertFails(setDoc(doc(d, 'orgs/B/lojas/loja1/colaboradores/novo'), colaborador));
    await assertFails(setDoc(doc(d, `orgs/B/lojas/loja1/semanas/${SEMANA}/linhas/ze`), linha(2, 'misto')));
    // O dono de A não lê os acessos de B: lá ele é só leitura.
    await assertSucceeds(getDoc(doc(d, 'orgs/A/members/dono_a')));
    await assertFails(getDoc(doc(d, 'orgs/B/members/dono_b')));
  });
  it('ativo em A e desligado em B: nada de B', async () => {
    const d = db('ger_ab');
    await assertSucceeds(getDoc(doc(d, 'orgs/A/lojas/loja1/colaboradores/ana')));
    await assertFails(getDoc(doc(d, 'orgs/B')));
    await assertFails(getDoc(doc(d, 'orgs/B/lojas/loja1/colaboradores/ze')));
    await assertFails(getDoc(doc(d, 'orgs/B/lojas/loja1/documentos/ze')));
    await assertFails(setDoc(doc(d, `orgs/B/lojas/loja1/semanas/${SEMANA}/linhas/ze`), linha(2, 'ger_ab')));
  });
  it('ativo em A e com convite pendente em B: nada de B até aceitar', async () => {
    const d = db('convidado');
    await assertSucceeds(getDoc(doc(d, 'orgs/A/lojas/loja1/documentos/ana')));
    await assertSucceeds(getDoc(doc(d, 'orgs/B/members/convidado')));
    await assertFails(getDoc(doc(d, 'orgs/B')));
    await assertFails(getDoc(doc(d, 'orgs/B/lojas/loja1/colaboradores/ze')));
    await assertFails(getDoc(doc(d, 'orgs/B/lojas/loja1/documentos/ze')));
  });
});
