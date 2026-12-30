import { segundaDaSemana, somarDias } from '@escalafacil/motor';
import { describe, expect, it } from 'vitest';
import { nomeDoTrecho, semanaInteira, trechoAnterior, trechoCurto, trechoDoDia, trechoSeguinte, trechosDaSemana } from './mes-da-semana.js';

const HOJE = '2026-12-30';

describe('semana que atravessa a virada do mês', () => {
  it('a da foto do cliente: dezembro termina no 31 e janeiro começa no dia 1º', () => {
    const [dez, jan] = trechosDaSemana('2026-12-28');
    expect(dez).toEqual({ inicio: '2026-12-28', fim: '2026-12-31', de: 0, ate: 3 });
    expect(jan).toEqual({ inicio: '2027-01-01', fim: '2027-01-03', de: 4, ate: 6 });
    if (!dez || !jan) throw new Error('faltou um mês');
    expect([nomeDoTrecho(dez, HOJE), nomeDoTrecho(jan, HOJE)]).toEqual(['28 a 31 de dezembro', '1 a 3 de janeiro de 2027']);
    expect([trechoCurto(dez, HOJE), trechoCurto(jan, HOJE)]).toEqual(['28/12 a 31/12', '1/1 a 3/1/2027']);
  });
  it('semana dentro de um mês, ou que começa no dia 1º, continua inteira', () => {
    expect(trechosDaSemana('2026-12-14')).toEqual([{ inicio: '2026-12-14', fim: '2026-12-20', de: 0, ate: 6 }]);
    expect(trechosDaSemana('2027-02-01')).toHaveLength(1);
    expect(nomeDoTrecho(trechoDoDia('2026-12-16'), HOJE)).toBe('14 a 20 de dezembro');
  });
  it('mês com um dia só na semana', () => {
    // 1º de agosto de 2027 é um domingo; 31 de maio de 2027, uma segunda.
    expect(nomeDoTrecho(trechoDoDia('2027-08-01'), '2027-07-01')).toBe('1 de agosto');
    expect(trechoCurto(trechoDoDia('2027-05-31'), '2027-05-01')).toBe('31/5');
  });
});

it('de seta em seta por 3 anos: todo dia aparece uma vez, nenhuma página mistura dois meses e todo mês começa no dia 1º', () => {
  let t = trechoDoDia('2026-12-01');
  let esperado = t.inicio;
  const comecos = new Set<string>();
  while (t.inicio < '2030-01-01') {
    expect(t.inicio).toBe(esperado);
    expect(t.inicio.slice(0, 7)).toBe(t.fim.slice(0, 7));
    expect(somarDias(segundaDaSemana(t.inicio), t.de)).toBe(t.inicio);
    expect(somarDias(segundaDaSemana(t.inicio), t.ate)).toBe(t.fim);
    comecos.add(t.inicio);
    const seguinte = trechoSeguinte(t);
    expect(trechoAnterior(seguinte)).toEqual(t);
    expect(semanaInteira(t)).toBe(t.ate - t.de === 6);
    esperado = somarDias(t.fim, 1);
    t = seguinte;
  }
  for (let ano = 2027; ano < 2030; ano++) for (let m = 1; m <= 12; m++) expect(comecos.has(`${ano}-${String(m).padStart(2, '0')}-01`)).toBe(true);
});
