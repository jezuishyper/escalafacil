// Auditoria antes do prod, frente 2 (gravações x regras): testes das funções nos emuladores.
// Relatório: docs/auditoria-pre-prod/relatorio.md, seção "Frente 2 – Gravações".
//
// Os testes "ACHADO" reproduzem um problema: passam HOJE, mostrando o comportamento que não deveria
// existir. Quando a correção entrar, eles devem ser invertidos. Os documentos que o navegador grava
// entram aqui pelo Admin SDK; que as regras os aceitam está provado em
// tests/regras/auditoria-gravacoes.test.ts (mesmo número de achado).
import type { Publicacao, Semana } from '@escalafacil/tipos';
import { beforeEach, describe, expect, it } from 'vitest';
import { MOTIVO_DESLIGADA, aoDesligarColaborador, aprovarCobertura, pedirCobertura } from '../src/coberturas.js';
import { criarEmpresa } from '../src/empresa.js';
import { criarLoja } from '../src/lojas.js';
import { modeloDaEscala } from '../src/modelos/modelo.js';
import { publicarSemana } from '../src/publicar.js';
import { AGORA, F, T, aceitar, ctx, ctxAdmin, db, falha, limpar, usuario } from './ambiente.js';

const SEMANA = '2027-01-04'; // segunda; sem feriado
const lojaDados = (nome: string) => ({ nome, cidade: 'Campinas', cidadeId: 'campinas', uf: 'SP', segmento: 'comercio' });
const pessoa = (nome: string) => ({ nome, funcao: 'Caixa', setor: 'geral', turnoPadrao: 'manha', sexo: 'F', consentimentoWhatsApp: false, ativo: true, historicoLojas: [] });

let org = '';
let loja1 = '';
let loja2 = '';

/**
 * Empresa no modo compartilhada, loja1 e loja2 no mesmo grupo. Turno de 6 h de trabalho (08:00 às 15:00,
 * 1 h de pausa): 6 dias dão 36 h, abaixo do limite semanal, e só a regra das 2 folgas recusa a semana.
 */
async function montarEmpresa(): Promise<void> {
  await limpar();
  await usuario('dono');
  ({ org, lojaId: loja1 } = await criarEmpresa(ctxAdmin(), {
    nome: 'Mercado Bom', cnpjRaiz: '12345678', loja: lojaDados('Centro'), dono: { email: 'dono@teste.com', nome: 'dono' },
  }));
  await aceitar('dono', org);
  ({ lojaId: loja2 } = await criarLoja(ctx('dono'), { org, loja: lojaDados('Bairro') }));
  const membros = { sup: ['supervisor', [loja1, loja2]], g1: ['gerente', [loja1]], g2: ['gerente', [loja2]] } as const;
  for (const [uid, [papel, lojas]] of Object.entries(membros)) {
    await db.doc(`orgs/${org}/members/${uid}`).set({ uid, nome: uid, email: `${uid}@teste.com`, papel, lojas: [...lojas], ativo: true });
  }
  for (const loja of [loja1, loja2]) {
    await db.doc(`orgs/${org}/lojas/${loja}/config/atual`).update({
      turnos: [{ id: 'manha', nome: 'Manhã', codigo: 'M', inicio: '08:00', fim: '15:00', pausaMin: 60 }], modo: 'unico',
    });
  }
  await db.doc(`orgs/${org}/lojas/${loja1}/colaboradores/ana`).set(pessoa('Ana Souza'));
  await db.doc(`orgs/${org}/lojas/${loja2}/colaboradores/bia`).set(pessoa('Bia Lima'));
  await db.doc(`orgs/${org}`).update({ modoEquipe: 'compartilhada' });
  await db.doc(`orgs/${org}/grupos/g`).set({ nome: 'Campinas', lojas: [loja1, loja2] });
}

async function rascunho(loja: string, linhas: Record<string, unknown[]>): Promise<void> {
  await db.doc(`orgs/${org}/lojas/${loja}/semanas/${SEMANA}`).set({ status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' });
  for (const [id, dias] of Object.entries(linhas)) {
    await db.doc(`orgs/${org}/lojas/${loja}/semanas/${SEMANA}/linhas/${id}`).set({ dias, ausencias: [], versao: 1, atualizadoPor: 'g1' });
  }
}

const publicar = (loja: string, uid = 'g1') => publicarSemana(ctx(uid), { org, loja, semana: SEMANA });
const lerPublicacao = async (loja: string, id: string) => (await db.doc(`orgs/${org}/lojas/${loja}/publicacoes/${id}`).get()).data() as Publicacao;
const linhaDoPdf = (p: Publicacao, id: string) => modeloDaEscala(p).grupos.flatMap(g => g.linhas).find(l => l.id === id);
const SEIS_DIAS = [T(), T(), T(), T(), T(), T(), F];

describe('CORRIGIDO 2.1: o servidor não acredita na marca de férias que vem na linha da semana', () => {
  beforeEach(montarEmpresa);

  it('6 dias de turno com o sábado marcado "ferias: true" continuam recusados: a marca sai e a folga falta', async () => {
    // As regras já recusam a marca (tests/regras/auditoria-gravacoes.test.ts, CORRIGIDO 2.1); aqui a linha
    // entra como uma linha antiga gravada antes da correção, pelo Admin SDK.
    await rascunho(loja1, { ana: [T(), T(), T(), T(), T(), { ...T(), ferias: true }, F] });
    expect((await db.collection(`orgs/${org}/lojas/${loja1}/ferias`).get()).empty).toBe(true);
    const recusa = await falha(publicar(loja1), 'failed-precondition', 'problema');
    expect(JSON.stringify(recusa.details)).toContain('folga');
    const s = (await db.doc(`orgs/${org}/lojas/${loja1}/semanas/${SEMANA}`).get()).data() as Semana;
    expect(s.status).toBe('rascunho');
    expect(s.retrato).toBeUndefined();
  });

  it('a ausência marcada como férias, sem férias na caixa, sai na publicação e no PDF como ausência, não como "Férias"', async () => {
    // Ausência conta como dia escalado (não é folga): 4 turnos + a ausência + 2 folgas fecham a 5x2.
    await rascunho(loja1, { ana: [T(), T(), T(), T(), { tipo: 'AUSENCIA', turnoId: '', ferias: true }, F, F] });
    const { publicacaoId } = await publicar(loja1);
    const p = await lerPublicacao(loja1, publicacaoId);
    expect(p.linhas.ana?.[4]).toEqual({ tipo: 'AUSENCIA', turnoId: '' });
    expect(p.config?.ferias).toEqual({});
    expect(linhaDoPdf(p, 'ana')?.celulas[4]?.principal).not.toBe('Férias');
  });

  it('(OK: férias de verdade, marcadas pela caixa Férias, continuam saindo como "Férias" no PDF)', async () => {
    await rascunho(loja1, { ana: SEIS_DIAS });
    await db.collection(`orgs/${org}/lojas/${loja1}/ferias`).add({ colaboradorId: 'ana', inicio: '2027-01-09', fim: '2027-01-09', criadaPor: 'g1' });
    const { publicacaoId } = await publicar(loja1);
    const p = await lerPublicacao(loja1, publicacaoId);
    expect(p.linhas.ana?.[5]).toMatchObject({ tipo: 'AUSENCIA', ferias: true });
    expect(p.config?.ferias).toEqual({ ana: [5] });
    expect(linhaDoPdf(p, 'ana')?.celulas[5]?.principal).toBe('Férias');
    expect(linhaDoPdf(p, 'ana')?.total).toBe('30h');
  });
});

describe('CORRIGIDO 2.2: a publicação leva só as linhas que o motor conferiu', () => {
  beforeEach(montarEmpresa);
  const CINCO_DIAS = [T(), T(), T(), T(), T(), F, F];
  const semanaGravada = async () => (await db.doc(`orgs/${org}/lojas/${loja1}/semanas/${SEMANA}`).get()).data() as Semana;

  it('desligar e publicar: a linha de 6 dias de quem foi desligado recusa a publicação, com o nome da pessoa', async () => {
    await rascunho(loja1, { ana: SEIS_DIAS });
    await falha(publicar(loja1), 'failed-precondition', 'problema');

    // Botão Desligar da Equipe (ativo: false; tests/regras/app-edicoes.test.ts mostra que o app grava assim).
    await db.doc(`orgs/${org}/lojas/${loja1}/colaboradores/ana`).update({ ativo: false });
    const recusa = await falha(publicar(loja1), 'failed-precondition', 'Não dá para publicar: Ana Souza não está na equipe');
    expect(recusa.details).toEqual({ foraDaEquipe: [{ colaboradorId: 'ana', nome: 'Ana Souza' }] });
    expect((await semanaGravada()).status).toBe('rascunho');
    expect((await db.collection(`orgs/${org}/lojas/${loja1}/publicacoes`).get()).empty).toBe(true);
  });

  it('a linha de um id sem cadastro recusa a publicação, com o id na mensagem', async () => {
    await db.doc(`orgs/${org}/lojas/${loja1}/colaboradores/bia`).set(pessoa('Bia Lima'));
    await rascunho(loja1, { bia: CINCO_DIAS, fantasma: [T(), T(), T(), T(), T(), T(), T()] });
    await falha(publicar(loja1), 'failed-precondition', 'a linha "fantasma" (sem cadastro) não está na equipe');
    expect((await semanaGravada()).status).toBe('rascunho');
  });

  it('várias pessoas fora: a mensagem diz todas', async () => {
    await db.doc(`orgs/${org}/lojas/${loja1}/colaboradores/bia`).set({ ...pessoa('Bia Lima'), ativo: false });
    await rascunho(loja1, { ana: CINCO_DIAS, bia: CINCO_DIAS, fantasma: CINCO_DIAS });
    await falha(publicar(loja1), 'failed-precondition', 'Bia Lima e a linha "fantasma" (sem cadastro) não estão na equipe e ainda têm dias');
  });

  it('a linha só de folgas de quem foi desligado não recusa e fica fora da publicação, da folha e do PDF', async () => {
    await db.doc(`orgs/${org}/lojas/${loja1}/colaboradores/bia`).set({ ...pessoa('Bia Lima'), ativo: false });
    await rascunho(loja1, { ana: CINCO_DIAS, bia: [F, F, F, F, F, F, F] });
    const { publicacaoId } = await publicar(loja1);
    const p = await lerPublicacao(loja1, publicacaoId);
    expect(Object.keys(p.linhas)).toEqual(['ana']);
    expect(Object.keys(p.folha?.pessoas ?? {})).toEqual(['ana']);
    expect(linhaDoPdf(p, 'bia')).toBeUndefined();
    expect(linhaDoPdf(p, 'ana')?.total).toBe('30h');
  });

  it('só linhas de quem foi desligado, todas de folga: a semana conta como vazia', async () => {
    await db.doc(`orgs/${org}/lojas/${loja1}/colaboradores/ana`).update({ ativo: false });
    await rascunho(loja1, { ana: [F, F, F, F, F, F, F] });
    await falha(publicar(loja1), 'failed-precondition', 'A semana está vazia');
  });
});

describe('ACHADO 2.3: o pacote de regras que o servidor usa vem da configuração que o navegador grava', () => {
  beforeEach(montarEmpresa);

  it('o supervisor troca pacoteRegras e a loja deixa de publicar', async () => {
    await rascunho(loja1, { ana: [T(), T(), T(), T(), T(), F, F] });
    await db.doc(`orgs/${org}/lojas/${loja1}/config/atual`).update({ pacoteRegras: 'qualquer-um' });
    await falha(publicar(loja1), 'failed-precondition', 'O pacote de regras "qualquer-um" não foi encontrado.');
  });
});

describe('CORRIGIDO 2.4: desligar cancela as coberturas da pessoa de hoje em diante', () => {
  beforeEach(montarEmpresa);
  /** O que o gatilho cancelarCoberturasDeQuemSaiu faz quando o cadastro muda (aqui chamado direto, sem o emulador de functions). */
  async function desligar(colab: string, agora = AGORA): Promise<string[]> {
    const ref = db.doc(`orgs/${org}/lojas/${loja1}/colaboradores/${colab}`);
    const antes = (await ref.get()).data();
    await ref.update({ ativo: false });
    return aoDesligarColaborador(db, org, loja1, colab, antes, (await ref.get()).data(), agora);
  }

  it('a cobertura aprovada é cancelada com motivo, sai da jornada e do "quem vem cobrir" do PDF da outra loja', async () => {
    await rascunho(loja1, { ana: [T(), T(), T(), T(), F, F, F] });
    const { id } = await pedirCobertura(ctx('g2'), { org, lojaBase: loja1, lojaDestino: loja2, colaboradorId: 'ana', turnoId: 'manha', setor: 'geral', dia: '2027-01-09' });
    await aprovarCobertura(ctx('sup'), { org, id });
    // Antes: a cobertura continuava "aprovada", a jornada com as horas dela e o PDF da loja2 prometia a Ana.
    expect(await desligar('ana')).toEqual([id]);
    expect((await db.doc(`orgs/${org}/coberturas/${id}`).get()).data()).toMatchObject({ status: 'cancelada', motivo: MOTIVO_DESLIGADA, canceladaPor: 'sistema' });
    expect((await db.doc(`orgs/${org}/jornadas/${loja1}_ana_${SEMANA}`).get()).exists).toBe(false);
    const registros = (await db.collection(`orgs/${org}/auditoria`).get()).docs.map(d => d.data()).filter(r => String(r.oQue).includes(MOTIVO_DESLIGADA));
    expect(registros.map(r => r.lojaId).sort()).toEqual([loja1, loja2].sort());

    await rascunho(loja2, { bia: [T(), T(), T(), T(), T(), F, F] });
    const { publicacaoId } = await publicar(loja2, 'g2');
    const p = await lerPublicacao(loja2, publicacaoId);
    expect(p.folha?.quemVem ?? []).toEqual([]);
    expect(modeloDaEscala(p).quemVem).toEqual([]);
  });

  it('o pedido em aberto também é cancelado; quem só mudou de cadastro (sem desligar) não perde nada', async () => {
    await rascunho(loja1, { ana: [T(), T(), T(), T(), F, F, F] });
    const { id } = await pedirCobertura(ctx('g2'), { org, lojaBase: loja1, lojaDestino: loja2, colaboradorId: 'ana', turnoId: 'manha', setor: 'geral', dia: '2027-01-09' });
    const ref = db.doc(`orgs/${org}/lojas/${loja1}/colaboradores/ana`);
    const antes = (await ref.get()).data();
    await ref.update({ funcao: 'Fiscal' });
    expect(await aoDesligarColaborador(db, org, loja1, 'ana', antes, (await ref.get()).data(), AGORA)).toEqual([]);
    expect((await db.doc(`orgs/${org}/coberturas/${id}`).get()).get('status')).toBe('pedida');
    expect(await desligar('ana')).toEqual([id]);
    expect((await db.doc(`orgs/${org}/coberturas/${id}`).get()).get('status')).toBe('cancelada');
  });

  it('cobertura de um dia que já passou fica como está: as horas trabalhadas ficam registradas', async () => {
    await rascunho(loja1, { ana: [T(), T(), T(), T(), F, F, F] });
    const { id } = await pedirCobertura(ctx('g2'), { org, lojaBase: loja1, lojaDestino: loja2, colaboradorId: 'ana', turnoId: 'manha', setor: 'geral', dia: '2027-01-09' });
    await aprovarCobertura(ctx('sup'), { org, id });
    expect(await desligar('ana', new Date('2027-01-10T15:00:00Z'))).toEqual([]);
    expect((await db.doc(`orgs/${org}/coberturas/${id}`).get()).get('status')).toBe('aprovada');
  });

  it('(OK: o pedido ainda não aprovado de quem foi desligado não é aprovado)', async () => {
    await rascunho(loja1, { ana: [T(), T(), T(), T(), F, F, F] });
    const { id } = await pedirCobertura(ctx('g2'), { org, lojaBase: loja1, lojaDestino: loja2, colaboradorId: 'ana', turnoId: 'manha', setor: 'geral', dia: '2027-01-09' });
    await db.doc(`orgs/${org}/lojas/${loja1}/colaboradores/ana`).update({ ativo: false });
    await falha(aprovarCobertura(ctx('sup'), { org, id }), 'not-found', 'Pessoa não encontrada');
  });
});

describe('CORRIGIDO 2.5: com o grupo apagado, o pedido antigo não é aprovado', () => {
  beforeEach(montarEmpresa);

  it('com o grupo apagado, um pedido novo é recusado e o antigo também não é aprovado (só recusado ou cancelado)', async () => {
    await rascunho(loja1, { ana: [T(), T(), T(), T(), F, F, F] });
    const pedido = { org, lojaBase: loja1, lojaDestino: loja2, colaboradorId: 'ana', turnoId: 'manha', setor: 'geral', dia: '2027-01-09' };
    const { id } = await pedirCobertura(ctx('g2'), pedido);
    await db.doc(`orgs/${org}/grupos/g`).delete(); // o dono apaga pelo app (apps/web/src/dados/empresas.ts:47)
    await falha(pedirCobertura(ctx('g2'), { ...pedido, dia: '2027-01-08' }), 'failed-precondition', 'não está disponível');
    // Antes: o pedido antigo era aprovado entre lojas que já não dividem a equipe.
    await falha(aprovarCobertura(ctx('sup'), { org, id }), 'failed-precondition', 'não estão mais no mesmo grupo');
    expect((await db.doc(`orgs/${org}/coberturas/${id}`).get()).get('status')).toBe('pedida');
    // Recusar continua possível.
    expect(await aprovarCobertura(ctx('sup'), { org, id, aprovar: false, motivo: 'O grupo foi desfeito.' })).toEqual({ status: 'recusada' });
  });
});
