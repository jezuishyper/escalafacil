import { expect, it } from 'vitest';
import { nomeDaSemana, semanaCurta } from './html.js';

it('título curto da semana no celular; o ano só quando a semana inteira é de outro ano', () => {
  expect(semanaCurta('2026-12-28', '2026-12-29')).toBe('28/12 a 3/1');
  expect(semanaCurta('2026-12-14', '2026-12-29')).toBe('14/12 a 20/12');
  expect(semanaCurta('2027-01-04', '2026-12-29')).toBe('4/1 a 10/1/2027');
  expect(nomeDaSemana('2026-12-14', '2026-12-29')).toBe('14 a 20 de dezembro');
});
