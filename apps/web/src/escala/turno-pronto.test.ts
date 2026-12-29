import { describe, expect, it } from 'vitest';
import type { Celula, Turno } from '@escalafacil/motor';
import type { TurnoPronto } from '@escalafacil/tipos';
import { linhasDoTurno, situacaoDosTurnos, turnosPorMarcar } from './turno-pronto.js';

const turno = (id: string): Turno => ({ id, nome: id.toUpperCase(), codigo: id, inicio: '07:00', fim: '15:20', pausaMin: 60 });
const T = (turnoId: string): Celula => ({ tipo: 'TURNO', turnoId });
const pessoas = [{ id: 'a', turnoPadrao: 't1' }, { id: 'b', turnoPadrao: 't2' }, { id: 'c', turnoPadrao: 't1' }];
const linhas = { a: { dias: [T('t1')], versao: 3 }, b: { dias: [T('t2')], versao: 5 } };
const marca = (l: Record<string, number>, versaoDaSemana = 1) => ({ por: 'u', porNome: 'Ana', em: null as unknown as TurnoPronto['em'], versaoDaSemana, linhas: l });
const ver = (o: Partial<Parameters<typeof situacaoDosTurnos>[0]> = {}) => situacaoDosTurnos({
  turnos: [turno('t1'), turno('t2')], turnosComGerente: ['t1'], marcas: { t1: marca({ a: 3, c: 0 }) }, versaoDaSemana: 1, pessoas, linhas, ...o,
});

describe('turno pronto', () => {
  it('guarda a versão da linha de cada pessoa do turno (0 = sem linha) e de quem trabalha nele vindo de outro', () => {
    expect(linhasDoTurno(pessoas, 't1', linhas)).toEqual({ a: 3, c: 0 });
    expect(linhasDoTurno(pessoas, 't1', { ...linhas, b: { dias: [T('t1')], versao: 6 } })).toEqual({ a: 3, b: 6, c: 0 });
  });
  it('vale com as mesmas linhas; só aparece turno com gerente; sem gerente de turno, nada', () => {
    expect(ver().map(x => [x.turno.id, x.situacao])).toEqual([['t1', 'pronto']]);
    expect(ver({ turnosComGerente: undefined })).toEqual([]);
    expect(turnosPorMarcar(ver())).toEqual([]);
  });
  it.each([
    ['mudou uma linha do turno', { linhas: { ...linhas, a: { dias: [T('t1')], versao: 4 } } }],
    ['montou quem estava sem linha', { linhas: { ...linhas, c: { dias: [T('t1')], versao: 1 } } }],
    ['entrou alguém de outro turno', { linhas: { ...linhas, b: { dias: [T('t1')], versao: 6 } } }],
    ['entrou pessoa nova no turno', { pessoas: [...pessoas, { id: 'd', turnoPadrao: 't1' }] }],
    ['saiu pessoa do turno', { pessoas: pessoas.slice(0, 2) }],
    ['a semana foi reaberta (versão nova)', { versaoDaSemana: 2 }],
  ])('a marca cai quando %s', (_n, o) => {
    expect(ver(o).map(x => x.situacao)).toEqual(['mudou']);
    expect(turnosPorMarcar(ver(o))).toEqual(['O turno T1 mudou depois de marcado como pronto']);
  });
  it('mudar a linha de outro turno não derruba a marca', () => {
    expect(ver({ linhas: { ...linhas, b: { dias: [T('t2')], versao: 9 } } }).map(x => x.situacao)).toEqual(['pronto']);
  });
  it('sem marca, falta', () => { expect(turnosPorMarcar(ver({ marcas: {} }))).toEqual(['O turno T1 ainda não foi marcado como pronto']); });
});
