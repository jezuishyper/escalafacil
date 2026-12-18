// Auditoria antes do prod, frente 1 (isolamento): testes das funções nos emuladores.
// Relatório: docs/auditoria-pre-prod/relatorio.md, seção "Frente 1 – Isolamento".
//
// Os testes "ACHADO" reproduzem um problema: passam HOJE, mostrando o comportamento que não deveria
// existir. Quando a correção entrar, eles devem ser invertidos.
import { beforeEach, describe, expect, it } from 'vitest';
import { aprovarCobertura, cancelarCobertura, disponiveisParaCobrir, horasEmOutrasLojas, pedirCobertura } from '../src/coberturas.js';
import { criarEmpresa } from '../src/empresa.js';
import { assinarLink, linkDoPdf, responderLink, tokenDoCaminho } from '../src/links.js';
import { criarLoja } from '../src/lojas.js';
import { alterarAcesso, convidarMembro } from '../src/membros.js';
import { aoPublicar } from '../src/pdf.js';
import { publicarSemana } from '../src/publicar.js';
import { AGORA, F, T, aceitar, balde, ctx, ctxAdmin, db, falha, limpar, usuario } from './ambiente.js';

const SEMANA = '2027-01-04'; // segunda; sem feriado
const lojaDados = (nome: string) => ({ nome, cidade: 'Campinas', cidadeId: 'campinas', uf: 'SP', segmento: 'comercio' });
const CHAVE = 'chave-de-teste-dos-links';

let org = '';
let loja1 = '';
let loja2 = '';

/** Empresa no modo compartilhada, loja1 e loja2 no mesmo grupo. Uma pessoa "ana" em cada loja: são pessoas diferentes com o mesmo id. */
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
  for (const [loja, nome] of [[loja1, 'Ana Souza'], [loja2, 'Ana Pereira']] as const) {
    await db.doc(`orgs/${org}/lojas/${loja}/config/atual`).update({
      turnos: [{ id: 'manha', nome: 'Manhã', codigo: 'M', inicio: '07:00', fim: '15:20', pausaMin: 60 }], modo: 'unico',
    });
    await db.doc(`orgs/${org}/lojas/${loja}/colaboradores/ana`).set({
      nome, funcao: loja === loja1 ? 'Caixa' : 'Repositora', setor: 'geral', turnoPadrao: 'manha', sexo: 'F', consentimentoWhatsApp: false, ativo: true, historicoLojas: [],
    });
  }
  await db.doc(`orgs/${org}`).update({ modoEquipe: 'compartilhada' });
  await db.doc(`orgs/${org}/grupos/g`).set({ nome: 'Campinas', lojas: [loja1, loja2] });
}

async function rascunho(loja: string, linhas: Record<string, unknown[]>): Promise<void> {
  await db.doc(`orgs/${org}/lojas/${loja}/semanas/${SEMANA}`).set({ status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' });
  for (const [id, dias] of Object.entries(linhas)) {
    await db.doc(`orgs/${org}/lojas/${loja}/semanas/${SEMANA}/linhas/${id}`).set({ dias, ausencias: [], versao: 1, atualizadoPor: 'g1' });
  }
}

describe('CORRIGIDO 1.1: quem pede cobertura vê só nome, função e o dia de quem pode vir, e as respostas não contam mais nada', () => {
  beforeEach(montarEmpresa);
  const pedido = (colaboradorId: string, dia = '2027-01-09') =>
    ({ org, lojaBase: loja1, lojaDestino: loja2, colaboradorId, turnoId: 'manha', setor: 'geral', dia });
  const INDISPONIVEL = 'não está disponível';

  it('gerente só da loja2 chama uma pessoa da loja1 pelo id e recebe nome e função dela na cobertura', async () => {
    // g2 não tem a loja1 na lista: pelas regras não lê a equipe dela. A tela também não oferece ninguém da loja1
    // para ele (apps/web/src/telas/coberturas.ts:45-46, só lojas que a pessoa vê). O servidor aceita.
    const { id } = await pedirCobertura(ctx('g2'), pedido('ana'));
    const c = (await db.doc(`orgs/${org}/coberturas/${id}`).get()).data();
    // E g2 lê esta cobertura pelas regras (lojaDestino está na lista dele): tests/regras/regras.test.ts, bloco 9b.
    expect(c).toMatchObject({ lojaBase: loja1, lojaDestino: loja2, colaboradorId: 'ana', nome: 'Ana Souza', funcao: 'Caixa', pedidaPor: 'g2' });
  });

  it('id que não existe, pessoa desligada, de férias ou de loja fora do grupo: a mesma resposta, com o mesmo código', async () => {
    // Antes: "Pessoa não encontrada na loja dela" (not-found) e "de férias" (failed-precondition) contavam quem existe e quem está de férias.
    const respostas: string[] = [];
    const guardar = async (p: Promise<unknown>) => { try { await p; respostas.push('aceito'); } catch (e) { respostas.push(`${(e as { code?: string }).code} ${(e as Error).message}`); } };
    await guardar(pedirCobertura(ctx('g2'), pedido('p001')));
    await db.doc(`orgs/${org}/lojas/${loja1}/colaboradores/bia`).set({ nome: 'Bia', funcao: 'Caixa', setor: 'geral', turnoPadrao: 'manha', sexo: 'F', consentimentoWhatsApp: false, ativo: false, historicoLojas: [] });
    await guardar(pedirCobertura(ctx('g2'), pedido('bia')));
    await db.doc(`orgs/${org}/lojas/${loja1}/ferias/f1`).set({ colaboradorId: 'ana', inicio: '2027-01-05', fim: '2027-01-15', criadaPor: 'g1' });
    await guardar(pedirCobertura(ctx('g2'), pedido('ana')));
    await guardar(pedirCobertura(ctx('g2'), { ...pedido('ana'), lojaBase: 'loja-de-fora' }));
    expect(respostas).toHaveLength(4);
    expect(new Set(respostas).size).toBe(1);
    expect(respostas[0]).toMatch(/^failed-precondition /);
    expect(respostas[0]).toContain(INDISPONIVEL);
    expect(respostas[0]).not.toMatch(/férias|não encontrada|grupo/i);
  });

  it('a lista de quem pode vir traz, por loja do grupo, só nome, função e como a pessoa está no dia', async () => {
    await db.doc(`orgs/${org}/lojas/${loja1}/colaboradores/bia`).set({ nome: 'Bia Lima', funcao: 'Padeira', setor: 'geral', turnoPadrao: 'manha', sexo: 'F', consentimentoWhatsApp: false, ativo: true, historicoLojas: [] });
    await db.doc(`orgs/${org}/lojas/${loja1}/colaboradores/caio`).set({ nome: 'Caio', funcao: 'Caixa', setor: 'geral', turnoPadrao: 'manha', sexo: 'M', consentimentoWhatsApp: false, ativo: false, historicoLojas: [] });
    await db.doc(`orgs/${org}/lojas/${loja1}/colaboradores/duda`).set({ nome: 'Duda', funcao: 'Caixa', setor: 'geral', turnoPadrao: 'manha', sexo: 'F', consentimentoWhatsApp: false, ativo: true, historicoLojas: [] });
    await db.doc(`orgs/${org}/lojas/${loja1}/documentos/bia`).set({ cpf: '', telefone: '81999990000' });
    await db.doc(`orgs/${org}/lojas/${loja1}/ferias/f1`).set({ colaboradorId: 'duda', inicio: '2027-01-08', fim: '2027-01-20', criadaPor: 'g1' });
    // Sábado (dia 5): Ana trabalha na loja1, Bia está de folga.
    await rascunho(loja1, { ana: [T(), T(), T(), T(), F, T(), F], bia: [T(), T(), T(), T(), T(), F, F] });
    const r = await disponiveisParaCobrir(ctx('g2'), { org, lojaDestino: loja2, dia: '2027-01-09' });
    // Caio (desligado) e Duda (de férias) não aparecem; ninguém da própria loja2.
    expect(r).toEqual({ lojas: [{ id: loja1, nome: 'Centro', pessoas: [
      { colaboradorId: 'ana', nome: 'Ana Souza', funcao: 'Caixa', noDia: 'Trabalha das 07:00 às 15:20 na loja dela' },
      { colaboradorId: 'bia', nome: 'Bia Lima', funcao: 'Padeira', noDia: 'De folga neste dia' },
    ] }] });
    expect(JSON.stringify(r)).not.toMatch(/81999990000|sexo|ferias|historico/);
  });

  it('a lista pede papel na loja de destino, não abre loja fora do grupo e fica vazia no modo independentes', async () => {
    await falha(disponiveisParaCobrir(ctx('g1'), { org, lojaDestino: loja2, dia: '2027-01-09' }), 'permission-denied');
    await db.doc(`orgs/${org}/grupos/g`).set({ nome: 'Campinas', lojas: [loja2] });
    expect(await disponiveisParaCobrir(ctx('g2'), { org, lojaDestino: loja2, dia: '2027-01-09' })).toEqual({ lojas: [] });
    await db.doc(`orgs/${org}/grupos/g`).set({ nome: 'Campinas', lojas: [loja1, loja2] });
    await db.doc(`orgs/${org}`).update({ modoEquipe: 'independentes' });
    expect(await disponiveisParaCobrir(ctx('g2'), { org, lojaDestino: loja2, dia: '2027-01-09' })).toEqual({ lojas: [] });
  });
});

describe('CORRIGIDO 1.2: a jornada tem a loja base na chave ({lojaBase}_{colaborador}_{semana})', () => {
  beforeEach(montarEmpresa);
  const jornada = async (loja: string) => (await db.doc(`orgs/${org}/jornadas/${loja}_ana_${SEMANA}`).get()).data();

  it('duas pessoas de lojas diferentes com o mesmo id ficam em jornadas separadas, e a loja1 continua recusando a 6ª jornada', async () => {
    // Ana da loja1: segunda a quinta na loja1 e, aprovado, o sábado cobrindo a loja2 (5 dias na semana).
    await rascunho(loja1, { ana: [T(), T(), T(), T(), F, F, F] });
    const a = await pedirCobertura(ctx('g2'), { org, lojaBase: loja1, lojaDestino: loja2, colaboradorId: 'ana', turnoId: 'manha', setor: 'geral', dia: '2027-01-09' });
    await aprovarCobertura(ctx('sup'), { org, id: a.id });
    expect((await horasEmOutrasLojas(ctx('g1'), { org, loja: loja1, semana: SEMANA })).semanas[SEMANA]?.ana?.minutos).toBe(440);

    // Ana da loja2 (outra pessoa, mesmo id): segunda a quinta na loja2 e, aprovado, a sexta cobrindo a loja1.
    await rascunho(loja2, { ana: [T(), T(), T(), T(), F, F, F] });
    const b = await pedirCobertura(ctx('g1'), { org, lojaBase: loja2, lojaDestino: loja1, colaboradorId: 'ana', turnoId: 'manha', setor: 'geral', dia: '2027-01-08' });
    await aprovarCobertura(ctx('sup'), { org, id: b.id });

    // Um documento para cada pessoa, cada um com a loja base dela e só os dias dela.
    expect(await jornada(loja1)).toMatchObject({ colaboradorId: 'ana', lojaBase: loja1, minutosPorLoja: { [loja2]: 440 } });
    expect((await jornada(loja1))?.dias.map((d: { data: string }) => d.data)).toEqual(['2027-01-09']);
    expect(await jornada(loja2)).toMatchObject({ colaboradorId: 'ana', lojaBase: loja2, minutosPorLoja: { [loja1]: 440 } });
    expect((await jornada(loja2))?.dias.map((d: { data: string }) => d.data)).toEqual(['2027-01-08']);
    expect((await db.doc(`orgs/${org}/jornadas/ana_${SEMANA}`).get()).exists).toBe(false);
    // Cada loja vê só as horas da pessoa dela em outras lojas.
    expect((await horasEmOutrasLojas(ctx('g1'), { org, loja: loja1, semana: SEMANA })).semanas[SEMANA]?.ana?.minutos).toBe(440);
    expect((await horasEmOutrasLojas(ctx('g2'), { org, loja: loja2, semana: SEMANA })).semanas[SEMANA]?.ana?.minutos).toBe(440);
    // E o servidor continua recusando a 5ª jornada na loja1 (seriam 6 dias com o sábado na loja2).
    await db.doc(`orgs/${org}/lojas/${loja1}/semanas/${SEMANA}/linhas/ana`).update({ dias: [T(), T(), T(), T(), T(), F, F], versao: 2 });
    await falha(publicarSemana(ctx('g1'), { org, loja: loja1, semana: SEMANA }), 'failed-precondition', 'problema');
  });

  it('cancelar a cobertura de uma Ana não mexe na jornada da outra', async () => {
    await rascunho(loja1, { ana: [T(), T(), T(), T(), F, F, F] });
    await rascunho(loja2, { ana: [T(), T(), T(), T(), F, F, F] });
    const a = await pedirCobertura(ctx('g2'), { org, lojaBase: loja1, lojaDestino: loja2, colaboradorId: 'ana', turnoId: 'manha', setor: 'geral', dia: '2027-01-09' });
    const b = await pedirCobertura(ctx('g1'), { org, lojaBase: loja2, lojaDestino: loja1, colaboradorId: 'ana', turnoId: 'manha', setor: 'geral', dia: '2027-01-08' });
    await aprovarCobertura(ctx('sup'), { org, id: a.id });
    await aprovarCobertura(ctx('sup'), { org, id: b.id });
    await cancelarCobertura(ctx('sup'), { org, id: b.id, motivo: 'A loja1 não precisa mais' });
    expect(await jornada(loja2)).toBeUndefined();
    expect((await jornada(loja1))?.dias.map((d: { data: string }) => d.data)).toEqual(['2027-01-09']);
  });

  it('jornada torta (na chave da loja1, mas gravada como de outra loja): a aprovação recusa em vez de juntar as horas', async () => {
    await rascunho(loja1, { ana: [T(), T(), T(), T(), F, F, F] });
    await db.doc(`orgs/${org}/jornadas/${loja1}_ana_${SEMANA}`).set({
      colaboradorId: 'ana', lojaBase: loja2, semana: SEMANA, minutosPorLoja: { [loja1]: 440 },
      dias: [{ data: '2027-01-08', lojaId: loja1, inicio: '07:00', fim: '15:20', pausaMin: 60 }], atualizadoEm: AGORA,
    });
    const a = await pedirCobertura(ctx('g2'), { org, lojaBase: loja1, lojaDestino: loja2, colaboradorId: 'ana', turnoId: 'manha', setor: 'geral', dia: '2027-01-09' });
    await falha(aprovarCobertura(ctx('sup'), { org, id: a.id }), 'failed-precondition', 'não confere');
    expect((await db.doc(`orgs/${org}/coberturas/${a.id}`).get()).get('status')).toBe('pedida');
  });
});

describe('CORRIGIDO 1.4: o link do PDF para de abrir quando o acesso de quem pediu é cortado, e não mostra nada', () => {
  beforeEach(async () => {
    await montarEmpresa();
    await rascunho(loja1, { ana: [T(), T(), T(), T(), T(), F, F] });
    const { publicacaoId } = await publicarSemana(ctx('dono'), { org, loja: loja1, semana: SEMANA });
    await aoPublicar(db, balde, org, loja1, publicacaoId);
  });

  const depois = new Date(AGORA.getTime() + 20 * 60 * 60_000);

  it('gerente desligado: o link de 24 h que ele pediu para de abrir; o do dono continua', async () => {
    const { link } = await linkDoPdf(ctx('g1'), { org, loja: loja1, semana: SEMANA, para: 'whatsapp' }, CHAVE);
    const { link: doDono } = await linkDoPdf(ctx('dono'), { org, loja: loja1, semana: SEMANA, para: 'whatsapp' }, CHAVE);
    expect((await responderLink(CHAVE, balde, tokenDoCaminho(link), AGORA, db)).status).toBe(200);
    await alterarAcesso(ctx('dono'), { org, uid: 'g1', ativo: false });
    await falha(linkDoPdf(ctx('g1'), { org, loja: loja1, semana: SEMANA }, CHAVE), 'permission-denied');
    // Antes: 20 horas depois, o link ainda entregava o PDF da loja inteira.
    const r = await responderLink(CHAVE, balde, tokenDoCaminho(link), depois, db);
    expect(r.status).toBe(403);
    expect(r.corpo).toContain('não tem mais acesso');
    expect((await responderLink(CHAVE, balde, tokenDoCaminho(doDono), depois, db)).status).toBe(200);
  });

  it('gerente tirado da loja (continua na empresa, sem a loja na lista): o link dele também para', async () => {
    const { link } = await linkDoPdf(ctx('g1'), { org, loja: loja1, semana: SEMANA, para: 'whatsapp' }, CHAVE);
    await db.doc(`orgs/${org}/members/g1`).update({ lojas: [loja2] });
    expect((await responderLink(CHAVE, balde, tokenDoCaminho(link), depois, db)).status).toBe(403);
  });

  it('o link é opaco: não traz empresa, loja, semana, pessoa nem nome; o que ele abre fica em linksPdf, só no servidor', async () => {
    const { link } = await linkDoPdf(ctx('g1'), { org, loja: loja1, semana: SEMANA, colaboradorId: 'ana' }, CHAVE);
    const token = tokenDoCaminho(link);
    const lido = token.split('.').map(p => Buffer.from(p, 'base64url').toString('latin1')).join(' ') + token;
    for (const proibido of [org, loja1, SEMANA, 'ana', 'Ana', 'Escala']) expect(lido).not.toContain(proibido);
    const [, id] = token.split('.');
    expect((await db.doc(`linksPdf/${id ?? ''}`).get()).data()).toMatchObject({ org, loja: loja1, semana: SEMANA, colaboradorId: 'ana', pedidoPor: 'g1', nomeArquivo: 'Escala Ana Souza 04-01-2027 v1.pdf' });
  });

  it('link antigo (já enviado antes da correção) continua abrindo até vencer', async () => {
    const e = Math.floor(AGORA.getTime() / 1000) + 24 * 60 * 60;
    const antigo = assinarLink(CHAVE, { o: org, l: loja1, s: SEMANA, v: 1, n: 'Escala Centro 04-01-2027 v1.pdf', e });
    expect((await responderLink(CHAVE, balde, antigo, depois, db)).status).toBe(200);
    expect((await responderLink(CHAVE, balde, antigo, new Date(AGORA.getTime() + 25 * 60 * 60_000), db)).status).toBe(410);
  });
});

describe('CORRIGIDO 1.5: convidar não revela se o e-mail tem conta, e ninguém vira membro sem aceitar', () => {
  beforeEach(montarEmpresa);

  it('o dono da A convida o e-mail do dono de outra empresa e um e-mail novo: as respostas são iguais, e os dois ficam pendentes', async () => {
    await criarEmpresa(ctxAdmin(), { nome: 'Concorrente', loja: lojaDados('Outra'), dono: { email: 'dono.b@teste.com', nome: 'Dono B' } });
    const existente = await convidarMembro(ctx('dono'), { org, email: 'dono.b@teste.com', nome: 'Quem?', papel: 'leitura', lojas: [] });
    const novo = await convidarMembro(ctx('dono'), { org, email: 'ninguem@teste.com', nome: 'Novo', papel: 'leitura', lojas: [] });
    expect(Object.keys(existente).sort()).toEqual(Object.keys(novo).sort());
    expect(existente).toEqual({ uid: existente.uid, enviadoPara: 'dono.b@teste.com' });
    expect(novo).toEqual({ uid: novo.uid, enviadoPara: 'ninguem@teste.com' });
    // A conta da outra empresa não vira membro ativo da A: fica como convite, até ela aceitar (ou recusar).
    for (const uid of [existente.uid, novo.uid]) {
      expect((await db.doc(`orgs/${org}/members/${uid}`).get()).data()).toMatchObject({ ativo: false, convitePendente: { nomeEmpresa: 'Mercado Bom' } });
    }
  });
});

describe('OK: as funções conferem empresa e loja de quem chama (não confiam no que vem do app)', () => {
  let orgB = '';
  let lojaB = '';
  beforeEach(async () => {
    await montarEmpresa();
    await usuario('donoB');
    ({ org: orgB, lojaId: lojaB } = await criarEmpresa(ctxAdmin(), { nome: 'Outra', loja: lojaDados('B1'), dono: { email: 'donoB@teste.com', nome: 'donoB' } }));
    await db.doc(`orgs/${orgB}/lojas/${lojaB}/colaboradores/ze`).set({
      nome: 'Zé', funcao: 'Caixa', setor: 'geral', turnoPadrao: 'manha', sexo: 'M', consentimentoWhatsApp: false, ativo: true, historicoLojas: [],
    });
  });

  it('dono da A não chama nada na empresa B, nem passando a org e a loja da B', async () => {
    const d = ctx('dono');
    await falha(publicarSemana(d, { org: orgB, loja: lojaB, semana: SEMANA }), 'permission-denied');
    await falha(linkDoPdf(d, { org: orgB, loja: lojaB, semana: SEMANA }, CHAVE), 'permission-denied');
    await falha(horasEmOutrasLojas(d, { org: orgB, loja: lojaB, semana: SEMANA }), 'permission-denied');
    await falha(convidarMembro(d, { org: orgB, email: 'x@teste.com', nome: 'x', papel: 'dono', lojas: [] }), 'permission-denied');
    await falha(alterarAcesso(d, { org: orgB, uid: 'donoB', ativo: false }), 'permission-denied');
    await falha(criarLoja(d, { org: orgB, loja: lojaDados('Invasora') }), 'permission-denied');
  });

  it('dono da A não põe loja da B na lista de alguém da A nem pede cobertura de gente da B', async () => {
    await falha(alterarAcesso(ctx('dono'), { org, uid: 'g1', lojas: [loja1, lojaB] }), 'invalid-argument', 'Loja não encontrada');
    await db.doc(`orgs/${org}/grupos/g`).set({ nome: 'Misturado', lojas: [loja1, loja2, lojaB] });
    await falha(pedirCobertura(ctx('dono'), { org, lojaBase: lojaB, lojaDestino: loja1, colaboradorId: 'ze', turnoId: 'manha', setor: 'geral', dia: '2027-01-09' }), 'not-found');
  });

  it('gerente da loja1 não usa as funções da loja2', async () => {
    const g = ctx('g1');
    await rascunho(loja2, { ana: [T(), T(), T(), T(), T(), F, F] });
    await falha(publicarSemana(g, { org, loja: loja2, semana: SEMANA }), 'permission-denied');
    await falha(linkDoPdf(g, { org, loja: loja2, semana: SEMANA }, CHAVE), 'permission-denied');
    await falha(horasEmOutrasLojas(g, { org, loja: loja2, semana: SEMANA }), 'permission-denied');
  });
});
