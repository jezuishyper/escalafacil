// As sementes precisam bater com a tabela do CLAUDE.md e funcionar no motor.
import { escolherPacote, type PacoteRegras } from '@escalafacil/motor';
import { describe, expect, it } from 'vitest';
import { FERIADOS } from './feriados.ts';
import { REGRAS } from './regras.ts';

const pacotes = REGRAS as PacoteRegras[];

describe('pacote de regras 2026-12', () => {
  it('fase de 42h: 42h, 8h24, divisor 210, de 16/12/2026 a 15/12/2027', () => {
    expect(REGRAS[0]).toMatchObject({ inicio: '2026-12-16', fim: '2027-12-15', limiteSemanalMin: 2520, limiteDiarioMin: 504, divisorSalarioHora: 210 });
  });
  it('fase de 40h: 40h, 8h, divisor 200, a partir de 16/12/2027', () => {
    expect(REGRAS[1]).toMatchObject({ inicio: '2027-12-16', limiteSemanalMin: 2400, limiteDiarioMin: 480, divisorSalarioHora: 200 });
    expect(REGRAS[1]?.fim).toBeUndefined();
  });
  it('as duas fases: 2 folgas, 6 dias seguidos, 11h/35h/59h, domingos e pausas', () => {
    for (const r of REGRAS) {
      expect(r).toMatchObject({
        folgasPorSemana: 2, maxDiasSeguidos: 6,
        descansoMin: { semFolga: 660, umaFolga: 2100, duasFolgas: 3540 },
        domingosSeguidos: { homemComercio: 2, mulher: 1, naoInformado: 1 },
        pausa: { acimaDeMinCurta: 240, pausaCurtaMin: 15, acimaDeMinLonga: 360, pausaLongaMin: 60, pausaMaximaMin: 120 },
      });
    }
  });
  it('o motor escolhe a fase certa em cada semana', () => {
    expect(escolherPacote(pacotes, '2026-12-14').id).toBe('2026-12-42h');
    expect(escolherPacote(pacotes, '2027-12-06').id).toBe('2026-12-42h');
    expect(escolherPacote(pacotes, '2027-12-13').id).toBe('2026-12-40h'); // semana da virada
    expect(escolherPacote(pacotes, '2030-01-07').id).toBe('2026-12-40h');
  });
});

describe('feriados nacionais', () => {
  it.each([2026, 2027])('%i: 9 feriados, datas válidas e do ano', ano => {
    const f = FERIADOS[`nacional_${ano}`];
    expect(f?.lista).toHaveLength(9);
    for (const { data } of f?.lista ?? []) {
      expect(data.startsWith(`${ano}-`)).toBe(true);
      expect(new Date(`${data}T12:00:00Z`).toISOString().slice(0, 10)).toBe(data);
    }
  });
  it('inclui Natal e Consciência Negra', () => {
    expect(FERIADOS.nacional_2026?.lista.map(x => x.data)).toEqual(expect.arrayContaining(['2026-12-25', '2026-11-20']));
  });
});
