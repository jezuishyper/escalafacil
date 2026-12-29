import type { Celula, Turno } from '@escalafacil/motor';
import { describe, expect, it } from 'vitest';
import { pessoasEmTurnoFora, trocasParaOCadastro } from './turno-do-cadastro.js';

const turno = (id: string): Turno => ({ id, nome: id.toUpperCase(), codigo: id.toUpperCase(), inicio: '08:00', fim: '16:24', pausaMin: 120 });
const TURNOS = [turno('t1'), turno('t2'), turno('t3')];
const T = (turnoId: string, extra: Partial<Celula> = {}): Celula => ({ tipo: 'TURNO', turnoId, ...extra });
const F: Celula = { tipo: 'FOLGA', turnoId: '' };
const A: Celula = { tipo: 'AUSENCIA', turnoId: '' };

describe('Usar o turno do cadastro', () => {
  const base = {
    turnos: TURNOS,
    passou: () => false,
    ferias: () => [] as number[],
  };

  it('troca só o turno dos dias de trabalho; folga e ausência ficam (o caso do Santana: todos no T1)', () => {
    const r = trocasParaOCadastro({
      ...base,
      linhas: { ana: [T('t1'), T('t1'), F, T('t1'), A, T('t1'), F], bia: [T('t1'), F, T('t1'), T('t1'), T('t1'), T('t1'), F] },
      equipe: [{ id: 'ana', turnoPadrao: 't3', ativo: true }, { id: 'bia', turnoPadrao: 't1', ativo: true }],
    });
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ colab: 'ana', de: ['t1'], para: 't3', dias: [0, 1, 3, 5] });
    expect(r[0]?.depois).toEqual([T('t3'), T('t3'), F, T('t3'), A, T('t3'), F]);
  });

  it('não mexe em dia que já passou, em dia mudado à mão nem em dia de férias', () => {
    const r = trocasParaOCadastro({
      ...base,
      passou: d => d < 1,
      ferias: () => [4],
      linhas: { ana: [T('t1'), T('t1', { manual: true }), T('t1'), T('t1'), T('t1'), F, F] },
      equipe: [{ id: 'ana', turnoPadrao: 't2', ativo: true }],
    });
    expect(r[0]?.dias).toEqual([2, 3]);
    expect(r[0]?.depois).toEqual([T('t1'), T('t1', { manual: true }), T('t2'), T('t2'), T('t1'), F, F]);
  });

  it('folguista, desligado, cadastro num turno que a semana não tem e quem já está certo ficam de fora', () => {
    const linha = [T('t1'), T('t1'), T('t1'), T('t1'), T('t1'), F, F];
    const r = trocasParaOCadastro({
      ...base,
      linhas: { zeca: linha, ex: linha, arq: linha, ok: linha },
      equipe: [
        { id: 'zeca', turnoPadrao: 't2', ativo: true, tipo: 'folguista' },
        { id: 'ex', turnoPadrao: 't2', ativo: false },
        { id: 'arq', turnoPadrao: 'manha', ativo: true },
        { id: 'ok', turnoPadrao: 't1', ativo: true },
      ],
    });
    expect(r).toEqual([]);
  });

  it('semana reaberta: vale a lista de turnos da semana (o turno criado depois não entra)', () => {
    const r = trocasParaOCadastro({
      ...base, turnos: [turno('t1')],
      linhas: { ana: [T('manha'), T('manha'), F, F, T('manha'), T('manha'), T('manha')] },
      equipe: [{ id: 'ana', turnoPadrao: 't1', ativo: true }],
    });
    expect(r[0]).toMatchObject({ de: ['manha'], para: 't1', dias: [0, 1, 4, 5, 6] });
    expect(trocasParaOCadastro({ ...base, turnos: [turno('t1')], linhas: { ana: [T('t9'), F, F, F, F, F, F] }, equipe: [{ id: 'ana', turnoPadrao: 't9', ativo: true }] })).toEqual([]);
  });

  it('pessoasEmTurnoFora conta quem ainda tem dia num turno fora da lista (depois de atualizar)', () => {
    expect(pessoasEmTurnoFora({ a: [T('manha'), F, F, F, F, F, F], b: [T('t1'), F, F, F, F, F, F], c: [F, F, F, F, F, F, F] }, TURNOS)).toBe(1);
  });
});
