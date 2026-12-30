import { describe, expect, it } from 'vitest';
import { diaDaSemana, ehInicioDeSemana, inicioDaSemana, posicaoDoDomingo, semanaVizinha, somarDias } from './datas.js';

describe('inicioDaSemana', () => {
  it('a semana começa no domingo e vai até o sábado', () => {
    expect(inicioDaSemana('2027-01-03')).toBe('2027-01-03'); // domingo
    expect(inicioDaSemana('2027-01-04')).toBe('2027-01-03'); // segunda
    expect(inicioDaSemana('2027-01-09')).toBe('2027-01-03'); // sábado
    expect(inicioDaSemana('2027-01-10')).toBe('2027-01-10'); // domingo seguinte
  });

  it('atravessa a virada do ano: a semana da foto do cliente é de 27/12 a 2/1', () => {
    expect(inicioDaSemana('2026-12-30')).toBe('2026-12-27');
    expect(inicioDaSemana('2027-01-01')).toBe('2026-12-27');
  });

  it('as semanas de antes da mudança continuam de segunda a domingo', () => {
    expect(inicioDaSemana('2026-12-14')).toBe('2026-12-14');
    expect(inicioDaSemana('2026-12-20')).toBe('2026-12-14');
    expect(inicioDaSemana('2026-12-26')).toBe('2026-12-21');
    expect(inicioDaSemana('2026-12-27')).toBe('2026-12-27');
  });

  it('recusa data inválida', () => {
    expect(() => inicioDaSemana('16/12/2026')).toThrow('Data inválida');
    expect(() => inicioDaSemana('2026-02-30')).toThrow('Data inválida');
  });
});

describe('semanaVizinha', () => {
  it('ida e volta, por 3 anos: todo dia cai em uma semana, e só o 27/12/2026 em duas', () => {
    const semanas = Array.from({ length: 160 }, (_, i) => semanaVizinha('2026-12-07', i));
    semanas.forEach((s, i) => {
      expect(ehInicioDeSemana(s)).toBe(true);
      expect(semanaVizinha(s, -i)).toBe('2026-12-07');
      expect(diaDaSemana(somarDias(s, posicaoDoDomingo(s)))).toBe(6);
    });
    const dias = semanas.flatMap(s => Array.from({ length: 7 }, (_, d) => somarDias(s, d)));
    expect(dias.filter((d, i) => dias.indexOf(d) !== i)).toEqual(['2026-12-27']);
    expect(new Set(dias).size).toBe(160 * 7 - 1);
    expect(semanas.slice(2, 5)).toEqual(['2026-12-21', '2026-12-27', '2027-01-03']);
  });
});
