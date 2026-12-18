// Uma conta ATIVA em duas empresas (o dono do Santana e da Panini, cada uma com o seu CNPJ): o cadastro pelo
// admin, o aceite das duas e o isolamento nas funções. Cada função confere o papel na empresa que vem no
// pedido (exigirPapel lê orgs/{org}/members/{uid}); nada de uma empresa vale na outra.
import { beforeEach, describe, expect, it } from 'vitest';
import { disponiveisParaCobrir, pedirCobertura } from '../src/coberturas.js';
import { criarEmpresa } from '../src/empresa.js';
import { criarLoja } from '../src/lojas.js';
import { aceitarConvite, alterarAcesso, convidarMembro } from '../src/membros.js';
import { publicarSemana } from '../src/publicar.js';
import { aceitar, ctx, ctxAdmin, db, emailsEnviados, falha, limpar, usuario } from './ambiente.js';

const loja = (nome: string) => ({ nome, cidade: 'Gravatá', cidadeId: 'gravatá', uf: 'PE', segmento: 'comercio' });
const EMAIL = 'dono.duas@teste.com';
const DIA = '2027-01-09';
const pessoa = (nome: string) => ({ nome, funcao: 'Caixa', setor: 'geral', turnoPadrao: 'manha', sexo: 'F', consentimentoWhatsApp: false, ativo: true, historicoLojas: [] });

let A = '';
let B = '';
let lojaA = '';
let lojaB = '';
let dono = '';

/** Como no domingo: o admin cria as duas empresas com o mesmo e-mail, e o dono aceita os dois convites. */
async function montar(): Promise<void> {
  await limpar();
  const a = await criarEmpresa(ctxAdmin(), { nome: 'Supermercados Santana', cnpjRaiz: '11111111', loja: loja('Santana Loja 01'), dono: { email: EMAIL, nome: 'Dono' } });
  const b = await criarEmpresa(ctxAdmin(), { nome: 'Panini Delicatessen & Bistrô', cnpjRaiz: '22222222', loja: loja('Panini Gravatá'), dono: { email: EMAIL, nome: 'Dono' } });
  ({ org: A, lojaId: lojaA, donoUid: dono } = a);
  ({ org: B, lojaId: lojaB } = b);
  expect(b.donoUid).toBe(dono);
  await aceitar(dono, A);
  await aceitarConvite(ctx(dono), { org: B });
  for (const [org, l, nome] of [[A, lojaA, 'Pessoa de A'], [B, lojaB, 'Pessoa de B']] as const) {
    await db.doc(`orgs/${org}/lojas/${l}/colaboradores/p1`).set(pessoa(nome));
  }
}

describe('o mesmo dono em duas empresas', () => {
  beforeEach(montar);

  it('o cadastro reaproveita a conta: um uid só, um link de senha por empresa (o e-mail ainda não estava confirmado) e o dono ativo nas duas depois de aceitar', async () => {
    expect(emailsEnviados).toEqual([EMAIL, EMAIL]);
    for (const org of [A, B]) {
      const m = (await db.doc(`orgs/${org}/members/${dono}`).get()).data();
      expect(m).toMatchObject({ papel: 'dono', ativo: true, email: EMAIL });
      expect(m?.convitePendente).toBeUndefined();
    }
  });

  it('com o e-mail já confirmado, a segunda empresa não manda e-mail: o convite só aparece ao entrar de novo', async () => {
    await limpar();
    await usuario('ja-usa', 'ja.usa@teste.com');
    await criarEmpresa(ctxAdmin(), { nome: 'Uma', loja: loja('U1'), dono: { email: 'ja.usa@teste.com', nome: 'Já usa' } });
    await criarEmpresa(ctxAdmin(), { nome: 'Outra', loja: loja('O1'), dono: { email: 'ja.usa@teste.com', nome: 'Já usa' } });
    expect(emailsEnviados).toEqual([]);
  });

  it('o dono age em cada empresa pelo id dela: loja nova e convite vão para a empresa pedida, e não para a outra', async () => {
    const { lojaId } = await criarLoja(ctx(dono), { org: B, loja: loja('Panini Caruaru') });
    expect((await db.doc(`orgs/${B}/lojas/${lojaId}`).get()).exists).toBe(true);
    expect((await db.doc(`orgs/${A}/lojas/${lojaId}`).get()).exists).toBe(false);
    const { uid } = await convidarMembro(ctx(dono), { org: A, email: 'gerente.a@teste.com', nome: 'Gerente A', papel: 'gerente', lojas: [lojaA] });
    expect((await db.doc(`orgs/${A}/members/${uid}`).get()).exists).toBe(true);
    expect((await db.doc(`orgs/${B}/members/${uid}`).get()).exists).toBe(false);
  });

  it('cobertura não atravessa empresas, nem com o id da loja da outra empresa no grupo', async () => {
    await db.doc(`orgs/${A}`).update({ modoEquipe: 'compartilhada' });
    await db.doc(`orgs/${A}/grupos/g`).set({ nome: 'Misturado', lojas: [lojaA, lojaB] });
    await falha(pedirCobertura(ctx(dono), { org: A, lojaBase: lojaB, lojaDestino: lojaA, colaboradorId: 'p1', turnoId: 'manha', setor: 'geral', dia: DIA }), 'not-found');
    expect((await db.collection(`orgs/${A}/coberturas`).get()).size).toBe(0);
    const r = await disponiveisParaCobrir(ctx(dono), { org: A, lojaDestino: lojaA, dia: DIA });
    expect(JSON.stringify(r)).not.toContain('Pessoa de B');
  });
});

describe('o papel de uma empresa não vale na outra', () => {
  beforeEach(montar);

  it('gerente de A e só leitura em B: em B não convida, não cria loja e não publica', async () => {
    await usuario('misto');
    await db.doc(`orgs/${A}/members/misto`).set({ uid: 'misto', nome: 'misto', email: 'misto@teste.com', papel: 'gerente', lojas: [lojaA], ativo: true });
    await db.doc(`orgs/${B}/members/misto`).set({ uid: 'misto', nome: 'misto', email: 'misto@teste.com', papel: 'leitura', lojas: [lojaB], ativo: true });
    await falha(convidarMembro(ctx('misto'), { org: B, email: 'x@teste.com', nome: 'X', papel: 'gerente', lojas: [lojaB] }), 'permission-denied');
    await falha(criarLoja(ctx('misto'), { org: B, loja: loja('Nova') }), 'permission-denied');
    await falha(publicarSemana(ctx('misto'), { org: B, loja: lojaB, semana: '2027-01-04' }), 'permission-denied');
    // E a loja de B não entra pela lista de A: a lista de A só vale em A.
    await falha(publicarSemana(ctx('misto'), { org: A, loja: lojaB, semana: '2027-01-04' }), 'permission-denied');
  });

  it('desligado em B continua ativo em A: o dono desliga numa empresa só', async () => {
    await usuario('ger');
    for (const org of [A, B]) {
      await db.doc(`orgs/${org}/members/ger`).set({ uid: 'ger', nome: 'ger', email: 'ger@teste.com', papel: 'dono', lojas: [], ativo: true });
    }
    await alterarAcesso(ctx(dono), { org: B, uid: 'ger', ativo: false });
    await falha(criarLoja(ctx('ger'), { org: B, loja: loja('Nova') }), 'permission-denied');
    const { lojaId } = await criarLoja(ctx('ger'), { org: A, loja: loja('Nova em A') });
    expect((await db.doc(`orgs/${A}/lojas/${lojaId}`).get()).exists).toBe(true);
  });

  it('quem só é de uma empresa não age na outra, mesmo com o dono em comum', async () => {
    await usuario('so-a');
    await db.doc(`orgs/${A}/members/so-a`).set({ uid: 'so-a', nome: 'so-a', email: 'so-a@teste.com', papel: 'dono', lojas: [], ativo: true });
    await falha(criarLoja(ctx('so-a'), { org: B, loja: loja('Nova') }), 'permission-denied');
    await falha(convidarMembro(ctx('so-a'), { org: B, email: 'y@teste.com', nome: 'Y', papel: 'leitura', lojas: [] }), 'permission-denied');
  });
});
