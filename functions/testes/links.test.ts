// Links assinados dos PDFs (emuladores de Auth, Firestore e Storage): quem pode pedir, até quando
// valem e o que o link entrega.
import { beforeEach, describe, expect, it } from 'vitest';
import { criarEmpresa } from '../src/empresa.js';
import { registrarEnvio } from '../src/envios.js';
import { assinarLink, assinarLinkOpaco, conferirLink, linkDoPdf, responderLink, tokenDoCaminho, VALIDADE_NO_APP_MIN, VALIDADE_NO_WHATSAPP_MIN } from '../src/links.js';
import { criarLoja } from '../src/lojas.js';
import { aoPublicar } from '../src/pdf.js';
import { publicarSemana, reabrirSemana } from '../src/publicar.js';
import { AGORA, F, T, aceitar, balde, ctx, ctxAdmin, db, falha, limpar, usuario } from './ambiente.js';

const CHAVE = 'chave-de-teste-dos-links';
const SEMANA = '2027-01-04';
const lojaDados = (nome: string) => ({ nome, cidade: 'Campinas', cidadeId: 'campinas', uf: 'SP', segmento: 'comercio' });
const depois = (min: number) => new Date(AGORA.getTime() + min * 60_000);
let org = '';
let lojaA = '';
let lojaB = '';

async function semanaPronta(loja: string, publicar: boolean): Promise<void> {
  await db.doc(`orgs/${org}/lojas/${loja}/config/atual`).update({
    turnos: [{ id: 'manha', nome: 'Manhã', codigo: 'M', inicio: '07:00', fim: '15:20', pausaMin: 60 }], modo: 'unico',
  });
  await db.doc(`orgs/${org}/lojas/${loja}/colaboradores/ana`).set({
    nome: 'Ana Souza', funcao: 'Caixa', setor: 'geral', turnoPadrao: 'manha', sexo: 'F', consentimentoWhatsApp: false, ativo: true, historicoLojas: [],
  });
  await db.doc(`orgs/${org}/lojas/${loja}/semanas/${SEMANA}`).set({ status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' });
  await db.doc(`orgs/${org}/lojas/${loja}/semanas/${SEMANA}/linhas/ana`).set({ dias: [T(), T(), T(), T(), T(), F, F], ausencias: [], versao: 1, atualizadoPor: 'dono' });
  if (!publicar) return;
  const { publicacaoId } = await publicarSemana(ctx('dono'), { org, loja, semana: SEMANA });
  await aoPublicar(db, balde, org, loja, publicacaoId);
}

beforeEach(async () => {
  await limpar();
  await usuario('dono');
  ({ org, lojaId: lojaA } = await criarEmpresa(ctxAdmin(), {
    nome: 'Mercado Bom', cnpjRaiz: '12.345.678', loja: lojaDados('Centro'), dono: { email: 'dono@teste.com', nome: 'Dona' },
  }));
  await aceitar('dono', org);
  ({ lojaId: lojaB } = await criarLoja(ctx('dono'), { org, loja: lojaDados('Bairro') }));
  const membros = { gA: ['gerente', [lojaA]], gB: ['gerente', [lojaB]], leitA: ['leitura', [lojaA]] } as const;
  for (const [uid, [papel, lojas]] of Object.entries(membros)) {
    await db.doc(`orgs/${org}/members/${uid}`).set({ uid, nome: uid, email: `${uid}@teste.com`, papel, lojas: [...lojas], ativo: true });
  }
  await semanaPronta(lojaA, true);
  await semanaPronta(lojaB, true);
});

const abrir = async (link: string, agora = AGORA) => responderLink(CHAVE, balde, tokenDoCaminho(link), agora, db);

describe('link assinado do PDF', () => {
  it('quem acessa a loja recebe o link; o link entrega o PDF com o nome do arquivo', async () => {
    const r = await linkDoPdf(ctx('gA'), { org, loja: lojaA, semana: SEMANA }, CHAVE);
    expect(r).toMatchObject({ versao: 1, nomeArquivo: 'Escala Centro 04-01-2027 v1.pdf', validadeMin: VALIDADE_NO_APP_MIN });
    expect(r.link).toMatch(/^\/pdf\/p\.[\w-]+\.[\w-]+$/);
    const resposta = await abrir(r.link);
    expect(resposta.status).toBe(200);
    expect(resposta.cabecalhos['Content-Type']).toBe('application/pdf');
    expect(resposta.cabecalhos['Cache-Control']).toBe('private, no-store');
    expect((resposta.corpo as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('PDF individual de uma pessoa da escala; o papel leitura também baixa', async () => {
    const r = await linkDoPdf(ctx('leitA'), { org, loja: lojaA, semana: SEMANA, colaboradorId: 'ana' }, CHAVE);
    expect(r.nomeArquivo).toBe('Escala Ana Souza 04-01-2027 v1.pdf');
    expect((await abrir(r.link)).status).toBe(200);
    await falha(linkDoPdf(ctx('gA'), { org, loja: lojaA, semana: SEMANA, colaboradorId: 'ninguem' }, CHAVE), 'not-found');
  });

  it('gerente da loja A não baixa o PDF da loja B', async () => {
    await falha(linkDoPdf(ctx('gA'), { org, loja: lojaB, semana: SEMANA }, CHAVE), 'permission-denied');
    await falha(linkDoPdf(ctx('gA'), { org, loja: lojaB, semana: SEMANA, colaboradorId: 'ana' }, CHAVE), 'permission-denied');
    await falha(linkDoPdf(ctx(''), { org, loja: lojaA, semana: SEMANA }, CHAVE), 'unauthenticated');
  });

  it('nem trocando a loja dentro de um link antigo da loja A: a assinatura não confere', async () => {
    // Link no formato de antes do achado 1.4 (o conteúdo no próprio token), que ainda abre até vencer.
    const conteudo = { o: org, l: lojaA, s: SEMANA, v: 1, n: 'Escala Centro 04-01-2027 v1.pdf', e: Math.floor(AGORA.getTime() / 1000) + 600 };
    const [, sig] = assinarLink(CHAVE, conteudo).split('.');
    const trocado = `${Buffer.from(JSON.stringify({ ...conteudo, l: lojaB })).toString('base64url')}.${sig ?? ''}`;
    const r = await responderLink(CHAVE, balde, trocado, AGORA, db);
    expect(r.status).toBe(403);
    expect(r.corpo).toContain('Link inválido');
    // Assinado com outra chave também não vale.
    expect(conferirLink(CHAVE, assinarLink('outra-chave', conteudo), AGORA)).toEqual({ ok: false, motivo: 'invalido' });
  });

  it('nem trocando o id de um link novo, nem com outra chave', async () => {
    const { link } = await linkDoPdf(ctx('gA'), { org, loja: lojaA, semana: SEMANA }, CHAVE);
    const [p, id, sig] = tokenDoCaminho(link).split('.');
    const { link: daB } = await linkDoPdf(ctx('gB'), { org, loja: lojaB, semana: SEMANA }, CHAVE);
    const [, idDaB] = tokenDoCaminho(daB).split('.');
    expect((await responderLink(CHAVE, balde, `${p ?? ''}.${idDaB ?? ''}.${sig ?? ''}`, AGORA, db)).status).toBe(403);
    expect((await responderLink('outra-chave', balde, `${p ?? ''}.${id ?? ''}.${sig ?? ''}`, AGORA, db)).status).toBe(403);
    expect((await responderLink(CHAVE, balde, assinarLinkOpaco(CHAVE, 'id-que-nao-existe-no-banco'), AGORA, db)).status).toBe(403);
  });

  it('link vencido não abre: 15 minutos no app, 24 horas no WhatsApp', async () => {
    const app = await linkDoPdf(ctx('gA'), { org, loja: lojaA, semana: SEMANA }, CHAVE);
    expect((await abrir(app.link, depois(14))).status).toBe(200);
    const vencido = await abrir(app.link, depois(16));
    expect(vencido.status).toBe(410);
    expect(vencido.corpo).toContain('Este link venceu');

    const zap = await linkDoPdf(ctx('gA'), { org, loja: lojaA, semana: SEMANA, para: 'whatsapp' }, CHAVE);
    expect(zap.validadeMin).toBe(VALIDADE_NO_WHATSAPP_MIN);
    expect((await abrir(zap.link, depois(23 * 60))).status).toBe(200);
    expect((await abrir(zap.link, depois(25 * 60))).status).toBe(410);
  });

  it('publicação ainda sem PDF (gatilho atrasado): o link gera na hora', async () => {
    await reabrirSemana(ctx('dono'), { org, loja: lojaA, semana: SEMANA, motivo: 'Teste do gatilho atrasado' });
    const { publicacaoId } = await publicarSemana(ctx('dono'), { org, loja: lojaA, semana: SEMANA });
    await falha(linkDoPdf(ctx('gA'), { org, loja: lojaA, semana: SEMANA }, CHAVE), 'failed-precondition', 'sendo gerado');
    const r = await linkDoPdf(ctx('gA'), { org, loja: lojaA, semana: SEMANA }, CHAVE, balde);
    expect(r).toMatchObject({ publicacaoId, versao: 2 });
    expect((await abrir(r.link)).status).toBe(200);
  });

  it('semana em rascunho não tem PDF nem link', async () => {
    await db.doc(`orgs/${org}/lojas/${lojaA}/semanas/2027-01-11`).set({ status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' });
    await falha(linkDoPdf(ctx('gA'), { org, loja: lojaA, semana: '2027-01-11' }, CHAVE), 'failed-precondition', 'rascunho');
  });

  it('link quebrado ou sem chave configurada não abre', async () => {
    expect((await responderLink(CHAVE, balde, 'abc', AGORA, db)).status).toBe(403);
    expect((await responderLink('', balde, 'abc.def', AGORA, db)).status).toBe(403);
    expect((await responderLink('', balde, 'p.abcdefghijklmnopqrstuvwx.def', AGORA, db)).status).toBe(403);
    expect(() => assinarLink('', { o: '', l: '', s: '', v: 1, n: '', e: 1 })).toThrow('Chave');
  });
});

describe('registro de envio', () => {
  const envios = async (loja: string) => (await db.collection(`orgs/${org}/lojas/${loja}/envios`).get()).docs.map(d => d.data());

  it('guarda quem enviou, quando, qual versão, se foi o PDF da loja ou individual, e por onde', async () => {
    await registrarEnvio(ctx('gA'), { org, loja: lojaA, tipo: 'loja', canal: 'whatsapp-web', semana: SEMANA });
    await registrarEnvio(ctx('gA'), { org, loja: lojaA, tipo: 'individual', canal: 'compartilhar', semana: SEMANA, colaboradorId: 'ana' });
    const lista = await envios(lojaA);
    expect(lista).toHaveLength(2);
    expect(lista).toEqual(expect.arrayContaining([
      expect.objectContaining({ quem: 'gA', quemNome: 'gA', tipo: 'loja', canal: 'whatsapp-web', semana: SEMANA, versao: 1, publicacaoId: `${SEMANA}_v1` }),
      expect.objectContaining({ tipo: 'individual', canal: 'compartilhar', colaboradorId: 'ana', versao: 1 }),
    ]));
    expect(lista[0]?.quando).toBeTruthy();
    const auditoria = (await db.collection(`orgs/${org}/auditoria`).where('lojaId', '==', lojaA).get()).docs.map(d => d.get('oQue') as string);
    expect(auditoria).toContain(`enviou a escala de Ana Souza da semana de ${SEMANA} (versão 1) pelo compartilhamento do aparelho`);
  });

  it('aviso de cobertura: só numa das duas lojas da cobertura', async () => {
    await db.doc(`orgs/${org}/coberturas/c1`).set({ colaboradorId: 'ana', lojaBase: lojaB, lojaDestino: lojaA, dia: '2027-01-06', turnoId: 'manha', nome: 'Ana Souza', status: 'aprovada', pedidaPor: 'gB', pedidaEm: AGORA });
    await registrarEnvio(ctx('gA'), { org, loja: lojaA, tipo: 'cobertura', canal: 'whatsapp-web', coberturaId: 'c1', assunto: 'aprovacao' });
    expect(await envios(lojaA)).toEqual([expect.objectContaining({ tipo: 'cobertura', coberturaId: 'c1', assunto: 'aprovacao' })]);
    await db.doc(`orgs/${org}/coberturas/c2`).set({ colaboradorId: 'ana', lojaBase: lojaB, lojaDestino: lojaB, dia: '2027-01-06', status: 'pedida' });
    await falha(registrarEnvio(ctx('gA'), { org, loja: lojaA, tipo: 'cobertura', canal: 'whatsapp-web', coberturaId: 'c2', assunto: 'pedido' }), 'not-found');
  });

  it('não registra: rascunho, outra loja, papel leitura, tipo ou canal inválido', async () => {
    await db.doc(`orgs/${org}/lojas/${lojaA}/semanas/2027-01-11`).set({ status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' });
    await falha(registrarEnvio(ctx('gA'), { org, loja: lojaA, tipo: 'loja', canal: 'compartilhar', semana: '2027-01-11' }), 'failed-precondition', 'publicada');
    await falha(registrarEnvio(ctx('gA'), { org, loja: lojaB, tipo: 'loja', canal: 'compartilhar', semana: SEMANA }), 'permission-denied');
    await falha(registrarEnvio(ctx('leitA'), { org, loja: lojaA, tipo: 'loja', canal: 'compartilhar', semana: SEMANA }), 'permission-denied');
    await falha(registrarEnvio(ctx('gA'), { org, loja: lojaA, tipo: 'email', canal: 'compartilhar', semana: SEMANA }), 'invalid-argument');
    await falha(registrarEnvio(ctx('gA'), { org, loja: lojaA, tipo: 'loja', canal: 'sms', semana: SEMANA }), 'invalid-argument');
    expect(await envios(lojaA)).toEqual([]);
  });
});
