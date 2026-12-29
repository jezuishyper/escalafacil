// C2: CPF repetido conferido pelo servidor, sem dizer de quem é.
import { digitosVerificadoresCpf } from '@escalafacil/motor';
import { beforeEach, describe, expect, it } from 'vitest';
import { conferirCpf, CONSULTAS_DE_CPF_POR_DIA } from '../src/conferir-documento.js';
import { hojeNoFuso } from '../src/comum.js';
import { ctx, db, falha, limpar } from './ambiente.js';

// Nenhum CPF válido escrito no código: os dígitos são calculados.
const cpfDe = (nove: string) => nove + digitosVerificadoresCpf(nove);
const DA_ANA = cpfDe('123456780');
const DO_BRUNO = cpfDe('234567891');
const DE_QUEM_SAIU = cpfDe('345678902');
const LIVRE = cpfDe('456789013');
const L = 'orgs/E/lojas/l1';
const perguntar = (uid: string, cpf: unknown, colaboradorId?: string, loja = 'l1') => conferirCpf(ctx(uid), { org: 'E', loja, cpf, ...(colaboradorId ? { colaboradorId } : {}) });

beforeEach(async () => {
  await limpar();
  await db.doc('orgs/E').set({ nome: 'E', cnpjRaiz: '', modoEquipe: 'independentes' });
  for (const loja of ['l1', 'l2']) await db.doc(`orgs/E/lojas/${loja}`).set({ nome: loja, assinatura: { status: 'ativa', plano: 'mensal' } });
  const membros: Record<string, [string, string[], object?]> = { dono: ['dono', []], ger: ['gerente', ['l1']], gt: ['gerente', ['l1'], { l1: ['t1'] }], sup: ['supervisor', ['l1']], leit: ['leitura', ['l1']], ger2: ['gerente', ['l2']] };
  for (const [uid, [papel, lojas, turnosPorLoja]] of Object.entries(membros)) {
    await db.doc(`orgs/E/members/${uid}`).set({ uid, nome: uid, email: '', papel, lojas, ativo: true, ...(turnosPorLoja ? { turnosPorLoja } : {}) });
  }
  for (const [id, turnoPadrao, cpf, ativo] of [['ana', 't1', DA_ANA, true], ['bruno', 't2', DO_BRUNO, true], ['saiu', 't2', DE_QUEM_SAIU, false]] as const) {
    await db.doc(`${L}/colaboradores/${id}`).set({ nome: `Nome ${id}`, turnoPadrao, ativo });
    await db.doc(`${L}/documentos/${id}`).set({ cpf });
  }
});

describe('conferirCpf', () => {
  it('diz só repetido ou não, para o dono, o gerente e o gerente de turno; vale também para quem foi desligado', async () => {
    for (const uid of ['dono', 'ger', 'gt']) {
      // toEqual: nenhum outro campo na resposta (nome, id ou CPF).
      expect(await perguntar(uid, DO_BRUNO)).toEqual({ repetido: true });
      expect(await perguntar(uid, DE_QUEM_SAIU)).toEqual({ repetido: true });
      expect(await perguntar(uid, LIVRE)).toEqual({ repetido: false });
      expect(await perguntar(uid, DA_ANA, 'ana')).toEqual({ repetido: false });
      expect(await perguntar(uid, DO_BRUNO, 'ana')).toEqual({ repetido: true });
    }
  });
  it('o gerente de turno não descobre de quem é o CPF informando uma pessoa de outro turno', async () => {
    await falha(perguntar('gt', DO_BRUNO, 'bruno'), 'permission-denied', 'é de outro');
    await falha(perguntar('gt', DO_BRUNO, 'ninguem'), 'permission-denied', 'é de outro');
    expect(await perguntar('ger', DO_BRUNO, 'bruno')).toEqual({ repetido: false });
  });
  it('a própria pessoa e mais outra com o mesmo CPF: repetido', async () => {
    await db.doc(`${L}/documentos/bruno`).set({ cpf: DA_ANA });
    expect(await perguntar('ger', DA_ANA, 'ana')).toEqual({ repetido: true });
  });
  it('a conta é por loja; aceita com pontos; recusa CPF inválido', async () => {
    expect(await perguntar('ger2', DA_ANA, undefined, 'l2')).toEqual({ repetido: false });
    expect(await perguntar('ger', `${DA_ANA.slice(0, 3)}.${DA_ANA.slice(3, 6)}.${DA_ANA.slice(6, 9)}-${DA_ANA.slice(9)}`)).toEqual({ repetido: true });
    for (const cpf of ['11111111111', '123', '', 5]) await falha(perguntar('ger', cpf), 'invalid-argument');
  });
  describe('limite por dia', () => {
    const consultas = (uid: string) => db.doc(`orgs/E/consultasCpf/${uid}`);
    const hoje = hojeNoFuso(ctx('gt').agora);
    it('conta uma por pergunta respondida, e guarda só o dia e quantas', async () => {
      await perguntar('gt', DO_BRUNO);
      await perguntar('gt', LIVRE);
      await falha(perguntar('gt', '123'), 'invalid-argument');
      await falha(perguntar('gt', DO_BRUNO, 'bruno'), 'permission-denied');
      await falha(perguntar('sup', LIVRE), 'permission-denied');
      expect((await consultas('gt').get()).data()).toEqual({ dia: hoje, quantos: 2 });
      expect((await consultas('sup').get()).exists).toBe(false);
    });
    it('a de número 100 responde; a seguinte é recusada, com CPF repetido ou livre, e não atrapalha outra pessoa', async () => {
      await consultas('gt').set({ dia: hoje, quantos: CONSULTAS_DE_CPF_POR_DIA - 1 });
      expect(await perguntar('gt', DO_BRUNO)).toEqual({ repetido: true });
      for (const cpf of [DO_BRUNO, LIVRE]) await falha(perguntar('gt', cpf), 'resource-exhausted', 'Você já conferiu 100 CPFs hoje. Tente de novo amanhã.');
      expect((await consultas('gt').get()).data()).toEqual({ dia: hoje, quantos: CONSULTAS_DE_CPF_POR_DIA });
      expect(await perguntar('ger', LIVRE)).toEqual({ repetido: false });
    });
    it('no dia seguinte, a conta recomeça', async () => {
      await consultas('gt').set({ dia: '2020-01-01', quantos: CONSULTAS_DE_CPF_POR_DIA });
      expect(await perguntar('gt', LIVRE)).toEqual({ repetido: false });
      expect((await consultas('gt').get()).data()).toEqual({ dia: hoje, quantos: 1 });
    });
    it('perguntas ao mesmo tempo não passam do limite', async () => {
      await consultas('gt').set({ dia: hoje, quantos: CONSULTAS_DE_CPF_POR_DIA - 2 });
      const r = await Promise.allSettled(Array.from({ length: 5 }, () => perguntar('gt', LIVRE)));
      expect(r.filter(x => x.status === 'fulfilled')).toHaveLength(2);
      expect((await consultas('gt').get()).data()).toEqual({ dia: hoje, quantos: CONSULTAS_DE_CPF_POR_DIA });
    });
  });
  it('supervisor, leitura, gerente de outra loja e quem não é da empresa não perguntam', async () => {
    for (const uid of ['sup', 'leit', 'ger2', 'ninguem']) await falha(perguntar(uid, DA_ANA), 'permission-denied');
  });
});
