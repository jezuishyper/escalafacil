// PDFs no servidor (emuladores de Auth, Firestore e Storage): gerados da publicação, substituídos
// ao republicar, e nunca de rascunho nem de loja suspensa.
import { beforeEach, describe, expect, it } from 'vitest';
import type { Publicacao } from '@escalafacil/tipos';
import { digitosVerificadoresCpf } from '@escalafacil/motor';
import { criarEmpresa } from '../src/empresa.js';
import { aoPublicar, gerarPdfDaSemana, gerarPdfsDaPublicacao } from '../src/pdf.js';
import { publicarSemana, reabrirSemana } from '../src/publicar.js';
import { F, T, aceitar, balde, ctx, ctxAdmin, db, falha, limpar, usuario } from './ambiente.js';

/** CPF válido só para teste: dígitos calculados na hora (nenhum CPF válido escrito no código). */
const CPF = `100200300${digitosVerificadoresCpf('100200300')}`;

const SEMANA = '2027-01-04';
let org = '';
let loja = '';

beforeEach(async () => {
  await limpar();
  await usuario('dono');
  ({ org, lojaId: loja } = await criarEmpresa(ctxAdmin(), {
    nome: 'Mercado Bom', cnpjRaiz: '12.345.678', loja: { nome: 'Centro', cidade: 'Campinas', cidadeId: 'campinas', uf: 'SP', segmento: 'comercio' },
    dono: { email: 'dono@teste.com', nome: 'Dona Maria' },
  }));
  await aceitar('dono', org);
  await db.doc(`orgs/${org}/members/g1`).set({ uid: 'g1', nome: 'Gerente Um', email: 'g1@teste.com', papel: 'gerente', lojas: [loja], ativo: true });
  await db.doc(`orgs/${org}/lojas/${loja}/config/atual`).update({
    turnos: [{ id: 'manha', nome: 'Manhã', codigo: 'M', inicio: '07:00', fim: '15:20', pausaMin: 60 }], modo: 'unico',
  });
  for (const [id, nome] of [['ana', 'Ana Souza'], ['bruno', 'Bruno Lima']]) {
    await db.doc(`orgs/${org}/lojas/${loja}/colaboradores/${id}`).set({
      nome, funcao: 'Caixa', setor: 'geral', turnoPadrao: 'manha', sexo: 'F', consentimentoWhatsApp: true, ativo: true, historicoLojas: [],
    });
    await db.doc(`orgs/${org}/lojas/${loja}/documentos/${id}`).set({ cpf: CPF, telefone: '81999990000' });
  }
  await db.doc(`orgs/${org}/lojas/${loja}/semanas/${SEMANA}`).set({ status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' });
  for (const id of ['ana', 'bruno']) {
    await db.doc(`orgs/${org}/lojas/${loja}/semanas/${SEMANA}/linhas/${id}`).set({
      dias: [T(), T(), T(), T(), T(), F, F], ausencias: [], versao: 1, atualizadoPor: 'g1',
    });
  }
});

const publicacao = async (id: string) => (await db.doc(`orgs/${org}/lojas/${loja}/publicacoes/${id}`).get()).data() as Publicacao;
const existe = async (caminho: string) => (await balde.file(caminho).exists())[0];

describe('PDF gerado no servidor a partir da semana publicada', () => {
  it('publicar congela nomes, regra e quem publicou; o gatilho gera o PDF da loja e o de cada pessoa', async () => {
    const { publicacaoId } = await publicarSemana(ctx('g1'), { org, loja, semana: SEMANA });
    const p = await publicacao(publicacaoId);
    expect(p.folha?.pessoas).toEqual({ ana: { nome: 'Ana Souza', funcao: 'Caixa', setor: 'geral' }, bruno: { nome: 'Bruno Lima', funcao: 'Caixa', setor: 'geral' } });
    expect(p.folha?.publicadaPorNome).toBe('Gerente Um');
    expect(p.folha?.regra).toMatchObject({ limiteSemanalMin: 2520, limiteDiarioMin: 504 });
    expect(JSON.stringify(p)).not.toMatch(new RegExp(`81999990000|${CPF}`));

    await aoPublicar(db, balde, org, loja, publicacaoId);
    const { pdf } = await publicacao(publicacaoId);
    const pasta = `orgs/${org}/lojas/${loja}/pdf/${SEMANA}/v1`;
    expect(pdf).toMatchObject({ status: 'pronto', loja: `${pasta}/loja.pdf`, pessoas: { ana: `${pasta}/pessoas/ana.pdf`, bruno: `${pasta}/pessoas/bruno.pdf` } });
    expect(pdf?.substituidaPor).toBeUndefined();
    for (const c of [`${pasta}/loja.pdf`, `${pasta}/pessoas/ana.pdf`]) expect(await existe(c)).toBe(true);
    const [bytes] = await balde.file(`${pasta}/loja.pdf`).download();
    expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('mudar o cadastro depois de publicar não muda o PDF: ele sai da publicação', async () => {
    const { publicacaoId } = await publicarSemana(ctx('g1'), { org, loja, semana: SEMANA });
    await db.doc(`orgs/${org}/lojas/${loja}/colaboradores/ana`).update({ nome: 'Outro Nome' });
    await aoPublicar(db, balde, org, loja, publicacaoId);
    expect((await publicacao(publicacaoId)).folha?.pessoas.ana?.nome).toBe('Ana Souza');
  });

  it('republicar gera a versão 2, e o PDF da versão 1 passa a dizer "substituída"', async () => {
    const v1 = (await publicarSemana(ctx('g1'), { org, loja, semana: SEMANA })).publicacaoId;
    await aoPublicar(db, balde, org, loja, v1);
    await reabrirSemana(ctx('g1'), { org, loja, semana: SEMANA, motivo: 'Troca de folga' });
    const v2 = (await publicarSemana(ctx('g1'), { org, loja, semana: SEMANA })).publicacaoId;
    await aoPublicar(db, balde, org, loja, v2);
    expect((await publicacao(v1)).pdf).toMatchObject({ status: 'pronto', substituidaPor: 2 });
    expect((await publicacao(v2)).pdf?.substituidaPor).toBeUndefined();
    expect(await existe(`orgs/${org}/lojas/${loja}/pdf/${SEMANA}/v2/loja.pdf`)).toBe(true);
    expect(await existe(`orgs/${org}/lojas/${loja}/pdf/${SEMANA}/v1/loja.pdf`)).toBe(true);
  });

  for (const status of ['suspensa', 'cancelada'] as const) {
    it(`loja ${status} não gera PDF`, async () => {
      const { publicacaoId } = await publicarSemana(ctx('g1'), { org, loja, semana: SEMANA });
      await db.doc(`orgs/${org}/lojas/${loja}`).update({ 'assinatura.status': status });
      const estado = await gerarPdfsDaPublicacao(db, balde, org, loja, publicacaoId);
      expect(estado).toMatchObject({ status: 'bloqueado', mensagem: `A assinatura da loja está ${status}: o PDF não é gerado.` });
      expect(await existe(`orgs/${org}/lojas/${loja}/pdf/${SEMANA}/v1/loja.pdf`)).toBe(false);
      await falha(gerarPdfDaSemana(ctx('g1'), { org, loja, semana: SEMANA }, balde), 'failed-precondition', status);
    });
  }

  it('semana em rascunho não gera PDF', async () => {
    await falha(gerarPdfDaSemana(ctx('g1'), { org, loja, semana: SEMANA }, balde), 'failed-precondition', 'rascunho');
    expect(await existe(`orgs/${org}/lojas/${loja}/pdf/${SEMANA}/v1/loja.pdf`)).toBe(false);
  });

  it('gerar de novo: só quem gere a loja', async () => {
    await publicarSemana(ctx('g1'), { org, loja, semana: SEMANA });
    await db.doc(`orgs/${org}/members/leit`).set({ uid: 'leit', nome: 'Leitura', email: 'l@teste.com', papel: 'leitura', lojas: [loja], ativo: true });
    await falha(gerarPdfDaSemana(ctx('leit'), { org, loja, semana: SEMANA }, balde), 'permission-denied');
    expect(await gerarPdfDaSemana(ctx('g1'), { org, loja, semana: SEMANA }, balde)).toEqual({ status: 'pronto' });
  });
});
