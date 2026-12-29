// Auditoria antes do prod, frente 3 (papéis, convites, último dono, loja suspensa e assinaturas):
// testes das regras no emulador. Relatório: docs/auditoria-pre-prod/frente-3.md.
//
// Os testes "ACHADO" reproduzem um problema: passam HOJE, mostrando a gravação que não deveria ser
// aceita. Quando a correção entrar, eles devem ser invertidos (assertSucceeds → assertFails).
// Os testes "OK" conferem, caminho por caminho, o que cada papel grava, e que a loja suspensa não
// aceita gravação nenhuma. A parte das funções está em functions/testes/auditoria-papeis.test.ts.
import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PUBLICADA, SEMANA, colaborador, criarAmbiente, linha, semear } from './ambiente.js';

let amb: RulesTestEnvironment;
beforeAll(async () => { amb = await criarAmbiente(); });
beforeEach(async () => { await semear(amb); });
afterAll(async () => { await amb.cleanup(); });

const ADMIN = { admin: true, firebase: { sign_in_provider: 'password', sign_in_second_factor: 'totp' } };
const claimsDe = (uid: string): Record<string, unknown> => (uid === 'admin' ? ADMIN : {});
const db = (uid: string) => amb.authenticatedContext(uid, claimsDe(uid)).firestore();
type Banco = ReturnType<typeof db>;
const L = (loja: string, resto = '') => `orgs/A/lojas/${loja}${resto}`;
const configValida = { dias: [{}, {}, {}, {}, {}, {}, {}], turnos: [], modo: 'unico', setores: [] };
const rascunho = { status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' };

/** Cada caminho que o navegador grava numa loja, com um documento que passa no formato. */
const gravacoesNaLoja = (loja: string): Record<string, (b: Banco, uid: string) => Promise<unknown>> => ({
  configuracao: b => setDoc(doc(b, L(loja, '/config/atual')), configValida),
  'criar colaborador': b => setDoc(doc(b, L(loja, '/colaboradores/novo')), { ...colaborador, nome: 'Nova' }),
  'editar colaborador': b => setDoc(doc(b, L(loja, '/colaboradores/ana')), { ...colaborador, nome: 'Ana Maria' }),
  'gravar documento': b => setDoc(doc(b, L(loja, '/documentos/ana')), { telefone: '81990000002' }),
  'apagar documento': b => deleteDoc(doc(b, L(loja, '/documentos/ana'))),
  'criar semana': b => setDoc(doc(b, L(loja, '/semanas/2026-12-21')), rascunho),
  // pacoteUsado só vazio no rascunho: o servidor põe o pacote ao publicar (achado 2.6).
  'mudar semana': b => updateDoc(doc(b, L(loja, `/semanas/${SEMANA}`)), { pacoteUsado: '' }),
  'gravar linha': (b, uid) => setDoc(doc(b, L(loja, `/semanas/${SEMANA}/linhas/ana`)), linha(2, uid)),
  'apagar linha': b => deleteDoc(doc(b, L(loja, `/semanas/${SEMANA}/linhas/ana`))),
});
/** O que é da empresa, não da loja. */
const gravacoesNaEmpresa: Record<string, (b: Banco, uid: string) => Promise<unknown>> = {
  grupo: b => setDoc(doc(b, 'orgs/A/grupos/novo'), { nome: 'Grupo', lojas: ['loja1', 'loja2'] }),
  'o próprio acesso': (b, uid) => setDoc(doc(b, `orgs/A/members/${uid}`), { uid, nome: uid, email: `${uid}@x.com`, papel: 'dono', lojas: ['loja1', 'loja2', 'loja3'], ativo: true }),
  'status da loja': b => updateDoc(doc(b, L('loja1')), { 'assinatura.status': 'ativa', 'assinatura.plano': 'anual' }),
  'assinatura da empresa': b => setDoc(doc(b, 'assinaturas/A'), { status: 'isenta', plano: 'mensal', historico: [] }),
  'empresa nova': (b, uid) => setDoc(doc(b, `orgs/NOVA/members/${uid}`), { uid, nome: uid, email: 'x@x.com', papel: 'dono', lojas: [], ativo: true }),
};

/** Roda cada gravação no banco recém-semeado e devolve as que passaram. */
async function quePassam(uid: string, gravacoes: Record<string, (b: Banco, uid: string) => Promise<unknown>>): Promise<string[]> {
  const passaram: string[] = [];
  for (const [nome, gravar] of Object.entries(gravacoes)) {
    await semear(amb);
    if (await gravar(db(uid), uid).then(() => true, () => false)) passaram.push(nome);
  }
  return passaram;
}

describe('CORRIGIDO 3.1 (parte do banco): convite pendente não dá acesso; a pessoa só lê o próprio convite', () => {
  const convidado = { uid: 'conv', nome: 'Convidada', email: 'conv@teste.com', papel: 'dono', lojas: [], ativo: false,
    convitePendente: { nomeEmpresa: 'Empresa A', convidadoPor: 'admin', em: '2026-12-16T15:00:00.000Z' } };
  beforeEach(async () => {
    await amb.withSecurityRulesDisabled(async c => { await setDoc(doc(c.firestore(), 'orgs/A/members/conv'), convidado); });
  });
  it('o convidado como dono, sem aceitar, não lê a empresa, as lojas, a equipe nem as pessoas, e não grava nada', async () => {
    const b = db('conv');
    for (const caminho of ['orgs/A', L('loja1'), L('loja1', '/colaboradores/ana'), L('loja1', '/documentos/ana'), 'orgs/A/members/dono_a']) {
      await assertFails(getDoc(doc(b, caminho)));
    }
    for (const [nome, gravar] of Object.entries({ ...gravacoesNaLoja('loja1'), ...gravacoesNaEmpresa })) {
      await assertFails(gravar(b, 'conv')).catch(e => { throw new Error(`${nome}: ${String(e)}`); });
    }
  });
  it('mas lê o próprio convite (a tela de convites mostra o nome da empresa) e não o grava', async () => {
    const b = db('conv');
    const lido = await assertSucceeds(getDoc(doc(b, 'orgs/A/members/conv')));
    expect(lido.data()?.convitePendente?.nomeEmpresa).toBe('Empresa A');
    await assertFails(updateDoc(doc(b, 'orgs/A/members/conv'), { ativo: true }));
  });
});

describe('ACHADO 3.3 (parte do banco): empresa com todas as lojas suspensas ou canceladas ainda grava grupos', () => {
  it('o dono da empresa C, com a única loja cancelada, cria, muda e apaga grupo', async () => {
    // As regras olham a assinatura só da loja (lojaAtiva); os grupos são da empresa e não olham nada.
    await amb.withSecurityRulesDisabled(async c => {
      const b = c.firestore();
      await setDoc(doc(b, 'orgs/C'), { nome: 'Empresa C', cnpjRaiz: '33333333', modoEquipe: 'independentes' });
      await setDoc(doc(b, 'orgs/C/members/dono_c'), { uid: 'dono_c', nome: 'dono', email: 'dono_c@x.com', papel: 'dono', lojas: [], ativo: true });
      await setDoc(doc(b, 'orgs/C/lojas/c1'), { nome: 'C1', assinatura: { status: 'cancelada', plano: 'mensal' } });
      await setDoc(doc(b, 'assinaturas/C'), { status: 'cancelada', plano: 'mensal', historico: [] });
    });
    const c = db('dono_c');
    await assertFails(setDoc(doc(c, 'orgs/C/lojas/c1/colaboradores/ana'), colaborador)); // a loja, sim, fica só em leitura
    await assertSucceeds(setDoc(doc(c, 'orgs/C/grupos/g'), { nome: 'Grupo', lojas: ['c1'] }));
    await assertSucceeds(setDoc(doc(c, 'orgs/C/grupos/g'), { nome: 'Outro nome', lojas: [] }));
    await assertSucceeds(deleteDoc(doc(c, 'orgs/C/grupos/g')));
  });
});

describe('OK: cada papel grava só o que a tabela de papéis permite (loja ativa)', () => {
  const esperado: Record<string, string[]> = {
    dono_a: ['configuracao', 'criar colaborador', 'editar colaborador', 'gravar documento', 'apagar documento', 'criar semana', 'mudar semana', 'gravar linha', 'apagar linha'],
    sup_a: ['criar colaborador', 'editar colaborador', 'criar semana', 'mudar semana', 'gravar linha', 'apagar linha'],
    ger1: ['criar colaborador', 'editar colaborador', 'gravar documento', 'apagar documento', 'criar semana', 'mudar semana', 'gravar linha', 'apagar linha'],
    leit1: [],
    desligado: [],
    ger2: [], // gerente de outra loja
    dono_b: [], // dono de outra empresa
    admin: [], // admin da plataforma com as duas etapas
  };
  for (const [uid, lista] of Object.entries(esperado)) {
    it(`${uid}: ${lista.length ? lista.join(', ') : 'nada'}`, async () => {
      expect(await quePassam(uid, gravacoesNaLoja('loja1'))).toEqual(lista);
    });
  }

  it('o que é da empresa: só o dono grava grupo; ninguém grava acesso, status da loja, assinatura ou empresa nova', async () => {
    for (const uid of ['dono_a', 'sup_a', 'ger1', 'leit1', 'desligado', 'dono_b', 'admin']) {
      expect(`${uid}: ${(await quePassam(uid, gravacoesNaEmpresa)).join(', ')}`).toBe(`${uid}: ${uid === 'dono_a' ? 'grupo' : ''}`);
    }
  });
});

describe('OK: loja suspensa não aceita gravação nenhuma, e ler continua', () => {
  it('nem o dono nem o gerente da loja 3 gravam em caminho nenhum da loja', async () => {
    for (const uid of ['dono_a', 'ger3']) expect(await quePassam(uid, gravacoesNaLoja('loja3'))).toEqual([]);
  });

  it('o mesmo com a loja cancelada, e com um status que a loja nunca devia ter (atrasada, isenta): só teste e ativa gravam', async () => {
    for (const status of ['cancelada', 'atrasada', 'isenta', 'qualquer']) {
      const passaram: string[] = [];
      for (const [nome, gravar] of Object.entries(gravacoesNaLoja('loja1'))) {
        await semear(amb);
        await amb.withSecurityRulesDisabled(async c => { await updateDoc(doc(c.firestore(), L('loja1')), { 'assinatura.status': status }); });
        if (await gravar(db('dono_a'), 'dono_a').then(() => true, () => false)) passaram.push(nome);
      }
      expect(`${status}: ${passaram.join(', ')}`).toBe(`${status}: `);
    }
  });

  it('o gerente da loja suspensa lê loja, configuração, equipe, documentos, semanas, férias, publicações e envios', async () => {
    const g = db('ger3');
    for (const caminho of ['', '/config/atual', '/colaboradores/ana', '/documentos/ana', `/semanas/${PUBLICADA}`, `/semanas/${PUBLICADA}/linhas/ana`, '/ferias/f1', '/publicacoes/p1', '/envios/e1']) {
      await assertSucceeds(getDoc(doc(g, L('loja3', caminho))));
    }
  });

  it('as lojas ativas da mesma empresa seguem gravando', async () => {
    expect(await quePassam('dono_a', gravacoesNaLoja('loja2'))).toHaveLength(9);
  });
});
