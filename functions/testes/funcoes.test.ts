// Testes das funções do servidor nos emuladores de Auth e Firestore.

import { beforeEach, describe, expect, it } from 'vitest';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { aprovarCobertura, cancelarCobertura, horasEmOutrasLojas, pedirCobertura } from '../src/coberturas.js';
import { alterarModoEquipe, criarEmpresa, renomear } from '../src/empresa.js';
import { cancelarFerias, marcarFerias } from '../src/ferias.js';
import { criarLoja } from '../src/lojas.js';
import { aceitarConvite, alterarAcesso, convidarMembro, recusarConvite } from '../src/membros.js';
import { atualizarHorarios, hashDaPublicacao, publicarSemana, reabrirSemana } from '../src/publicar.js';
import { atualizarResumo, resumosDepoisDaPrimeira } from '../src/resumos.js';
import type { Semana } from '@escalafacil/tipos';
import { AGORA, F, T, aceitar, auth, ctx, ctxAdmin, db, emailsEnviados, falha, limpar, usuario } from './ambiente.js';

const SEMANA = '2027-01-03'; // sem feriado
const lojaDados = (nome: string) => ({ nome, cidade: 'Campinas', cidadeId: 'campinas', uf: 'SP', segmento: 'comercio' });
const cincoDias = [F, T(), T(), T(), T(), T(), F];

let org = '';
let loja1 = '';
let loja2 = '';

/** Empresa com 2 lojas, dono, supervisor das duas, gerente de cada uma e leitura da loja 1. */
async function montarEmpresa(): Promise<void> {
  await limpar();
  await usuario('dono');
  ({ org, lojaId: loja1 } = await criarEmpresa(ctxAdmin(), {
    nome: 'Mercado Bom', cnpjRaiz: '12.345.678', loja: lojaDados('Centro'), dono: { email: 'dono@teste.com', nome: 'dono' },
  }));
  await aceitar('dono', org);
  ({ lojaId: loja2 } = await criarLoja(ctx('dono'), { org, loja: lojaDados('Bairro') }));
  const membros = { sup: ['supervisor', [loja1, loja2]], g1: ['gerente', [loja1]], g2: ['gerente', [loja2]], leit: ['leitura', [loja1]] } as const;
  for (const [uid, [papel, lojas]] of Object.entries(membros)) {
    await db.doc(`orgs/${org}/members/${uid}`).set({ uid, nome: uid, email: `${uid}@teste.com`, papel, lojas: [...lojas], ativo: true });
  }
  for (const loja of [loja1, loja2]) {
    await db.doc(`orgs/${org}/lojas/${loja}/config/atual`).update({
      turnos: [{ id: 'manha', nome: 'Manhã', codigo: 'M', inicio: '07:00', fim: '15:20', pausaMin: 60 }],
      modo: 'unico',
    });
    for (const [id, sexo] of [['ana', 'F'], ['bruno', 'M']]) {
      await db.doc(`orgs/${org}/lojas/${loja}/colaboradores/${id}`).set({
        nome: id === 'ana' ? 'Ana Souza' : 'Bruno Lima', funcao: 'Caixa', setor: 'geral', turnoPadrao: 'manha', sexo, consentimentoWhatsApp: false, ativo: true, historicoLojas: [],
      });
    }
  }
}

async function rascunho(loja: string, semana: string, linhas: Record<string, unknown[]>): Promise<void> {
  await db.doc(`orgs/${org}/lojas/${loja}/semanas/${semana}`).set({ status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' });
  for (const [id, dias] of Object.entries(linhas)) {
    await db.doc(`orgs/${org}/lojas/${loja}/semanas/${semana}/linhas/${id}`).set({ dias, ausencias: [], versao: 1, atualizadoPor: 'g1' });
  }
}

const auditoria = async (trecho: string) =>
  (await db.collection(`orgs/${org}/auditoria`).get()).docs.map(d => d.get('oQue') as string).filter(t => t.includes(trecho));

describe('criarEmpresa', () => {
  beforeEach(montarEmpresa);
  it('cria empresa, primeira loja em teste, configuração com feriados nacionais e o dono', async () => {
    expect((await db.doc(`orgs/${org}`).get()).data()).toMatchObject({ nome: 'Mercado Bom', cnpjRaiz: '12345678', modoEquipe: 'independentes' });
    expect((await db.doc(`orgs/${org}/members/dono`).get()).data()).toEqual({ uid: 'dono', nome: 'dono', email: 'dono@teste.com', papel: 'dono', lojas: [], ativo: true });
    expect((await db.doc(`orgs/${org}/lojas/${loja1}`).get()).get('assinatura')).toEqual({ status: 'teste', plano: 'mensal' });
    const config = (await db.doc(`orgs/${org}/lojas/${loja1}/config/atual`).get()).data();
    expect(config?.pacoteRegras).toBe('2026-12');
    expect(config?.feriados).toHaveLength(18); // 9 de 2026 + 9 de 2027
    expect(await auditoria('criou a empresa')).toHaveLength(1);
  });
  it('loja nova recebe também os feriados do estado e da cidade, quando a lista existe', async () => {
    // Datas de teste (não são os feriados reais de PE nem de Caruaru).
    await db.doc('feriados/pe_2027').set({ abrangencia: 'ESTADUAL', ano: 2027, lista: [{ data: '2027-03-06', nome: 'Feriado estadual de teste', regraPadrao: 'CLOSED' }] });
    await db.doc('feriados/caruaru_2027').set({ abrangencia: 'MUNICIPAL', ano: 2027, lista: [{ data: '2027-05-18', nome: 'Feriado municipal de teste', regraPadrao: 'OPEN_COMP' }] });
    const { lojaId } = await criarLoja(ctx('dono'), { org, loja: { nome: 'Caruaru', cidade: 'Caruaru', cidadeId: 'caruaru', uf: 'PE', segmento: 'comercio' } });
    const feriados = (await db.doc(`orgs/${org}/lojas/${lojaId}/config/atual`).get()).get('feriados') as { data: string; abrangencia: string; regra: string }[];
    expect(feriados).toHaveLength(20);
    expect(feriados).toEqual(expect.arrayContaining([
      expect.objectContaining({ data: '2027-03-06', abrangencia: 'ESTADUAL', regra: 'CLOSED' }),
      expect.objectContaining({ data: '2027-05-18', abrangencia: 'MUNICIPAL', regra: 'OPEN_COMP' }),
    ]));
  });
  it('o admin não vira membro; o dono que já tinha conta vira convite pendente, sem link (achado 3.1)', async () => {
    expect((await db.doc(`orgs/${org}/members/admin`).get()).exists).toBe(false);
    const nova = await criarEmpresa(ctxAdmin(), { nome: 'Outra', loja: lojaDados('A'), dono: { email: 'dono@teste.com', nome: 'dono' } });
    expect(nova).toEqual({ org: nova.org, lojaId: nova.lojaId, donoUid: 'dono', enviadoPara: 'dono@teste.com' });
    expect((await db.doc(`orgs/${nova.org}/members/dono`).get()).data()).toMatchObject({ papel: 'dono', ativo: false, convitePendente: { nomeEmpresa: 'Outra' } });
    expect(emailsEnviados).toEqual([]); // conta que já existe: nenhum e-mail de senha
    await falha(criarLoja(ctx('dono'), { org: nova.org, loja: lojaDados('B') }), 'permission-denied');
    await aceitar('dono', nova.org);
    expect((await db.doc(`orgs/${nova.org}/members/dono`).get()).data()).toEqual(expect.not.objectContaining({ convitePendente: expect.anything() }));
    await criarLoja(ctx('dono'), { org: nova.org, loja: lojaDados('B') });
  });
  it('dono novo: cria a conta e o e-mail de criar a senha vai para a caixa dele; o admin não recebe o link', async () => {
    const nova = await criarEmpresa(ctxAdmin(), { nome: 'Outra', loja: lojaDados('A'), dono: { email: 'Novo.Dono@teste.com', nome: 'Novo' } });
    expect((await auth.getUser(nova.donoUid)).email).toBe('novo.dono@teste.com');
    expect(JSON.stringify(nova)).not.toContain('oobCode');
    expect(emailsEnviados).toEqual(['novo.dono@teste.com']);
    expect((await db.doc(`orgs/${nova.org}/members/${nova.donoUid}`).get()).data()).toMatchObject({ papel: 'dono', ativo: false });
  });
  it('só o admin da plataforma cria empresa: dono, gerente e sem login são recusados', async () => {
    const pedido = { nome: 'X', loja: lojaDados('A'), dono: { email: 'x@x.com', nome: 'X' } };
    await falha(criarEmpresa(ctx(''), pedido), 'unauthenticated');
    await falha(criarEmpresa(ctx('dono'), pedido), 'permission-denied', 'equipe do EscalaFácil');
    await falha(criarEmpresa(ctx('g1'), pedido), 'permission-denied');
    expect((await db.collection('orgs').get()).size).toBe(1);
  });
  it('dados inválidos: recusa com mensagem clara', async () => {
    await falha(criarEmpresa(ctxAdmin(), { nome: 'X', loja: { ...lojaDados('A'), uf: 'São Paulo' }, dono: { email: 'x@x.com', nome: 'X' } }), 'invalid-argument', 'UF');
    await falha(criarEmpresa(ctxAdmin(), { nome: 'X', loja: lojaDados('A'), dono: { email: 'sem-arroba', nome: 'X' } }), 'invalid-argument', 'E-mail');
  });
});

describe('criarLoja', () => {
  beforeEach(montarEmpresa);
  it('só o dono cria loja', async () => {
    await falha(criarLoja(ctx('sup'), { org, loja: lojaDados('Nova') }), 'permission-denied');
    await falha(criarLoja(ctx('g1'), { org, loja: lojaDados('Nova') }), 'permission-denied');
    const { lojaId } = await criarLoja(ctx('dono'), { org, loja: lojaDados('Nova') });
    expect((await db.doc(`orgs/${org}/lojas/${lojaId}`).get()).get('nome')).toBe('Nova');
    expect(await auditoria('criou a loja')).toHaveLength(2); // a loja 2 e a Nova (a primeira entra como "criou a empresa")
  });
});

describe('renomear (empresa e loja)', () => {
  beforeEach(montarEmpresa);
  it('só o dono renomeia; nome vazio é recusado', async () => {
    await falha(renomear(ctx('sup'), { org, nome: 'Outra' }), 'permission-denied');
    await falha(renomear(ctx('g1'), { org, loja: loja1, nome: 'Outra' }), 'permission-denied');
    await falha(renomear(ctx('dono'), { org, nome: '   ' }), 'invalid-argument');
    await falha(renomear(ctx('dono'), { org, loja: loja1, nome: 'x'.repeat(81) }), 'invalid-argument');
  });
  it('dono renomeia a empresa e a loja, com auditoria do antes e do depois', async () => {
    const empresaAntes = (await db.doc(`orgs/${org}`).get()).get('nome') as string;
    expect(await renomear(ctx('dono'), { org, nome: '  Supermercados Santana  ' })).toEqual({ nome: 'Supermercados Santana' });
    expect((await db.doc(`orgs/${org}`).get()).get('nome')).toBe('Supermercados Santana');
    await renomear(ctx('dono'), { org, loja: loja1, nome: 'Santana Loja 01' });
    expect((await db.doc(`orgs/${org}/lojas/${loja1}`).get()).get('nome')).toBe('Santana Loja 01');
    expect((await db.doc(`orgs/${org}/lojas/${loja2}`).get()).get('nome')).toBe('Bairro');
    const registro = (await db.collection(`orgs/${org}/auditoria`).where('oQue', '==', 'renomeou a empresa').get()).docs[0];
    expect(registro?.get('detalhes')).toEqual({ de: empresaAntes, para: 'Supermercados Santana' });
    expect(await auditoria('renomeou a loja')).toHaveLength(1);
  });
  it('mesmo nome não grava nem registra', async () => {
    const nome = (await db.doc(`orgs/${org}/lojas/${loja1}`).get()).get('nome') as string;
    await renomear(ctx('dono'), { org, loja: loja1, nome });
    expect(await auditoria('renomeou')).toHaveLength(0);
  });
  it('loja suspensa fica só para consulta: não muda de nome', async () => {
    await db.doc(`orgs/${org}/lojas/${loja2}`).update({ 'assinatura.status': 'suspensa' });
    await falha(renomear(ctx('dono'), { org, loja: loja2, nome: 'Nova' }), 'failed-precondition');
    await falha(renomear(ctx('dono'), { org, loja: 'nao-existe', nome: 'Nova' }), 'not-found');
  });
  it('convite ainda pendente passa a mostrar o nome novo; quem já aceitou não muda', async () => {
    await convidarMembro(ctx('dono'), { org, email: 'nova@teste.com', nome: 'Pessoa Nova', papel: 'gerente', lojas: [loja1] });
    await renomear(ctx('dono'), { org, nome: 'Nome Novo' });
    const pendentes = await db.collection(`orgs/${org}/members`).where('ativo', '==', false).get();
    const comConvite = pendentes.docs.map(d => d.get('convitePendente')).filter(Boolean);
    expect(comConvite.length).toBeGreaterThan(0);
    comConvite.forEach(c => expect(c.nomeEmpresa).toBe('Nome Novo'));
    const ativos = await db.collection(`orgs/${org}/members`).where('ativo', '==', true).get();
    ativos.docs.forEach(d => expect(d.get('convitePendente')).toBeUndefined());
  });
});

describe('convidarMembro e alterarAcesso', () => {
  beforeEach(montarEmpresa);
  it('dono convida: cria a conta e o convite pendente; o e-mail de criar a senha vai só para a pessoa', async () => {
    const r = await convidarMembro(ctx('dono'), { org, email: 'Nova@Teste.com', nome: 'Nova', papel: 'gerente', lojas: [loja2] });
    expect(r).toEqual({ uid: r.uid, enviadoPara: 'nova@teste.com' });
    expect((await auth.getUser(r.uid)).email).toBe('nova@teste.com');
    expect(emailsEnviados).toEqual(['nova@teste.com']);
    expect((await db.doc(`orgs/${org}/members/${r.uid}`).get()).data()).toMatchObject({
      uid: r.uid, papel: 'gerente', lojas: [loja2], ativo: false, convitePendente: { nomeEmpresa: 'Mercado Bom', convidadoPor: 'dono' },
    });
    await falha(convidarMembro(ctx('dono'), { org, email: 'nova@teste.com', nome: 'Nova', papel: 'gerente', lojas: [] }), 'already-exists');
  });
  it('a pessoa aceita com a conta dela e passa a ter o acesso; antes disso não tem nenhum', async () => {
    const { uid } = await convidarMembro(ctx('dono'), { org, email: 'nova@teste.com', nome: 'Nova', papel: 'gerente', lojas: [loja2] });
    await falha(horasEmOutrasLojas(ctx(uid), { org, loja: loja2, semana: SEMANA }), 'permission-denied');
    // O dono não ativa por ela.
    await falha(alterarAcesso(ctx('dono'), { org, uid, ativo: true }), 'failed-precondition', 'aceitou');
    // Outra conta não aceita o convite dela.
    await usuario('intrusa');
    await falha(aceitarConvite(ctx('intrusa'), { org }), 'not-found');
    const m = await aceitar(uid, org);
    expect(m).toMatchObject({ uid, papel: 'gerente', lojas: [loja2], ativo: true });
    expect(m.convitePendente).toBeUndefined();
    await horasEmOutrasLojas(ctx(uid), { org, loja: loja2, semana: SEMANA });
    await falha(aceitar(uid, org), 'not-found');
    expect(await auditoria('aceitou o convite como gerente')).toHaveLength(1);
  });
  it('a pessoa recusa: o convite sai; o dono cancela: ela não consegue mais aceitar', async () => {
    const a = await convidarMembro(ctx('dono'), { org, email: 'a@teste.com', nome: 'A', papel: 'leitura', lojas: [loja1] });
    await falha(recusarConvite(ctx(a.uid), { org }), 'failed-precondition', 'Confirme o seu e-mail'); // achado 6.1
    await auth.updateUser(a.uid, { emailVerified: true }); // como depois de criar a senha pelo link
    expect(await recusarConvite(ctx(a.uid), { org })).toEqual({ recusado: true });
    expect((await db.doc(`orgs/${org}/members/${a.uid}`).get()).exists).toBe(false);
    const b = await convidarMembro(ctx('dono'), { org, email: 'b@teste.com', nome: 'B', papel: 'leitura', lojas: [loja1] });
    await alterarAcesso(ctx('dono'), { org, uid: b.uid, ativo: false });
    await falha(aceitar(b.uid, org), 'not-found');
    expect((await db.doc(`orgs/${org}/members/${b.uid}`).get()).get('ativo')).toBe(false);
  });
  it('quem já tem conta não recebe link nem e-mail, e a resposta é igual à de conta nova (achado 1.5)', async () => {
    await usuario('pessoa-de-outra-empresa', 'ja.tenho@conta.com');
    const r = await convidarMembro(ctx('dono'), { org, email: 'ja.tenho@conta.com', nome: 'Já', papel: 'gerente', lojas: [loja1] });
    expect(r).toEqual({ uid: 'pessoa-de-outra-empresa', enviadoPara: 'ja.tenho@conta.com' });
    expect(emailsEnviados).toEqual([]);
    expect((await db.doc(`orgs/${org}/members/pessoa-de-outra-empresa`).get()).get('ativo')).toBe(false);
  });
  it('só o dono convida, e só para lojas da empresa', async () => {
    await falha(convidarMembro(ctx('sup'), { org, email: 'x@x.com', nome: 'X', papel: 'gerente', lojas: [] }), 'permission-denied');
    await falha(convidarMembro(ctx('dono'), { org, email: 'x@x.com', nome: 'X', papel: 'gerente', lojas: ['outra'] }), 'invalid-argument', 'Loja não encontrada');
  });
  it('dono muda papel, lojas e desativa; ninguém altera o próprio acesso', async () => {
    await alterarAcesso(ctx('dono'), { org, uid: 'g1', papel: 'supervisor', lojas: [loja1, loja2] });
    expect((await db.doc(`orgs/${org}/members/g1`).get()).data()).toMatchObject({ papel: 'supervisor', lojas: [loja1, loja2] });
    await alterarAcesso(ctx('dono'), { org, uid: 'g2', ativo: false });
    expect((await db.doc(`orgs/${org}/members/g2`).get()).get('ativo')).toBe(false);
    await falha(alterarAcesso(ctx('dono'), { org, uid: 'dono', papel: 'gerente' }), 'failed-precondition', 'próprio acesso');
    await falha(alterarAcesso(ctx('sup'), { org, uid: 'leit', papel: 'gerente' }), 'permission-denied');
    expect(await auditoria('alterou o acesso')).toHaveLength(2);
  });
});

describe('último dono', () => {
  beforeEach(montarEmpresa);
  it('o único dono não se rebaixa nem se desativa', async () => {
    await falha(alterarAcesso(ctx('dono'), { org, uid: 'dono', papel: 'supervisor' }), 'failed-precondition');
    await falha(alterarAcesso(ctx('dono'), { org, uid: 'dono', ativo: false }), 'failed-precondition');
    expect((await db.doc(`orgs/${org}/members/dono`).get()).data()).toMatchObject({ papel: 'dono', ativo: true });
  });
  it('com dois donos, um rebaixa o outro; quem sobrou é o último e não sai', async () => {
    await db.doc(`orgs/${org}/members/dono2`).set({ uid: 'dono2', nome: 'dono2', email: 'dono2@teste.com', papel: 'dono', lojas: [], ativo: true });
    await alterarAcesso(ctx('dono2'), { org, uid: 'dono', ativo: false });
    await falha(alterarAcesso(ctx('dono2'), { org, uid: 'dono2', papel: 'gerente' }), 'failed-precondition');
    await falha(alterarAcesso(ctx('dono'), { org, uid: 'dono2', papel: 'gerente' }), 'permission-denied'); // desativado
  });
  it('dois donos rebaixando um ao outro ao mesmo tempo: só um consegue', async () => {
    await db.doc(`orgs/${org}/members/dono2`).set({ uid: 'dono2', nome: 'dono2', email: 'dono2@teste.com', papel: 'dono', lojas: [], ativo: true });
    const r = await Promise.allSettled([
      alterarAcesso(ctx('dono'), { org, uid: 'dono2', papel: 'gerente' }),
      alterarAcesso(ctx('dono2'), { org, uid: 'dono', papel: 'gerente' }),
    ]);
    expect(r.filter(x => x.status === 'fulfilled')).toHaveLength(1);
    const donos = await db.collection(`orgs/${org}/members`).where('papel', '==', 'dono').where('ativo', '==', true).get();
    expect(donos.size).toBe(1);
  });
});

describe('alterarModoEquipe', () => {
  beforeEach(montarEmpresa);
  it('liga o compartilhado; volta para independentes só sem coberturas futuras', async () => {
    await falha(alterarModoEquipe(ctx('sup'), { org, modo: 'compartilhada' }), 'permission-denied');
    await alterarModoEquipe(ctx('dono'), { org, modo: 'compartilhada' });
    await db.doc(`orgs/${org}/coberturas/c1`).set({ status: 'aprovada', dia: '2026-12-20', lojaBase: loja1, lojaDestino: loja2 });
    await db.doc(`orgs/${org}/coberturas/c0`).set({ status: 'aprovada', dia: '2026-12-10', lojaBase: loja1, lojaDestino: loja2 });
    await falha(alterarModoEquipe(ctx('dono'), { org, modo: 'independentes' }), 'failed-precondition', 'coberturas');
    await db.doc(`orgs/${org}/coberturas/c1`).update({ status: 'cancelada' });
    await alterarModoEquipe(ctx('dono'), { org, modo: 'independentes' });
    expect((await db.doc(`orgs/${org}`).get()).get('modoEquipe')).toBe('independentes');
  });
});

describe('publicarSemana e reabrirSemana', () => {
  beforeEach(montarEmpresa);
  it('publica a semana dentro da regra: publicação imutável com hash e pacote', async () => {
    await rascunho(loja1, SEMANA, { ana: cincoDias, bruno: [F, F, T(), T(), T(), T(), T()] });
    const r = await publicarSemana(ctx('g1'), { org, loja: loja1, semana: SEMANA });
    expect(r).toMatchObject({ publicacaoId: `${SEMANA}_v1`, pacote: '2026-12-42h' });
    const pub = (await db.doc(`orgs/${org}/lojas/${loja1}/publicacoes/${SEMANA}_v1`).get()).data();
    expect(pub?.hash).toBe(hashDaPublicacao(SEMANA, pub?.linhas, '2026-12-42h', pub?.config));
    expect(pub?.linhas.ana).toEqual(cincoDias);
    expect((await db.doc(`orgs/${org}/lojas/${loja1}/semanas/${SEMANA}`).get()).data()).toMatchObject({ status: 'publicada', pacoteUsado: '2026-12-42h', publicadaPor: 'g1' });
    expect(await auditoria('publicou a semana')).toHaveLength(1);
    await falha(publicarSemana(ctx('g1'), { org, loja: loja1, semana: SEMANA }), 'failed-precondition', 'já está publicada');
  });
  it('recusa a semana com problema que bloqueia e diz quais', async () => {
    await rascunho(loja1, SEMANA, { ana: [F, T(), T(), T(), T(), T(), T()] });
    const e = await falha(publicarSemana(ctx('g1'), { org, loja: loja1, semana: SEMANA }), 'failed-precondition', 'corrigir antes de publicar');
    expect((e.details as { problemas: { regra: string }[] }).problemas.map(p => p.regra)).toEqual(['regime-5x2', 'limite-semanal']);
    expect((await db.doc(`orgs/${org}/lojas/${loja1}/semanas/${SEMANA}`).get()).get('status')).toBe('rascunho');
  });
  it('folguista: 6 dias sem folga, 44h e noite seguida de manhã não bloqueiam; só o limite do dia (e a folha marca "folguista")', async () => {
    const L = `orgs/${org}/lojas/${loja1}`;
    await db.doc(`${L}/config/atual`).update({ turnos: [
      { id: 'manha', nome: 'Manhã', codigo: 'M', inicio: '07:00', fim: '15:20', pausaMin: 60 },
      { id: 'noite', nome: 'Noite', codigo: 'N', inicio: '14:00', fim: '22:20', pausaMin: 60 },
      { id: 'longo', nome: 'Longo', codigo: 'L', inicio: '06:00', fim: '16:00', pausaMin: 60 },
    ] });
    await db.doc(`${L}/colaboradores/zeca`).set({
      nome: 'Zeca Lima', funcao: 'Caixa', setor: '', turnoPadrao: '', sexo: 'M', consentimentoWhatsApp: false, ativo: true, historicoLojas: [], tipo: 'folguista',
    });
    const Z = (turnoId: string) => ({ tipo: 'TURNO', turnoId, setorId: 'geral' });
    await rascunho(loja1, SEMANA, { ana: cincoDias, zeca: [F, Z('noite'), Z('manha'), Z('manha'), Z('manha'), Z('manha'), Z('manha')] }); // domingo a loja não abre
    const r = await publicarSemana(ctx('g1'), { org, loja: loja1, semana: SEMANA });
    const pub = (await db.doc(`${L}/publicacoes/${r.publicacaoId}`).get()).data();
    expect(pub?.folha.pessoas.zeca).toEqual({ nome: 'Zeca Lima', funcao: 'Caixa', setor: '', folguista: true });
    expect(pub?.linhas.zeca[1]).toEqual(Z('noite'));
    // Turno de 9h num dia: o limite do dia bloqueia também para o folguista.
    await rascunho(loja1, '2027-01-10', { zeca: [F, Z('longo'), F, F, F, F, F] });
    const e = await falha(publicarSemana(ctx('g1'), { org, loja: loja1, semana: '2027-01-10' }), 'failed-precondition', 'corrigir antes de publicar');
    expect((e.details as { problemas: { regra: string }[] }).problemas.map(p => p.regra)).toEqual(['limite-diario']);
  });
  describe('a contagem começa na primeira semana publicada', () => {
    const [S1, S2, S3] = [SEMANA, '2027-01-10', '2027-01-17'] as const;
    const comDomingo = [T(), F, F, T(), T(), T(), T()];
    beforeEach(async () => {
      const config = db.doc(`orgs/${org}/lojas/${loja1}/config/atual`);
      const dias = (await config.get()).get('dias') as object[];
      await config.update({ dias: dias.map(d => ({ ...d, aberto: true })) });
    });
    const publicar = (semana: string) => publicarSemana(ctx('g1'), { org, loja: loja1, semana });
    const chaves = (e: { details?: unknown }) => (e.details as { problemas: { regra: string }[] }).problemas.map(p => p.regra);
    const resumo = async (semana: string) => (await db.doc(`orgs/${org}/lojas/${loja1}/resumos/${semana}`).get()).data();

    it('rascunho anterior nunca publicado não impede publicar; a publicada passa a valer para as seguintes', async () => {
      // Ana (domingos alternados) está nos três domingos.
      for (const s of [S1, S2, S3]) await rascunho(loja1, s, { ana: comDomingo });
      expect((await publicar(S2)).alertas).toBe(0);
      const e = await falha(publicar(S3), 'failed-precondition', 'corrigir antes de publicar');
      expect(chaves(e)).toEqual(['domingo']);
      // Reabrir a primeira não zera a conta das outras.
      await reabrirSemana(ctx('g1'), { org, loja: loja1, semana: S2, motivo: 'troca' });
      await falha(publicar(S3), 'failed-precondition', 'corrigir antes de publicar');
      // E a mais velha não passa por cima da que já foi publicada depois dela.
      await falha(publicar(S1), 'failed-precondition', 'corrigir antes de publicar');
      // Nem sem o retrato (a reaberta que passou a usar a configuração de hoje).
      await db.doc(`orgs/${org}/lojas/${loja1}/semanas/${S2}`).update({ retrato: FieldValue.delete() });
      await falha(publicar(S1), 'failed-precondition', 'corrigir antes de publicar');
    });

    it('rascunho da semana seguinte não impede publicar esta; ao publicar a seguinte, ela é que é recusada', async () => {
      for (const s of [S1, S2]) await rascunho(loja1, s, { ana: comDomingo });
      expect((await publicar(S1)).alertas).toBe(0);
      expect(chaves(await falha(publicar(S2), 'failed-precondition', 'corrigir antes de publicar'))).toEqual(['domingo']);
      // Corrigida (folga no domingo), a do meio entra, com a terceira ainda em rascunho.
      await rascunho(loja1, S2, { ana: [F, T(), F, T(), T(), T(), T()] });
      await rascunho(loja1, S3, { ana: comDomingo });
      expect((await publicar(S2)).alertas).toBe(0);
    });

    it('ao publicar a primeira, refaz o resumo dos rascunhos seguintes; nas outras publicações, não', async () => {
      for (const s of [S1, S2]) { await rascunho(loja1, s, { ana: comDomingo }); await atualizarResumo(db, org, loja1, s, AGORA); }
      expect((await resumo(S2))?.bloqueios).toBe(0);
      const ref = db.doc(`orgs/${org}/lojas/${loja1}/semanas/${S1}`);
      const ler = async () => (await ref.get()).data() as Semana;
      const antes = await ler();
      await publicar(S1);
      const depois = await ler();
      expect(await resumosDepoisDaPrimeira(db, org, loja1, S1, antes, depois, AGORA)).toEqual([S2]);
      expect((await resumo(S2))?.bloqueios).toBe(1);
      // Já publicada antes, outra semana ou só rascunho: nada a refazer.
      expect(await resumosDepoisDaPrimeira(db, org, loja1, S1, depois, depois, AGORA)).toEqual([]);
      expect(await resumosDepoisDaPrimeira(db, org, loja1, S2, antes, depois, AGORA)).toEqual([]);
      expect(await resumosDepoisDaPrimeira(db, org, loja1, S1, undefined, antes, AGORA)).toEqual([]);
    });
  });
  it('mínimos do dia fora do formato no banco não impedem publicar e dão o mesmo resultado de sem o campo', async () => {
    const L = `orgs/${org}/lojas/${loja1}`;
    const linhas = { ana: cincoDias, bruno: [F, F, T(), T(), T(), T(), T()] };
    // Sem os campos novos: a referência.
    await rascunho(loja1, SEMANA, linhas);
    const ref = await publicarSemana(ctx('g1'), { org, loja: loja1, semana: SEMANA });
    const pubRef = (await db.doc(`${L}/publicacoes/${ref.publicacaoId}`).get()).data();
    // As regras não conferem item por item: valores errados gravados direto no banco.
    const setores = (await db.doc(`${L}/config/atual`).get()).get('setores') as Record<string, unknown>[];
    for (const [semana, datasEspeciais] of [
      ['2027-01-10', { '2027-01-15': { geral: 4 } }],
      ['2027-01-17', [null, 'texto', { data: '2027-02-30', nome: 'X', minimos: { geral: 4 } }, { data: '2027-01-22', nome: 9, minimos: { geral: 'quatro', apagado: 4 } }]],
    ] as const) {
      await db.doc(`${L}/config/atual`).update({ setores: setores.map(x => ({ ...x, minimoPorDia: { sab: 3.5, dom: -1, sabado: 3, seg: '2' } })), datasEspeciais });
      await rascunho(loja1, semana, linhas);
      const r = await publicarSemana(ctx('g1'), { org, loja: loja1, semana });
      expect(r).toMatchObject({ alertas: ref.alertas, pacote: ref.pacote });
      const pub = (await db.doc(`${L}/publicacoes/${r.publicacaoId}`).get()).data();
      expect(pub?.linhas).toEqual(pubRef?.linhas);
    }
  });
  it('publicada antes de a loja ter datas especiais: reabrir e publicar de novo não pega as datas de hoje', async () => {
    const L = `orgs/${org}/lojas/${loja1}`;
    const pedido = { org, loja: loja1, semana: SEMANA };
    await rascunho(loja1, SEMANA, { ana: cincoDias, bruno: [F, F, T(), T(), T(), T(), T()] });
    await publicarSemana(ctx('g1'), pedido);
    const v1 = (await db.doc(`${L}/publicacoes/${SEMANA}_v1`).get()).get('config') as Record<string, unknown>;
    expect(v1).not.toHaveProperty('datasEspeciais');
    // Depois de publicada, a loja cadastra uma data especial nesta semana.
    await db.doc(`${L}/config/atual`).update({ datasEspeciais: [{ data: '2027-01-06', nome: 'Inventário', minimos: { geral: 5 } }] });
    await reabrirSemana(ctx('g1'), { ...pedido, motivo: 'Ana trocou a folga' });
    const r = await publicarSemana(ctx('g1'), pedido);
    expect(r.publicacaoId).toBe(`${SEMANA}_v2`);
    expect((await db.doc(`${L}/publicacoes/${SEMANA}_v2`).get()).get('config')).toEqual(v1);
    // Para valer a data, o gestor usa a configuração de hoje (escolha à parte, como os turnos).
    await reabrirSemana(ctx('g1'), { ...pedido, motivo: 'Inventário' });
    await atualizarHorarios(ctx('g1'), pedido);
    await publicarSemana(ctx('g1'), pedido);
    expect((await db.doc(`${L}/publicacoes/${SEMANA}_v3`).get()).get('config.datasEspeciais')).toEqual([{ data: '2027-01-06', nome: 'Inventário', minimos: { geral: 5 } }]);
  });
  it('recusa semana de 44h que vem do horário do turno (8h48 por dia), e aceita depois de ajustar', async () => {
    const config = db.doc(`orgs/${org}/lojas/${loja1}/config/atual`);
    const turno = (fim: string) => config.update({ turnos: [{ id: 'manha', nome: 'Manhã', codigo: 'M', inicio: '07:00', fim, pausaMin: 60 }] });
    await turno('16:48');
    await rascunho(loja1, SEMANA, { ana: cincoDias });
    const e = await falha(publicarSemana(ctx('g1'), { org, loja: loja1, semana: SEMANA }), 'failed-precondition', 'corrigir antes de publicar');
    expect((e.details as { problemas: { regra: string }[] }).problemas.map(p => p.regra)).toEqual(['turno-limite-diario', 'limite-semanal']);
    expect((await db.doc(`orgs/${org}/lojas/${loja1}/semanas/${SEMANA}`).get()).get('status')).toBe('rascunho');
    expect((await db.collection(`orgs/${org}/lojas/${loja1}/publicacoes`).get()).size).toBe(0);
    await turno('16:24');
    expect((await publicarSemana(ctx('g1'), { org, loja: loja1, semana: SEMANA })).alertas).toBe(0);
  });
  it('recusa intervalo abaixo do mínimo da lei, e aceita depois de ajustar', async () => {
    const config = db.doc(`orgs/${org}/lojas/${loja1}/config/atual`);
    const turno = (fim: string, pausaMin: number) => config.update({ turnos: [{ id: 'manha', nome: 'Manhã', codigo: 'M', inicio: '07:00', fim, pausaMin }] });
    await rascunho(loja1, SEMANA, { ana: cincoDias });
    for (const [fim, pausa, minima] of [['15:20', 45, 60], ['12:10', 10, 15]] as const) { // acima de 6h; de 4h a 6h
      await turno(fim, pausa);
      const e = await falha(publicarSemana(ctx('g1'), { org, loja: loja1, semana: SEMANA }), 'failed-precondition', 'corrigir antes de publicar');
      expect((e.details as { problemas: { regra: string }[] }).problemas.map(p => p.regra)).toEqual(['turno-pausa-minima']);
      await turno(fim, minima);
    }
    expect((await publicarSemana(ctx('g1'), { org, loja: loja1, semana: SEMANA })).alertas).toBe(0);
  });
  it('recusa menos de 11h entre jornadas: na semana, na virada da semana e com cobertura em outra loja', async () => {
    const regras = async () => {
      const e = await falha(publicarSemana(ctx('g1'), { org, loja: loja1, semana: SEMANA }), 'failed-precondition', 'corrigir antes de publicar');
      return (e.details as { problemas: { regra: string; dia: number }[] }).problemas.map(p => `${p.regra}:${p.dia}`);
    };
    const tarde = { id: 'tarde', nome: 'Tarde', codigo: 'T', inicio: '13:00', fim: '20:30', pausaMin: 60 };
    await db.doc(`orgs/${org}/lojas/${loja1}/config/atual`).update({ turnos: [{ id: 'manha', nome: 'Manhã', codigo: 'M', inicio: '07:00', fim: '15:20', pausaMin: 60 }, tarde] });
    await rascunho(loja1, SEMANA, { ana: [F, T('tarde'), T(), T(), T(), T(), F] }); // 20h30 → 7h = 10h30
    expect(await regras()).toEqual(['descanso-entre-jornadas:2']);
    await rascunho(loja1, '2026-12-27', { ana: [F, F, T(), T(), T(), T(), T('tarde')] });
    await rascunho(loja1, SEMANA, { ana: [T(), T(), T(), T(), F, F, F] });
    // A semana anterior só conta depois da primeira publicada (aqui, ela mesma).
    expect(await regras()).not.toContain('descanso-entre-jornadas:0');
    // Publicada quando a semana ainda começava na segunda: vale para a semana de agora, que começa no dia 27.
    await db.doc(`orgs/${org}/lojas/${loja1}/publicacoes/2026-12-28_v1`).set({ semana: '2026-12-28', versao: 1 });
    expect(await regras()).toContain('descanso-entre-jornadas:0');
    // Cobertura aprovada quando cabia; depois a escala da loja dela mudou e deixou de caber.
    await db.doc(`orgs/${org}/lojas/${loja1}/semanas/2026-12-27/linhas/ana`).delete();
    await db.doc(`orgs/${org}`).update({ modoEquipe: 'compartilhada' });
    await db.doc(`orgs/${org}/grupos/g`).set({ nome: 'Campinas', lojas: [loja1, loja2] });
    await db.doc(`orgs/${org}/lojas/${loja2}/config/atual`).update({ turnos: [tarde] });
    await rascunho(loja1, SEMANA, { ana: [F, F, F, F, F, T(), T()] });
    const { id } = await pedirCobertura(ctx('g2'), { org, lojaBase: loja1, lojaDestino: loja2, colaboradorId: 'ana', turnoId: 'tarde', setor: 'geral', dia: '2027-01-04' });
    await aprovarCobertura(ctx('sup'), { org, id });
    await rascunho(loja1, SEMANA, { ana: [F, F, T(), T(), T(), T(), F] });
    expect(await regras()).toEqual(['descanso-entre-jornadas:2']);
  });
  it('semana publicada fica congelada: mudar o turno em Loja só vale para rascunhos', async () => {
    const L = `orgs/${org}/lojas/${loja1}`;
    const OUTRA = '2027-01-10';
    await rascunho(loja1, SEMANA, { ana: cincoDias });
    await rascunho(loja1, OUTRA, { ana: cincoDias });
    await publicarSemana(ctx('g1'), { org, loja: loja1, semana: SEMANA });
    const publicada = (await db.doc(`${L}/semanas/${SEMANA}`).get()).data();
    const retrato = (await db.doc(`${L}/publicacoes/${SEMANA}_v1`).get()).data();
    expect(publicada?.retrato.turnos).toEqual([{ id: 'manha', nome: 'Manhã', codigo: 'M', inicio: '07:00', fim: '15:20', pausaMin: 60 }]);
    expect(retrato?.config).toEqual(publicada?.retrato);
    const minutos = async (semana: string) => {
      await atualizarResumo(db, org, loja1, semana, AGORA);
      return (await db.doc(`${L}/resumos/${semana}`).get()).get('minutosPorColaborador').ana as number;
    };
    expect(await minutos(SEMANA)).toBe(5 * 440);

    await db.doc(`${L}/config/atual`).update({ turnos: [{ id: 'manha', nome: 'Cedo', codigo: 'C', inicio: '06:00', fim: '12:00', pausaMin: 15 }] });
    expect((await db.doc(`${L}/semanas/${SEMANA}`).get()).data()).toEqual(publicada);
    expect(await minutos(SEMANA)).toBe(5 * 440); // publicada: igual
    expect(await minutos(OUTRA)).toBe(5 * 345); // rascunho: turno novo

    // Reabrir mantém os horários guardados, e publicar de novo também.
    const pedido = { org, loja: loja1, semana: SEMANA };
    await falha(atualizarHorarios(ctx('g1'), pedido), 'failed-precondition', 'Reabra com um motivo');
    await reabrirSemana(ctx('g1'), { ...pedido, motivo: 'Ana trocou a folga' });
    const { ferias: _ferias, ...semFerias } = publicada?.retrato as Record<string, unknown>;
    expect((await db.doc(`${L}/semanas/${SEMANA}`).get()).get('retrato')).toEqual(semFerias);
    expect(await minutos(SEMANA)).toBe(5 * 440);
    await publicarSemana(ctx('g1'), pedido);
    expect((await db.doc(`${L}/publicacoes/${SEMANA}_v2`).get()).get('config')).toEqual(retrato?.config);

    // Usar a configuração de hoje é uma escolha à parte, registrada; as versões publicadas ficam como eram.
    await reabrirSemana(ctx('g1'), { ...pedido, motivo: 'Novo horário da loja' });
    await falha(atualizarHorarios(ctx('g2'), pedido), 'permission-denied');
    await falha(atualizarHorarios(ctx('leit'), pedido), 'permission-denied');
    expect(await atualizarHorarios(ctx('g1'), pedido)).toEqual({ versao: 3 });
    await falha(atualizarHorarios(ctx('g1'), pedido), 'failed-precondition', 'já usa a configuração de hoje');
    expect(await minutos(SEMANA)).toBe(5 * 345);
    expect(await auditoria('para a configuração de hoje')).toHaveLength(1);
    await publicarSemana(ctx('g1'), pedido);
    expect((await db.doc(`${L}/publicacoes/${SEMANA}_v3`).get()).get('config.turnos')[0]).toMatchObject({ nome: 'Cedo', inicio: '06:00' });
    expect((await db.doc(`${L}/publicacoes/${SEMANA}_v1`).get()).data()).toEqual(retrato);
  });
  it('depois de 15/12/2027 o limite é 40h e 8h: o turno de 8h24 é recusado', async () => {
    await db.doc(`orgs/${org}/lojas/${loja1}/config/atual`).update({ turnos: [{ id: 'manha', nome: 'Manhã', codigo: 'M', inicio: '07:00', fim: '16:24', pausaMin: 60 }] });
    await rascunho(loja1, '2028-01-02', { ana: cincoDias });
    const e = await falha(publicarSemana(ctx('g1'), { org, loja: loja1, semana: '2028-01-02' }), 'failed-precondition');
    expect((e.details as { problemas: { mensagem: string }[] }).problemas.map(p => p.mensagem)).toContain('Seriam 42h na semana. O máximo é 40h.');
  });
  it('usa o pacote da semana: 40h na semana da virada (13/12/2027)', async () => {
    await rascunho(loja1, '2027-12-12', { ana: cincoDias });
    expect((await publicarSemana(ctx('g1'), { org, loja: loja1, semana: '2027-12-12' })).pacote).toBe('2026-12-40h');
  });
  it('quem não pode publicar: gerente de outra loja, leitura, loja suspensa, semana que não começa no domingo', async () => {
    await rascunho(loja1, SEMANA, { ana: cincoDias });
    await falha(publicarSemana(ctx('g2'), { org, loja: loja1, semana: SEMANA }), 'permission-denied');
    await falha(publicarSemana(ctx('leit'), { org, loja: loja1, semana: SEMANA }), 'permission-denied');
    await falha(publicarSemana(ctx('g1'), { org, loja: loja1, semana: '2027-01-05' }), 'invalid-argument', 'num domingo');
    await falha(publicarSemana(ctx('g1'), { org, loja: loja1, semana: '2027-01-04' }), 'invalid-argument', 'num domingo'); // a segunda, de antes de 27/12/2026
    await db.doc(`orgs/${org}/lojas/${loja1}`).update({ 'assinatura.status': 'suspensa' });
    await falha(publicarSemana(ctx('g1'), { org, loja: loja1, semana: SEMANA }), 'failed-precondition', 'está suspensa');
  });
  it('reabrir: motivo obrigatório, nova versão; a publicação anterior fica guardada', async () => {
    await rascunho(loja1, SEMANA, { ana: cincoDias });
    await publicarSemana(ctx('g1'), { org, loja: loja1, semana: SEMANA });
    await falha(reabrirSemana(ctx('g1'), { org, loja: loja1, semana: SEMANA, motivo: '' }), 'invalid-argument', 'motivo');
    expect(await reabrirSemana(ctx('g1'), { org, loja: loja1, semana: SEMANA, motivo: 'Ana trocou a folga' })).toEqual({ versao: 2 });
    expect((await db.doc(`orgs/${org}/lojas/${loja1}/semanas/${SEMANA}`).get()).data()).toMatchObject({ status: 'rascunho', versao: 2, motivoReabertura: 'Ana trocou a folga' });
    await publicarSemana(ctx('g1'), { org, loja: loja1, semana: SEMANA });
    const pubs = (await db.collection(`orgs/${org}/lojas/${loja1}/publicacoes`).get()).docs.map(d => d.id).sort();
    expect(pubs).toEqual([`${SEMANA}_v1`, `${SEMANA}_v2`]);
    expect((await db.doc(`orgs/${org}/lojas/${loja1}/publicacoes/${SEMANA}_v2`).get()).get('motivo')).toBe('Ana trocou a folga');
    await falha(reabrirSemana(ctx('g1'), { org, loja: loja2, semana: SEMANA, motivo: 'x' }), 'permission-denied');
  });
});

describe('semana anterior às regras da 5x2', () => {
  const ANTES = '2026-12-07';
  beforeEach(montarEmpresa);
  it('não publica nem reabre, com a explicação, e o resumo guardado não muda', async () => {
    await rascunho(loja1, ANTES, { ana: cincoDias });
    await falha(publicarSemana(ctx('g1'), { org, loja: loja1, semana: ANTES }), 'failed-precondition', 'só para consulta');
    await db.doc(`orgs/${org}/lojas/${loja1}/semanas/${ANTES}`).update({ status: 'publicada' });
    await falha(reabrirSemana(ctx('g1'), { org, loja: loja1, semana: ANTES, motivo: 'x' }), 'failed-precondition', 'só para consulta');
    const resumo = db.doc(`orgs/${org}/lojas/${loja1}/resumos/${ANTES}`);
    await resumo.set({ semana: ANTES, status: 'publicada' });
    await atualizarResumo(db, org, loja1, ANTES, AGORA);
    expect((await resumo.get()).data()).toEqual({ semana: ANTES, status: 'publicada' });
  });
});

describe('gerarResumo', () => {
  beforeEach(montarEmpresa);
  it('resume horas, alertas, bloqueios e status da semana', async () => {
    await rascunho(loja1, SEMANA, { ana: cincoDias, bruno: [F, T(), T(), T(), T(), T(), T()] });
    await atualizarResumo(db, org, loja1, SEMANA, AGORA);
    expect((await db.doc(`orgs/${org}/lojas/${loja1}/resumos/${SEMANA}`).get()).data()).toMatchObject({
      semana: SEMANA, status: 'rascunho', minutosPorColaborador: { ana: 2200, bruno: 2640 }, bloqueios: 2, alertas: 0, coberturas: 0,
    });
  });
  it('semana sem escala fica "vazia"', async () => {
    await atualizarResumo(db, org, loja1, '2027-01-10', AGORA);
    expect((await db.doc(`orgs/${org}/lojas/${loja1}/resumos/2027-01-10`).get()).get('status')).toBe('vazia');
  });
  it('semana gravada quando começava na segunda (de 28/12/2026 em diante): não faz resumo', async () => {
    await rascunho(loja1, '2027-01-04', { ana: cincoDias });
    expect(await atualizarResumo(db, org, loja1, '2027-01-04', AGORA)).toBe('semana-antiga');
    expect((await db.doc(`orgs/${org}/lojas/${loja1}/resumos/2027-01-04`).get()).exists).toBe(false);
  });
  it('publicar, reabrir e atualizar só aceitam a semana que começa no domingo', async () => {
    for (const semana of ['2026-12-28', '2027-01-04', '2027-01-09']) {
      const pedido = { org, loja: loja1, semana, motivo: 'Teste da semana' };
      for (const f of [publicarSemana, reabrirSemana]) await expect(f(ctx('g1'), pedido)).rejects.toThrow('A semana precisa começar num domingo.');
    }
  });

  describe('muitas linhas gravadas de uma vez', () => {
    const ref = () => db.doc(`orgs/${org}/lojas/${loja1}/resumos/${SEMANA}`);
    const linha = (id: string) => db.doc(`orgs/${org}/lojas/${loja1}/semanas/${SEMANA}/linhas/${id}`);
    const gravadaEm = async (id: string) => {
      const t = (await linha(id).get()).updateTime;
      if (!t) throw new Error(`linha ${id} não existe`);
      return t;
    };

    it('80 gatilhos da mesma gravação: um calcula e os outros não refazem a conta', async () => {
      await rascunho(loja1, SEMANA, { ana: cincoDias, bruno: cincoDias });
      const quando = await gravadaEm('bruno');
      expect(await atualizarResumo(db, org, loja1, SEMANA, AGORA, quando)).toBe('calculado');
      const depois = await Promise.all(Array.from({ length: 79 }, () => atualizarResumo(db, org, loja1, SEMANA, AGORA, quando)));
      expect(new Set(depois)).toEqual(new Set(['ja-atualizado']));
      expect((await ref().get()).get('minutosPorColaborador')).toEqual({ ana: 2200, bruno: 2200 });
    });

    it('linha gravada depois do último cálculo: calcula de novo e o resumo mostra a mudança', async () => {
      await rascunho(loja1, SEMANA, { ana: cincoDias, bruno: cincoDias });
      await atualizarResumo(db, org, loja1, SEMANA, AGORA, await gravadaEm('bruno'));
      await linha('bruno').update({ dias: [F, T(), T(), T(), T(), T(), T()] });
      expect(await atualizarResumo(db, org, loja1, SEMANA, AGORA, await gravadaEm('bruno'))).toBe('calculado');
      expect((await ref().get()).get('minutosPorColaborador')).toEqual({ ana: 2200, bruno: 2640 });
    });

    it('um cálculo mais velho que termina depois não apaga o mais novo', async () => {
      await rascunho(loja1, SEMANA, { ana: cincoDias });
      const futuro = Timestamp.fromMillis(Date.now() + 3_600_000);
      await ref().set({ semana: SEMANA, lidoEm: futuro, minutosPorColaborador: { ana: 1 } });
      expect(await atualizarResumo(db, org, loja1, SEMANA, AGORA)).toBe('outro-mais-novo');
      expect((await ref().get()).get('minutosPorColaborador')).toEqual({ ana: 1 });
    });
  });
});

describe('pedirCobertura e aprovarCobertura', () => {
  const pedido = (dia = '2027-01-09') => ({ org, lojaBase: loja1, lojaDestino: loja2, colaboradorId: 'ana', turnoId: 'manha', setor: 'geral', dia });
  beforeEach(async () => {
    await montarEmpresa();
    await db.doc(`orgs/${org}/grupos/g`).set({ nome: 'Campinas', lojas: [loja1, loja2] });
  });

  it('só no modo compartilhada e entre lojas do mesmo grupo', async () => {
    await falha(pedirCobertura(ctx('g2'), pedido()), 'failed-precondition', 'compartilhada');
    await db.doc(`orgs/${org}`).update({ modoEquipe: 'compartilhada' });
    await db.doc(`orgs/${org}/grupos/g`).set({ nome: 'Campinas', lojas: [loja2] });
    // Loja fora do grupo: a mesma resposta de quem não está disponível (achado 1.1).
    await falha(pedirCobertura(ctx('g2'), pedido()), 'failed-precondition', 'não está disponível');
    await falha(pedirCobertura(ctx('g2'), { ...pedido(), setor: '' }), 'invalid-argument', 'setor');
    await falha(pedirCobertura(ctx('g1'), pedido()), 'permission-denied'); // g1 não é da loja de destino
  });

  it('aprova rodando o motor nas duas lojas e atualiza a jornada', async () => {
    await db.doc(`orgs/${org}`).update({ modoEquipe: 'compartilhada' });
    await rascunho(loja1, SEMANA, { ana: [F, T(), T(), T(), T(), F, F] });
    const { id } = await pedirCobertura(ctx('g2'), pedido());
    await falha(aprovarCobertura(ctx('g2'), { org, id }), 'permission-denied'); // gerente não aprova
    await falha(aprovarCobertura(ctx('dono'), { org, id: 'nao-existe' }), 'not-found');
    expect(await aprovarCobertura(ctx('sup'), { org, id })).toEqual({ status: 'aprovada' });
    expect((await db.doc(`orgs/${org}/coberturas/${id}`).get()).get('status')).toBe('aprovada');
    expect((await db.doc(`orgs/${org}/jornadas/${loja1}_ana_${SEMANA}`).get()).data()).toMatchObject({
      colaboradorId: 'ana', lojaBase: loja1, semana: SEMANA, minutosPorLoja: { [loja2]: 440 },
      dias: [{ data: '2027-01-09', lojaId: loja2, inicio: '07:00', fim: '15:20', pausaMin: 60 }],
    });
    await falha(aprovarCobertura(ctx('sup'), { org, id }), 'failed-precondition', 'já foi respondida');
  });

  it('a loja que recebe vê quem vem: nome, função, loja de origem e turno ficam na cobertura', async () => {
    await db.doc(`orgs/${org}`).update({ modoEquipe: 'compartilhada' });
    await rascunho(loja1, SEMANA, { ana: [F, T(), T(), T(), T(), F, F] });
    const { id } = await pedirCobertura(ctx('g2'), pedido());
    const ver = async () => (await db.doc(`orgs/${org}/coberturas/${id}`).get()).data();
    const pessoa = { nome: 'Ana Souza', funcao: 'Caixa', nomeLojaBase: 'Centro' };
    await falha(pedirCobertura(ctx('g2'), { ...pedido(), setor: 'padaria' }), 'not-found', 'Setor');
    expect(await ver()).toMatchObject({ ...pessoa, setor: 'geral', status: 'pedida', turno: { nome: 'Manhã', inicio: '07:00', fim: '15:20', pausaMin: 60 } });
    // O turno mudou entre o pedido e a aprovação: vale o horário de quando foi aprovada, igual ao da jornada.
    await db.doc(`orgs/${org}/lojas/${loja2}/config/atual`).update({ turnos: [{ id: 'manha', nome: 'Cedo', codigo: 'C', inicio: '08:00', fim: '16:20', pausaMin: 60 }] });
    await aprovarCobertura(ctx('sup'), { org, id });
    expect(await ver()).toMatchObject({ ...pessoa, status: 'aprovada', turno: { nome: 'Cedo', inicio: '08:00', fim: '16:20', pausaMin: 60 } });
    expect((await db.doc(`orgs/${org}/jornadas/${loja1}_ana_${SEMANA}`).get()).get('dias')[0]).toMatchObject({ inicio: '08:00', fim: '16:20' });
  });

  it('cobertura numa semana já publicada usa o horário com que ela foi publicada', async () => {
    await db.doc(`orgs/${org}`).update({ modoEquipe: 'compartilhada' });
    await rascunho(loja1, SEMANA, { ana: [F, T(), T(), T(), T(), F, F] });
    await rascunho(loja2, SEMANA, { bruno: cincoDias });
    await publicarSemana(ctx('g2'), { org, loja: loja2, semana: SEMANA });
    await db.doc(`orgs/${org}/lojas/${loja2}/config/atual`).update({ turnos: [{ id: 'manha', nome: 'Cedo', codigo: 'C', inicio: '05:00', fim: '13:20', pausaMin: 60 }] });
    const { id } = await pedirCobertura(ctx('g2'), pedido());
    await aprovarCobertura(ctx('sup'), { org, id });
    expect((await db.doc(`orgs/${org}/coberturas/${id}`).get()).get('turno.inicio')).toBe('07:00');
  });

  it('recusa aprovar se a pessoa ficar fora da regra (6º dia na semana)', async () => {
    await db.doc(`orgs/${org}`).update({ modoEquipe: 'compartilhada' });
    await rascunho(loja1, SEMANA, { ana: cincoDias });
    const { id } = await pedirCobertura(ctx('g2'), pedido());
    const e = await falha(aprovarCobertura(ctx('dono'), { org, id }), 'failed-precondition', 'fora da regra');
    expect((e.details as { problemas: { regra: string }[] }).problemas.map(p => p.regra)).toEqual(expect.arrayContaining(['regime-5x2']));
    expect((await db.doc(`orgs/${org}/coberturas/${id}`).get()).get('status')).toBe('pedida');
    expect((await db.doc(`orgs/${org}/jornadas/${loja1}_ana_${SEMANA}`).get()).exists).toBe(false);
  });

  it('recusa aprovar cobertura num turno com intervalo abaixo do mínimo', async () => {
    await db.doc(`orgs/${org}`).update({ modoEquipe: 'compartilhada' });
    await db.doc(`orgs/${org}/lojas/${loja2}/config/atual`).update({ turnos: [{ id: 'manha', nome: 'Manhã', codigo: 'M', inicio: '07:00', fim: '15:00', pausaMin: 30 }] });
    await rascunho(loja1, SEMANA, { ana: [F, T(), T(), T(), T(), F, F] });
    const { id } = await pedirCobertura(ctx('g2'), pedido());
    const e = await falha(aprovarCobertura(ctx('dono'), { org, id }), 'failed-precondition', 'fora da regra');
    expect((e.details as { problemas: { regra: string }[] }).problemas.map(p => p.regra)).toEqual(['turno-pausa-minima']);
  });

  it('recusa aprovar se o descanso entre jornadas não fechar na loja de destino', async () => {
    await db.doc(`orgs/${org}`).update({ modoEquipe: 'compartilhada' });
    await db.doc(`orgs/${org}/lojas/${loja2}/config/atual`).update({
      turnos: [{ id: 'noite', nome: 'Noite', codigo: 'N', inicio: '22:00', fim: '06:00', pausaMin: 60 }],
    });
    await rascunho(loja1, SEMANA, { ana: [F, T(), T(), T(), T(), F, F] }); // quinta às 7h na loja 1
    const { id } = await pedirCobertura(ctx('g2'), { ...pedido('2027-01-06'), turnoId: 'noite' }); // quarta 22h às 6h
    const e = await falha(aprovarCobertura(ctx('dono'), { org, id }), 'failed-precondition');
    expect((e.details as { problemas: { regra: string }[] }).problemas.map(p => p.regra)).toContain('descanso-entre-jornadas');
  });

  it('o resumo da loja de destino conta a cobertura aprovada; recusar também é registrado', async () => {
    await db.doc(`orgs/${org}`).update({ modoEquipe: 'compartilhada' });
    await rascunho(loja1, SEMANA, { ana: [F, T(), T(), T(), T(), F, F] });
    const { id } = await pedirCobertura(ctx('g2'), pedido());
    await aprovarCobertura(ctx('dono'), { org, id });
    await atualizarResumo(db, org, loja2, SEMANA, AGORA);
    expect((await db.doc(`orgs/${org}/lojas/${loja2}/resumos/${SEMANA}`).get()).get('coberturas')).toBe(1);
    const outro = await pedirCobertura(ctx('g2'), pedido('2027-01-08'));
    expect(await aprovarCobertura(ctx('dono'), { org, id: outro.id, aprovar: false, motivo: 'Já resolvido' })).toEqual({ status: 'recusada' });
    expect(await auditoria('recusou a cobertura de Ana Souza')).toHaveLength(1);

  });
});

describe('cancelarCobertura', () => {
  const pedido = (dia = '2027-01-09') => ({ org, lojaBase: loja1, lojaDestino: loja2, colaboradorId: 'ana', turnoId: 'manha', setor: 'geral', dia });
  const cancelar = (uid: string, id: string, motivo = 'A equipe da loja voltou') => cancelarCobertura(ctx(uid), { org, id, motivo });
  const ver = async (id: string) => (await db.doc(`orgs/${org}/coberturas/${id}`).get()).data();
  const jornada = async () => (await db.doc(`orgs/${org}/jornadas/${loja1}_ana_${SEMANA}`).get()).data();
  beforeEach(async () => {
    await montarEmpresa();
    await db.doc(`orgs/${org}`).update({ modoEquipe: 'compartilhada' });
    await db.doc(`orgs/${org}/grupos/g`).set({ nome: 'Campinas', lojas: [loja1, loja2] });
    await rascunho(loja1, SEMANA, { ana: [F, T(), T(), T(), F, F, F] });
  });

  it('pedido sem resposta: quem gere a loja que pediu cancela; a loja da pessoa e a leitura não', async () => {
    const { id } = await pedirCobertura(ctx('g2'), pedido());
    await falha(cancelar('g1', id), 'permission-denied', 'loja que pediu');
    await falha(cancelar('leit', id), 'permission-denied');
    await falha(cancelar('g2', id, ' '), 'invalid-argument', 'motivo');
    expect(await cancelar('g2', id)).toEqual({ status: 'cancelada', publicadas: [] });
    expect(await ver(id)).toMatchObject({ status: 'cancelada', motivo: 'A equipe da loja voltou', canceladaPor: 'g2', nomeLojaDestino: 'Bairro' });
    await falha(cancelar('g2', id), 'failed-precondition', 'já foi recusada ou cancelada');
    await falha(aprovarCobertura(ctx('sup'), { org, id }), 'failed-precondition', 'já foi respondida');
  });

  it('aprovada: só o dono ou o supervisor das duas lojas; tira só aquele dia das horas da pessoa', async () => {
    const [sexta, sabado] = [await pedirCobertura(ctx('g2'), pedido('2027-01-08')), await pedirCobertura(ctx('g2'), pedido())];
    for (const x of [sexta, sabado]) await aprovarCobertura(ctx('sup'), { org, id: x.id });
    expect((await jornada())?.minutosPorLoja).toEqual({ [loja2]: 880 });
    await falha(cancelar('g2', sexta.id), 'permission-denied', 'supervisor das duas lojas');
    await db.doc(`orgs/${org}/members/sup`).update({ lojas: [loja2] });
    await falha(cancelar('sup', sexta.id), 'permission-denied', 'supervisor das duas lojas');
    await db.doc(`orgs/${org}/members/sup`).update({ lojas: [loja1, loja2] });
    await cancelar('sup', sexta.id);
    expect(await jornada()).toMatchObject({ minutosPorLoja: { [loja2]: 440 }, dias: [{ data: '2027-01-09' }] });
    await cancelar('dono', sabado.id);
    expect(await jornada()).toBeUndefined();
    expect((await horasEmOutrasLojas(ctx('g1'), { org, loja: loja1, semana: SEMANA })).semanas).toEqual({});
  });

  it('as duas lojas são avisadas, e quem cancela fica sabendo quais semanas já estão publicadas', async () => {
    await rascunho(loja2, SEMANA, { bruno: cincoDias });
    const { id } = await pedirCobertura(ctx('g2'), pedido());
    await aprovarCobertura(ctx('sup'), { org, id });
    await publicarSemana(ctx('g2'), { org, loja: loja2, semana: SEMANA });
    expect(await cancelar('sup', id)).toEqual({ status: 'cancelada', publicadas: ['Bairro'] });
    const registros = (await db.collection(`orgs/${org}/auditoria`).get()).docs.map(d => d.data()).filter(r => String(r.oQue).startsWith('cancelou a cobertura de Ana Souza'));
    expect(registros.map(r => r.lojaId as string).sort()).toEqual([loja1, loja2].sort());
    await atualizarResumo(db, org, loja2, SEMANA, AGORA);
    expect((await db.doc(`orgs/${org}/lojas/${loja2}/resumos/${SEMANA}`).get()).get('coberturas')).toBe(0);
    // Sem cobertura de hoje em diante, dá para voltar ao modo independentes.
    expect(await alterarModoEquipe(ctx('dono'), { org, modo: 'independentes' })).toEqual({ modo: 'independentes' });
  });

  it('turno que já começou ou já passou não é cancelado: as horas foram trabalhadas', async () => {
    const { id } = await pedirCobertura(ctx('g2'), pedido());
    await aprovarCobertura(ctx('sup'), { org, id });
    const em = (agora: string) => cancelarCobertura({ ...ctx('sup'), agora: new Date(agora) }, { org, id, motivo: 'x' });
    await falha(em('2027-01-10T12:00:00Z'), 'failed-precondition', 'já começou ou já passou');
    await falha(em('2027-01-09T10:00:00Z'), 'failed-precondition', 'já começou ou já passou'); // 7h em São Paulo
    expect((await em('2027-01-09T09:59:00Z')).status).toBe('cancelada');
  });

  it('loja suspensa: não cancela, seja qual for das duas', async () => {
    const { id } = await pedirCobertura(ctx('g2'), pedido());
    await aprovarCobertura(ctx('sup'), { org, id });
    for (const loja of [loja1, loja2]) {
      await db.doc(`orgs/${org}/lojas/${loja}`).update({ 'assinatura.status': 'suspensa' });
      await falha(cancelar('dono', id), 'failed-precondition', 'só para consulta');
      await db.doc(`orgs/${org}/lojas/${loja}`).update({ 'assinatura.status': 'ativa' });
    }
    expect((await ver(id))?.status).toBe('aprovada');
  });
});

describe('férias por período', () => {
  const S2 = '2027-01-10';
  const S3 = '2027-01-17';
  const ferias = (extra: object = {}) => ({ org, loja: loja1, colaboradorId: 'ana', inicio: '2027-01-07', fim: '2027-01-19', ...extra });
  const semana = async (s: string) => (await db.doc(`orgs/${org}/lojas/${loja1}/semanas/${s}`).get()).data();
  const minutos = async (s: string) => {
    await atualizarResumo(db, org, loja1, s, AGORA);
    return (await db.doc(`orgs/${org}/lojas/${loja1}/resumos/${s}`).get()).get('minutosPorColaborador').ana as number;
  };
  beforeEach(async () => {
    await montarEmpresa();
    for (const s of [SEMANA, S2, S3]) await rascunho(loja1, s, { ana: cincoDias, bruno: cincoDias });
  });

  it('valem nas três semanas que o período toca, sem mudar a linha gravada; cancelar devolve a escala', async () => {
    const linha = () => db.doc(`orgs/${org}/lojas/${loja1}/semanas/${SEMANA}/linhas/ana`).get().then(d => d.data());
    const antes = await linha();
    const r = await marcarFerias(ctx('g1'), ferias());
    expect(r).toMatchObject({ reabertas: [], passadas: [], coberturas: [] });
    expect([await minutos(SEMANA), await minutos(S2), await minutos(S3)]).toEqual([3 * 440, 0, 3 * 440]); // seg a qua; nada; qua a sex
    expect(await linha()).toEqual(antes);
    expect(await auditoria('marcou férias de Ana Souza')).toHaveLength(1);
    await cancelarFerias(ctx('sup'), { org, loja: loja1, id: r.id });
    expect([await minutos(SEMANA), await minutos(S2), await minutos(S3)]).toEqual([5 * 440, 5 * 440, 5 * 440]);
    expect(await auditoria('cancelou as férias de Ana Souza')).toHaveLength(1);
  });

  it('semana publicada: pede o ok, reabre com o motivo e a versão publicada fica guardada', async () => {
    await publicarSemana(ctx('g1'), { org, loja: loja1, semana: S2 });
    const e = await falha(marcarFerias(ctx('g1'), ferias()), 'failed-precondition', '1 semana publicada');
    expect(e.details).toEqual({ semanasPublicadas: [S2] });
    expect((await db.collection(`orgs/${org}/lojas/${loja1}/ferias`).get()).size).toBe(0); // recusou tudo

    const r = await marcarFerias(ctx('g1'), ferias({ reabrir: true }));
    expect(r.reabertas).toEqual([S2]);
    expect((await semana(S2))?.retrato).toMatchObject({ turnos: [{ id: 'manha', inicio: '07:00' }] }); // mantém os horários
    expect((await semana(S2))?.retrato.ferias).toBeUndefined();
    expect(await minutos(S2)).toBe(0); // e já usa as férias novas
    expect(await semana(S2)).toMatchObject({ status: 'rascunho', versao: 2, motivoReabertura: 'Férias de Ana Souza, de 07/01/2027 a 19/01/2027' });
    expect((await db.doc(`orgs/${org}/lojas/${loja1}/publicacoes/${S2}_v1`).get()).get('linhas.ana')).toEqual(cincoDias);

    // Publicada de novo, guarda as férias: cancelar depois também pede o ok.
    await publicarSemana(ctx('g1'), { org, loja: loja1, semana: S2 });
    expect((await semana(S2))?.retrato.ferias).toEqual({ ana: [0, 1, 2, 3, 4, 5, 6] });
    expect((await db.doc(`orgs/${org}/lojas/${loja1}/publicacoes/${S2}_v2`).get()).get('linhas.ana')[0]).toMatchObject({ tipo: 'AUSENCIA', ferias: true });
    await falha(cancelarFerias(ctx('g1'), { org, loja: loja1, id: r.id }), 'failed-precondition', '1 semana publicada');
    expect((await cancelarFerias(ctx('g1'), { org, loja: loja1, id: r.id, reabrir: true })).reabertas).toEqual([S2]);
  });

  it('semana publicada que já passou não muda', async () => {
    await publicarSemana(ctx('g1'), { org, loja: loja1, semana: SEMANA });
    const depois = { ...ctx('g1'), agora: new Date('2027-01-13T15:00:00Z') };
    expect(await marcarFerias(depois, ferias())).toMatchObject({ reabertas: [], passadas: [SEMANA] });
    expect((await semana(SEMANA))?.status).toBe('publicada');
    expect(await minutos(SEMANA)).toBe(5 * 440);
  });

  it('recusa período inválido, em cima de outro, pessoa de fora, papel leitura e gerente de outra loja', async () => {
    await falha(marcarFerias(ctx('g1'), ferias({ fim: '2027-01-01' })), 'invalid-argument', 'depois do início');
    await falha(marcarFerias(ctx('g1'), ferias({ fim: '2027-02-06' })), 'invalid-argument', 'no máximo 30 dias');
    await falha(marcarFerias(ctx('g1'), ferias({ colaboradorId: 'ninguem' })), 'not-found');
    await falha(marcarFerias(ctx('leit'), ferias()), 'permission-denied');
    await falha(marcarFerias(ctx('g2'), ferias()), 'permission-denied');
    await marcarFerias(ctx('g1'), ferias({ fim: '2027-02-05' })); // 30 dias certos
    await falha(marcarFerias(ctx('g1'), ferias({ inicio: '2027-02-05', fim: '2027-02-10' })), 'already-exists', 'já tem férias');
    await marcarFerias(ctx('g1'), ferias({ inicio: '2027-02-06', fim: '2027-02-10' }));
    await db.doc(`orgs/${org}/lojas/${loja1}`).update({ 'assinatura.status': 'suspensa' });
    await falha(marcarFerias(ctx('g1'), ferias({ inicio: '2027-05-01', fim: '2027-05-09' })), 'failed-precondition', 'só para consulta');
  });

  it('de férias não dá para cobrir outra loja; cobertura já aprovada é avisada', async () => {
    await db.doc(`orgs/${org}`).update({ modoEquipe: 'compartilhada' });
    await db.doc(`orgs/${org}/grupos/g`).set({ nome: 'Campinas', lojas: [loja1, loja2] });
    await rascunho(loja1, SEMANA, { ana: [F, T(), T(), T(), T(), F, F] });
    const pedido = { org, lojaBase: loja1, lojaDestino: loja2, colaboradorId: 'ana', turnoId: 'manha', setor: 'geral' };
    const { id } = await pedirCobertura(ctx('g2'), { ...pedido, dia: '2027-01-09' });
    const outra = await pedirCobertura(ctx('g2'), { ...pedido, dia: '2027-01-15' });
    await aprovarCobertura(ctx('sup'), { org, id });
    expect((await marcarFerias(ctx('g1'), ferias())).coberturas).toEqual(['2027-01-09']);
    await falha(aprovarCobertura(ctx('sup'), { org, id: outra.id }), 'failed-precondition', 'de férias');
    await falha(pedirCobertura(ctx('g2'), { ...pedido, dia: '2027-01-12' }), 'failed-precondition', 'não está disponível'); // quem pede não fica sabendo das férias (achado 1.1)
  });
});

describe('horasEmOutrasLojas', () => {
  beforeEach(async () => {
    await montarEmpresa();
    await db.doc(`orgs/${org}`).update({ modoEquipe: 'compartilhada' });
    await db.doc(`orgs/${org}/grupos/g`).set({ nome: 'Campinas', lojas: [loja1, loja2] });
    await rascunho(loja1, SEMANA, { ana: [F, T(), T(), T(), T(), F, F] });
    const { id } = await pedirCobertura(ctx('g2'), { org, lojaBase: loja1, lojaDestino: loja2, colaboradorId: 'ana', turnoId: 'manha', setor: 'geral', dia: '2027-01-09' });
    await aprovarCobertura(ctx('dono'), { org, id });
  });

  it('gerente da loja A recebe só o total de minutos e os dias na outra loja, sem nenhum dado da loja B', async () => {
    const r = await horasEmOutrasLojas(ctx('g1'), { org, loja: loja1, semana: SEMANA });
    expect(r).toEqual({ semanas: { [SEMANA]: { ana: { minutos: 440, dias: [{ data: '2027-01-09', minutos: 440 }] } } } });
    // Nada que identifique a outra loja: nem o id, nem horário, nem turno.
    const texto = JSON.stringify(r);
    for (const proibido of [loja2, 'Bairro', 'manha', 'Manhã', '07:00', '15:20']) expect(texto).not.toContain(proibido);
  });

  it('quem não tem a loja A não recebe nada; a loja B não vê as horas da pessoa da A', async () => {
    await falha(horasEmOutrasLojas(ctx('g2'), { org, loja: loja1, semana: SEMANA }), 'permission-denied');
    expect(await horasEmOutrasLojas(ctx('g2'), { org, loja: loja2, semana: SEMANA })).toEqual({ semanas: {} });
    await falha(horasEmOutrasLojas(ctx('g1'), { org, loja: loja1, semana: '2027-01-05' }), 'invalid-argument');
  });

  it('no modo independentes devolve vazio', async () => {
    await db.doc(`orgs/${org}`).update({ modoEquipe: 'independentes' });
    expect(await horasEmOutrasLojas(ctx('g1'), { org, loja: loja1, semana: SEMANA })).toEqual({ semanas: {} });
  });
});

describe('loja suspensa ou cancelada fica só em leitura', () => {
  const statusDe = (loja: string, status: string) => db.doc(`orgs/${org}/lojas/${loja}`).update({ 'assinatura.status': status });
  const pedido = { lojaBase: '', lojaDestino: '', colaboradorId: 'ana', turnoId: 'manha', setor: 'geral', dia: '2027-01-09' };
  beforeEach(async () => {
    await montarEmpresa();
    await db.doc(`orgs/${org}`).update({ modoEquipe: 'compartilhada' });
    await db.doc(`orgs/${org}/grupos/g`).set({ nome: 'Campinas', lojas: [loja1, loja2] });
    Object.assign(pedido, { org, lojaBase: loja1, lojaDestino: loja2 });
  });

  for (const status of ['suspensa', 'cancelada']) {
    it(`${status}: não publica e não reabre; a outra loja segue normal`, async () => {
      await rascunho(loja1, SEMANA, { ana: cincoDias });
      await rascunho(loja2, SEMANA, { ana: cincoDias });
      await publicarSemana(ctx('dono'), { org, loja: loja1, semana: SEMANA });
      await statusDe(loja1, status);
      await falha(reabrirSemana(ctx('dono'), { org, loja: loja1, semana: SEMANA, motivo: 'x' }), 'failed-precondition', 'só para consulta');
      await falha(publicarSemana(ctx('dono'), { org, loja: loja1, semana: '2027-01-10' }), 'failed-precondition', 'só para consulta');
      expect((await publicarSemana(ctx('dono'), { org, loja: loja2, semana: SEMANA })).publicacaoId).toBe(`${SEMANA}_v1`);
      expect((await db.doc(`orgs/${org}/lojas/${loja1}/semanas/${SEMANA}`).get()).get('status')).toBe('publicada');
    });

    it(`${status}: não pede cobertura, seja a loja que precisa ou a loja da pessoa`, async () => {
      await statusDe(loja2, status);
      await falha(pedirCobertura(ctx('dono'), pedido), 'failed-precondition', 'só para consulta');
      await statusDe(loja2, 'ativa');
      await statusDe(loja1, status);
      await falha(pedirCobertura(ctx('dono'), pedido), 'failed-precondition', 'só para consulta');
    });

    it(`${status}: não aprova cobertura já pedida, seja qual for das duas lojas`, async () => {
      await rascunho(loja1, SEMANA, { ana: [F, T(), T(), T(), T(), F, F] });
      for (const loja of [loja1, loja2]) {
        const { id } = await pedirCobertura(ctx('dono'), pedido);
        await statusDe(loja, status);
        await falha(aprovarCobertura(ctx('dono'), { org, id }), 'failed-precondition', 'só para consulta');
        expect((await db.doc(`orgs/${org}/coberturas/${id}`).get()).get('status')).toBe('pedida');
        await statusDe(loja, 'ativa');
      }
    });
  }
});
