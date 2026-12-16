import { describe, expect, it } from 'vitest';
import { segundaDaSemana } from './datas.js';

describe('segundaDaSemana', () => {
  it('devolve a própria data numa segunda-feira', () => {
    expect(segundaDaSemana('2026-12-14')).toBe('2026-12-14');
  });

  it('volta para a segunda nos outros dias da semana', () => {
    expect(segundaDaSemana('2026-12-16')).toBe('2026-12-14'); // quarta
    expect(segundaDaSemana('2026-12-19')).toBe('2026-12-14'); // sábado
  });

  it('trata domingo como o último dia da semana', () => {
    expect(segundaDaSemana('2026-12-20')).toBe('2026-12-14');
  });

  it('atravessa a virada do ano', () => {
    expect(segundaDaSemana('2027-01-01')).toBe('2026-12-28');
  });

  it('recusa formato errado e data que não existe', () => {
    expect(() => segundaDaSemana('16/12/2026')).toThrow('Data inválida');
    expect(() => segundaDaSemana('2026-02-30')).toThrow('Data inválida');
  });
});
