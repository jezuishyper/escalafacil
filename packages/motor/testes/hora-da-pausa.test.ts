// Hora da pausa (B1): só para mostrar. As contas da lei seguem só com a pausaMin.
import { describe, expect, it } from 'vitest';
import { horaDaPausa, minutosLiquidos, trechosDoTurno, validarSemana } from '../src/index.js';
import type { Turno } from '../src/index.js';

const T1: Turno = { id: 't1', nome: 'T1', codigo: 'T1', inicio: '09:36', fim: '20:00', pausaMin: 120 };

describe('hora da pausa', () => {
  it('com a saída: os dois trechos, a volta pela pausaMin', () => {
    expect(horaDaPausa({ ...T1, pausaInicio: '13:00' })).toEqual({ saida: '13:00', volta: '15:00' });
    expect(trechosDoTurno({ ...T1, pausaInicio: '13:00' })).toEqual([['09:36', '13:00'], ['15:00', '20:00']]);
  });
  it('sem a saída: um trecho só, como antes', () => {
    expect(horaDaPausa(T1)).toBeNull();
    expect(trechosDoTurno(T1)).toEqual([['09:36', '20:00']]);
  });
  it('turno que passa da meia-noite', () => {
    const noite: Turno = { ...T1, inicio: '22:00', fim: '06:00', pausaMin: 60, pausaInicio: '02:00' };
    expect(trechosDoTurno(noite)).toEqual([['22:00', '02:00'], ['03:00', '06:00']]);
  });
  it.each([
    ['fora do formato', '1300'],
    ['hora que não existe', '25:00'],
    ['antes da entrada', '08:00'],
    ['na entrada', '09:36'],
    ['a volta passa da saída do turno', '19:00'],
  ])('ignora a hora da pausa %s', (_, pausaInicio) => {
    expect(horaDaPausa({ ...T1, pausaInicio })).toBeNull();
    expect(trechosDoTurno({ ...T1, pausaInicio })).toEqual([['09:36', '20:00']]);
  });
  it('pausa zero: sem trechos', () => {
    expect(horaDaPausa({ ...T1, pausaMin: 0, pausaInicio: '13:00' })).toBeNull();
  });
  it('não muda as contas: mesmos minutos e a mesma validação com e sem a hora da pausa', () => {
    const comHora: Turno = { ...T1, pausaInicio: '13:00' };
    expect(minutosLiquidos(comHora)).toBe(minutosLiquidos(T1));
    const PACOTE = {
      id: '2026-12-42h', versao: 1, inicio: '2026-12-16', fim: '2027-12-15', limiteSemanalMin: 2520, limiteDiarioMin: 504, divisorSalarioHora: 210,
      folgasPorSemana: 2, maxDiasSeguidos: 6, descansoMin: { semFolga: 660, umaFolga: 2100, duasFolgas: 3540 },
      domingosSeguidos: { homemComercio: 2, homemServicos: 3, mulher: 1, naoInformado: 1 },
      pausa: { acimaDeMinCurta: 240, pausaCurtaMin: 15, acimaDeMinLonga: 360, pausaLongaMin: 60, pausaMaximaMin: 120 },
    };
    const T = { tipo: 'TURNO' as const, turnoId: 't1' };
    const F = { tipo: 'FOLGA' as const, turnoId: '' };
    const entrada = (turno: Turno) => ({
      segunda: '2027-01-04', hoje: '2027-01-04', pacotes: [PACOTE],
      loja: {
        id: 'l', cidadeId: 'x', segmento: 'comercio' as const, modo: 'unico' as const,
        dias: [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: true, inicio: '07:00', fim: '22:00' })),
        turnos: [turno], setores: [{ id: 's', nome: 'Geral', minimo: 1, modoMinimo: 'dia' as const }],
      },
      feriados: [], colaboradores: [{ id: 'a', nome: 'A', setorId: 's', turnoPadraoId: 't1', sexo: 'F' as const }],
      semanaAnterior: {}, semana: { a: [T, T, T, T, T, F, F] }, semanaSeguinte: {}, horasExternas: {},
    });
    expect(JSON.stringify(validarSemana(entrada({ ...T1, pausaInicio: '13:00' })))).toBe(JSON.stringify(validarSemana(entrada(T1))));
  });
});
