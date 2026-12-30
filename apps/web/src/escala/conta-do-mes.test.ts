import { expect, it } from 'vitest';
import type { ContaDoMes } from '@escalafacil/motor';
import { linhasDaConta } from './conta-do-mes.js';

const conta = (c: Partial<ContaDoMes>): ContaDoMes => ({
  mes: '2027-01', de: '2027-01-01', ate: '2027-01-10', diasTrabalhados: 6, folgas: 4, descansosDeFeriado: 0, ausencias: 0, domingosTrabalhados: 1, domingosDeFolga: 1, ...c,
});

it('do dia 1º até o domingo da semana, com os domingos, os dias e as folgas', () => {
  expect(linhasDaConta([conta({})])).toEqual([{
    titulo: 'Janeiro, do dia 1º ao dia 10',
    fatos: [['Domingos', '1 trabalhado, 1 de folga'], ['Dias trabalhados', '6'], ['Folgas', '4']],
  }]);
});
it('feriado e férias aparecem à parte; loja que começou no meio do mês mostra de que dia conta', () => {
  const [l] = linhasDaConta([conta({ mes: '2026-12', de: '2026-12-14', ate: '2026-12-31', descansosDeFeriado: 1, ausencias: 2, domingosTrabalhados: 2, domingosDeFolga: 0 })]);
  expect(l?.titulo).toBe('Dezembro, do dia 14 ao dia 31');
  expect(l?.fatos).toEqual([['Domingos', '2 trabalhados, 0 de folga'], ['Dias trabalhados', '6'], ['Folgas', '4, mais 1 descanso de feriado'], ['Férias e ausências', '2 dias']]);
});
it('mês que ainda não teve domingo, e mês de um dia só', () => {
  const [l] = linhasDaConta([conta({ mes: '2027-05', de: '2027-05-31', ate: '2027-05-31', domingosTrabalhados: 0, domingosDeFolga: 0 })]);
  expect(l?.titulo).toBe('Maio, dia 31');
  expect(l?.fatos[0]).toEqual(['Domingos', 'Nenhum até aqui']);
});
