// Etapa C no servidor: turnos do gerente no acesso, turnosComGerente na loja e o que o gerente de turno não faz.
import { beforeEach, describe, expect, it } from 'vitest';
import { aprovarCobertura, cancelarCobertura, pedirCobertura } from '../src/coberturas.js';
import { criarEmpresa } from '../src/empresa.js';
import { cancelarFerias, marcarFerias } from '../src/ferias.js';
import { criarLoja } from '../src/lojas.js';
import { alterarAcesso, convidarMembro } from '../src/membros.js';
import { atualizarHorarios, publicarSemana, reabrirSemana } from '../src/publicar.js';
import { F, T, aceitar, ctx, ctxAdmin, db, falha, limpar, usuario } from './ambiente.js';

const SEMANA = '2027-01-03';
const lojaDados = (nome: string) => ({ nome, cidade: 'Campinas', cidadeId: 'campinas', uf: 'SP', segmento: 'comercio' });
const cinco = (turno: string) => [F, T(turno), T(turno), T(turno), T(turno), T(turno), F];
let org = '';
let loja1 = '';
let loja2 = '';
const L = (loja: string, resto = '') => `orgs/${org}/lojas/${loja}${resto}`;
const membro = async (uid: string) => (await db.doc(`orgs/${org}/members/${uid}`).get()).data();
const comGerente = async (loja: string) => (await db.doc(L(loja)).get()).get('turnosComGerente') as string[] | undefined;

/** 2 lojas com T1 (manha) e T2 (tarde); Ana é da manhã e Bruno, da tarde. gt cuida da manhã da loja 1. */
beforeEach(async () => {
  await limpar();
  await usuario('dono');
  ({ org, lojaId: loja1 } = await criarEmpresa(ctxAdmin(), {
    nome: 'Mercado Bom', cnpjRaiz: '12.345.678', loja: lojaDados('Centro'), dono: { email: 'dono@teste.com', nome: 'dono' },
  }));
  await aceitar('dono', org);
  ({ lojaId: loja2 } = await criarLoja(ctx('dono'), { org, loja: lojaDados('Bairro') }));
  const membros = { sup: ['supervisor', [loja1, loja2]], g1: ['gerente', [loja1]], gt: ['gerente', [loja1]] } as const;
  for (const [uid, [papel, lojas]] of Object.entries(membros)) {
    await db.doc(`orgs/${org}/members/${uid}`).set({ uid, nome: uid, email: `${uid}@teste.com`, papel, lojas: [...lojas], ativo: true });
  }
  for (const loja of [loja1, loja2]) {
    await db.doc(L(loja, '/config/atual')).update({ modo: 'turnos', turnos: [
      { id: 'manha', nome: 'Manhã', codigo: 'M', inicio: '07:00', fim: '15:20', pausaMin: 60 },
      { id: 'tarde', nome: 'Tarde', codigo: 'T', inicio: '11:40', fim: '20:00', pausaMin: 60 },
    ] });
    for (const [id, turnoPadrao] of [['ana', 'manha'], ['bruno', 'tarde']] as const) {
      await db.doc(L(loja, `/colaboradores/${id}`)).set({ nome: id, funcao: 'Caixa', setor: 'geral', turnoPadrao, sexo: 'M', consentimentoWhatsApp: false, ativo: true, historicoLojas: [] });
    }
  }
  await alterarAcesso(ctx('dono'), { org, uid: 'gt', turnosPorLoja: { [loja1]: ['manha'] } });
});
const rascunho = async (extra: object = {}) => {
  await db.doc(L(loja1, `/semanas/${SEMANA}`)).set({ status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '', ...extra });
  for (const [id, t] of [['ana', 'manha'], ['bruno', 'tarde']] as const) {
    await db.doc(L(loja1, `/semanas/${SEMANA}/linhas/${id}`)).set({ dias: cinco(t), ausencias: [], versao: 1, atualizadoPor: 'x' });
  }
};

describe('turnosPorLoja no acesso e turnosComGerente na loja', () => {
  it('o dono escolhe os turnos; a loja passa a dizer quais têm gerente, e "Loja inteira" tira', async () => {
    expect(await membro('gt')).toMatchObject({ papel: 'gerente', lojas: [loja1], turnosPorLoja: { [loja1]: ['manha'] } });
    expect(await comGerente(loja1)).toEqual(['manha']);
    await alterarAcesso(ctx('dono'), { org, uid: 'g1', turnosPorLoja: { [loja1]: ['tarde', 'manha', 'tarde'] } });
    expect((await membro('g1'))?.turnosPorLoja).toEqual({ [loja1]: ['tarde', 'manha'] });
    expect(await comGerente(loja1)).toEqual(['manha', 'tarde']);
    await alterarAcesso(ctx('dono'), { org, uid: 'g1', turnosPorLoja: {} });
    expect(await membro('g1')).not.toHaveProperty('turnosPorLoja');
    expect(await comGerente(loja1)).toEqual(['manha']);
    await alterarAcesso(ctx('dono'), { org, uid: 'gt', turnosPorLoja: {} });
    expect((await db.doc(L(loja1)).get()).data()).not.toHaveProperty('turnosComGerente');
  });
  it('desligar tira o turno da lista da loja e religar põe de volta; mudar só as lojas não perde os turnos', async () => {
    await alterarAcesso(ctx('dono'), { org, uid: 'gt', ativo: false });
    expect(await comGerente(loja1)).toBeUndefined();
    await alterarAcesso(ctx('dono'), { org, uid: 'gt', ativo: true });
    expect(await comGerente(loja1)).toEqual(['manha']);
    await alterarAcesso(ctx('dono'), { org, uid: 'gt', lojas: [loja1, loja2] });
    expect((await membro('gt'))?.turnosPorLoja).toEqual({ [loja1]: ['manha'] });
  });
  it('trocar o papel ou tirar a loja apaga os turnos dela', async () => {
    await alterarAcesso(ctx('dono'), { org, uid: 'gt', lojas: [loja2] });
    expect(await membro('gt')).not.toHaveProperty('turnosPorLoja');
    expect(await comGerente(loja1)).toBeUndefined();
    await alterarAcesso(ctx('dono'), { org, uid: 'g1', turnosPorLoja: { [loja1]: ['tarde'] } });
    await alterarAcesso(ctx('dono'), { org, uid: 'g1', papel: 'supervisor' });
    expect(await membro('g1')).not.toHaveProperty('turnosPorLoja');
    expect(await comGerente(loja1)).toBeUndefined();
  });
  it('recusa turno que não existe, lista vazia, loja fora do acesso, outro papel e quem não é dono', async () => {
    const mudar = (turnosPorLoja: unknown, extra: object = {}) => alterarAcesso(ctx('dono'), { org, uid: 'gt', turnosPorLoja, ...extra });
    await falha(mudar({ [loja1]: ['noite'] }), 'invalid-argument', 'não existe mais');
    await falha(mudar({ [loja1]: [] }), 'invalid-argument', 'pelo menos um turno');
    await falha(mudar({ [loja1]: 'manha' }), 'invalid-argument');
    await falha(mudar({ [loja2]: ['manha'] }), 'invalid-argument', 'não está no acesso');
    await falha(mudar({ [loja1]: ['manha'] }, { papel: 'supervisor' }), 'invalid-argument', 'Só o gerente');
    await falha(mudar('tudo'), 'invalid-argument');
    await falha(alterarAcesso(ctx('sup'), { org, uid: 'gt', turnosPorLoja: {} }), 'permission-denied');
    await falha(alterarAcesso(ctx('g1'), { org, uid: 'gt', turnosPorLoja: {} }), 'permission-denied');
    await falha(alterarAcesso(ctx('gt'), { org, uid: 'gt', turnosPorLoja: {} }), 'failed-precondition', 'próprio acesso');
    expect((await membro('gt'))?.turnosPorLoja).toEqual({ [loja1]: ['manha'] });
  });
  it('convite com turnos: só conta na loja depois de aceito', async () => {
    const { uid } = await convidarMembro(ctx('dono'), { org, email: 'nova@teste.com', nome: 'Nova', papel: 'gerente', lojas: [loja1], turnosPorLoja: { [loja1]: ['tarde'] } });
    expect((await membro(uid))?.turnosPorLoja).toEqual({ [loja1]: ['tarde'] });
    expect(await comGerente(loja1)).toEqual(['manha']);
    await aceitar(uid, org);
    expect((await membro(uid))?.turnosPorLoja).toEqual({ [loja1]: ['tarde'] });
    expect(await comGerente(loja1)).toEqual(['manha', 'tarde']);
  });
  it('a auditoria guarda os turnos de antes e de depois', async () => {
    const regs = (await db.collection(`orgs/${org}/auditoria`).get()).docs.map(d => d.data());
    expect(regs.find(r => String(r.oQue).includes('alterou o acesso'))?.detalhes).toMatchObject({ depois: { turnosPorLoja: { [loja1]: ['manha'] } } });
  });
});

describe('o que mexe na loja inteira não é do gerente de turno', () => {
  it('não publica, não reabre e não atualiza a configuração da semana; o gerente da loja inteira segue igual', async () => {
    await rascunho();
    const p = { org, loja: loja1, semana: SEMANA };
    await falha(publicarSemana(ctx('gt'), p), 'permission-denied', 'alguns turnos');
    await publicarSemana(ctx('g1'), p);
    await falha(reabrirSemana(ctx('gt'), { ...p, motivo: 'troca' }), 'permission-denied', 'alguns turnos');
    await reabrirSemana(ctx('g1'), { ...p, motivo: 'troca' });
    await falha(atualizarHorarios(ctx('gt'), p), 'permission-denied', 'alguns turnos');
    await atualizarHorarios(ctx('g1'), p);
  });
});

describe('férias pelo gerente de turno', () => {
  const ferias = (colaboradorId: string, extra: object = {}) => ({ org, loja: loja1, colaboradorId, inicio: '2027-01-07', fim: '2027-01-10', ...extra });
  it('marca e cancela só das pessoas do turno dele', async () => {
    await falha(marcarFerias(ctx('gt'), ferias('bruno')), 'permission-denied', 'é de outro');
    const { id } = await marcarFerias(ctx('gt'), ferias('ana'));
    await cancelarFerias(ctx('gt'), { org, loja: loja1, id });
    const doBruno = await marcarFerias(ctx('g1'), ferias('bruno'));
    await falha(cancelarFerias(ctx('gt'), { org, loja: loja1, id: doBruno.id }), 'permission-denied', 'é de outro');
  });
  it('com semana publicada no período, não reabre nem com o ok dele: vai para o supervisor ou o dono', async () => {
    await rascunho();
    await publicarSemana(ctx('g1'), { org, loja: loja1, semana: SEMANA });
    for (const reabrir of [false, true]) await falha(marcarFerias(ctx('gt'), ferias('ana', { reabrir })), 'permission-denied', 'Peça ao supervisor');
    expect((await db.doc(L(loja1, `/semanas/${SEMANA}`)).get()).get('status')).toBe('publicada');
    expect((await marcarFerias(ctx('sup'), ferias('ana', { reabrir: true }))).reabertas).toEqual([SEMANA]);
  });
  it('marcar ou cancelar férias derruba o "pronto" do turno da pessoa e o do turno em que ela trabalha, e só eles', async () => {
    await rascunho();
    await db.doc(L(loja1, `/semanas/${SEMANA}/linhas/ana`)).update({ dias: [F, T('manha'), T('noite'), T('manha'), T('manha'), T('manha'), F] });
    const marca = (t: string) => db.doc(L(loja1, `/semanas/${SEMANA}/turnosProntos/${t}`));
    const marcar = () => Promise.all(['manha', 'tarde', 'noite'].map(t => marca(t).set({ por: 'x', porNome: 'x', versaoDaSemana: 1, linhas: {} })));
    const quais = async () => (await db.collection(L(loja1, `/semanas/${SEMANA}/turnosProntos`)).get()).docs.map(d => d.id);
    await marcar();
    const { id } = await marcarFerias(ctx('gt'), ferias('ana'));
    expect(await quais()).toEqual(['tarde']);
    await marcar();
    await cancelarFerias(ctx('gt'), { org, loja: loja1, id });
    expect(await quais()).toEqual(['tarde']);
  });
});

describe('coberturas pelo gerente de turno', () => {
  it('pede e cancela só para o turno dele', async () => {
    await db.doc(`orgs/${org}`).update({ modoEquipe: 'compartilhada' });
    await db.doc(`orgs/${org}/grupos/g`).set({ nome: 'G', lojas: [loja1, loja2] });
    const pedido = { org, lojaBase: loja2, lojaDestino: loja1, colaboradorId: 'ana', setor: 'geral', dia: '2027-01-09' };
    await falha(pedirCobertura(ctx('gt'), { ...pedido, turnoId: 'tarde' }), 'permission-denied', 'alguns turnos');
    const meu = await pedirCobertura(ctx('gt'), { ...pedido, turnoId: 'manha' });
    await falha(aprovarCobertura(ctx('gt'), { org, id: meu.id }), 'permission-denied');
    await cancelarCobertura(ctx('gt'), { org, id: meu.id, motivo: 'resolvido' });
    const doOutro = await pedirCobertura(ctx('g1'), { ...pedido, turnoId: 'tarde' });
    await falha(cancelarCobertura(ctx('gt'), { org, id: doOutro.id, motivo: 'x' }), 'permission-denied', 'alguns turnos');
    await cancelarCobertura(ctx('g1'), { org, id: doOutro.id, motivo: 'x' });
  });
});
