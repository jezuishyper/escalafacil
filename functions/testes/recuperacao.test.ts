// Recuperação da verificação em duas etapas do admin: códigos que valem uma vez, limite de
// tentativas, respostas que não revelam quem é admin, e o caminho do script.
import { beforeEach, describe, expect, it } from 'vitest';
import { recuperarPeloScript } from '../../scripts/recuperacao-admin.ts';
import { codigosDoAdmin, recuperarDuasEtapas } from '../src/recuperacao.js';
import { AGORA, auth, ctx, ctxAdmin, ctxAdminSemDuasEtapas, db, falha, limpar } from './ambiente.js';

const EMAIL = 'admin@teste.com';
const FORMATO = /^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/;
const recuperar = (codigo: string, email = EMAIL, agora = AGORA) => recuperarDuasEtapas(ctx('', agora), { email, codigo });
const fatores = async () => (await auth.getUser('admin')).multiFactor?.enrolledFactors.length ?? 0;
const doc = async () => (await db.doc('admins/admin').get()).data();

beforeEach(async () => {
  await limpar();
  await auth.createUser({ uid: 'admin', email: EMAIL, emailVerified: true, password: 'senha-de-teste-123' });
  await auth.setCustomUserClaims('admin', { admin: true });
  // O emulador não faz TOTP; um segundo fator por SMS faz o mesmo papel no teste.
  await auth.updateUser('admin', { multiFactor: { enrolledFactors: [{ uid: 'fator-1', factorId: 'phone', phoneNumber: '+5581999990000' }] } });
  await auth.createUser({ uid: 'dono', email: 'dono@teste.com' });
});

describe('adminCodigos', () => {
  it('só o admin com as duas etapas vê ou gera códigos', async () => {
    await falha(codigosDoAdmin(ctx(''), { gerar: true }), 'unauthenticated');
    await falha(codigosDoAdmin(ctx('dono'), { gerar: true }), 'permission-denied', 'Só a equipe');
    await falha(codigosDoAdmin(ctxAdminSemDuasEtapas(), { gerar: true }), 'permission-denied', 'duas etapas');
  });

  it('gera 10 códigos diferentes, mostrados uma vez; o banco guarda só o hash', async () => {
    expect(await codigosDoAdmin(ctxAdmin(), {})).toEqual({ restantes: 0, total: 0 });
    const r = await codigosDoAdmin(ctxAdmin(), { gerar: true });
    expect(r.codigos).toHaveLength(10);
    expect(new Set(r.codigos).size).toBe(10);
    r.codigos?.forEach(c => expect(c).toMatch(FORMATO));
    const guardado = JSON.stringify(await doc());
    r.codigos?.forEach(c => {
      expect(guardado).not.toContain(c);
      expect(guardado).not.toContain(c.replace('-', ''));
    });
    expect(await codigosDoAdmin(ctxAdmin(), {})).toEqual({ restantes: 10, total: 10, geradosEm: AGORA.toISOString() });
    expect((await doc())?.historico).toEqual([expect.objectContaining({ evento: 'gerou-codigos' })]);
  });

  it('gerar de novo invalida os códigos antigos', async () => {
    const antigos = (await codigosDoAdmin(ctxAdmin(), { gerar: true })).codigos ?? [];
    await codigosDoAdmin(ctxAdmin(), { gerar: true });
    await falha(recuperar(antigos[0] ?? ''), 'permission-denied', 'Código de recuperação inválido');
    expect(await fatores()).toBe(1);
  });
});

describe('recuperarDuasEtapas', () => {
  let codigos: string[] = [];
  beforeEach(async () => { codigos = (await codigosDoAdmin(ctxAdmin(), { gerar: true })).codigos ?? []; });

  it('código certo tira o aplicativo, encerra as sessões e só vale uma vez', async () => {
    const antes = (await auth.getUser('admin')).tokensValidAfterTime;
    await new Promise(r => setTimeout(r, 1100)); // a hora de corte das sessões é em segundos
    expect(await recuperar(codigos[0] ?? '')).toEqual({ restantes: 9 });
    expect(await fatores()).toBe(0);
    expect((await auth.getUser('admin')).tokensValidAfterTime).not.toBe(antes);
    expect((await doc())?.historico.map((h: { evento: string }) => h.evento)).toEqual(['gerou-codigos', 'usou-codigo']);
    await falha(recuperar(codigos[0] ?? ''), 'permission-denied', 'Código de recuperação inválido');
    expect(await codigosDoAdmin(ctxAdmin(), {})).toMatchObject({ restantes: 9, total: 10 });
  });

  it('aceita o código em minúsculas, sem o traço e com espaços', async () => {
    const c = (codigos[1] ?? '').toLowerCase().replace('-', ' ');
    expect(await recuperar(` ${c} `)).toEqual({ restantes: 9 });
  });

  it('mesma resposta para código errado, e-mail que não existe e conta que não é admin', async () => {
    const mensagem = 'Código de recuperação inválido.';
    await falha(recuperar('AAAAA-BBBBB'), 'permission-denied', mensagem);
    await falha(recuperar(codigos[0] ?? '', 'ninguem@teste.com'), 'permission-denied', mensagem);
    await falha(recuperar(codigos[0] ?? '', 'dono@teste.com'), 'permission-denied', mensagem);
    await falha(recuperar('curto'), 'permission-denied', mensagem);
    expect(await fatores()).toBe(1);
  });

  it('5 códigos errados da mesma origem seguram as tentativas dela por 1 hora, até com o código certo, com a mesma resposta', async () => {
    for (let i = 0; i < 5; i++) await falha(recuperar('AAAAA-BBBBB'), 'permission-denied');
    await falha(recuperar(codigos[0] ?? ''), 'permission-denied', 'Código de recuperação inválido.');
    expect(await fatores()).toBe(1);
    const depois = new Date(AGORA.getTime() + 61 * 60 * 1000);
    expect(await recuperar(codigos[0] ?? '', EMAIL, depois)).toEqual({ restantes: 9 });
    expect((await doc())?.tentativas).toBeUndefined();
  });
});

describe('script admin-recuperar (scripts/recuperacao-admin.ts)', () => {
  it('tira o aplicativo, invalida todos os códigos e guarda o motivo', async () => {
    const codigos = (await codigosDoAdmin(ctxAdmin(), { gerar: true })).codigos ?? [];
    await recuperarPeloScript(db, auth, 'admin', 'Perdeu o celular e os códigos', AGORA);
    expect(await fatores()).toBe(0);
    expect(await codigosDoAdmin(ctxAdmin(), {})).toMatchObject({ restantes: 0, total: 0 });
    await falha(recuperar(codigos[0] ?? ''), 'permission-denied');
    expect((await doc())?.historico.at(-1)).toMatchObject({ evento: 'script', motivo: 'Perdeu o celular e os códigos' });
  });
});
