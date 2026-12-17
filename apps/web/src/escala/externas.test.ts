import { describe, expect, it } from 'vitest';
import { paraHorasExternas } from './externas.js';

describe('paraHorasExternas', () => {
  it('junta as semanas por pessoa, só com data e minutos', () => {
    expect(paraHorasExternas({
      '2027-01-04': { ana: { minutos: 440, dias: [{ data: '2027-01-09', minutos: 440 }] } },
      '2026-12-28': { ana: { minutos: 200, dias: [{ data: '2027-01-02', minutos: 200 }] }, bia: { minutos: 60, dias: [{ data: '2026-12-29', minutos: 60 }] } },
    })).toEqual({
      ana: [
        { data: '2027-01-09', minutos: 440, inicio: '', fim: '', pausaMin: 0, lojaId: '' },
        { data: '2027-01-02', minutos: 200, inicio: '', fim: '', pausaMin: 0, lojaId: '' },
      ],
      bia: [{ data: '2026-12-29', minutos: 60, inicio: '', fim: '', pausaMin: 0, lojaId: '' }],
    });
  });
  it('vazio no modo independentes', () => { expect(paraHorasExternas({})).toEqual({}); });
});
