import type { Turno } from '@escalafacil/tipos';
import { describe, expect, it } from 'vitest';
import { conferirHoraDaPausa, horarioDoTurno, mudarHoraDaPausa, voltaDaPausa } from './hora-da-pausa.js';

const T1 = (): Turno => ({ id: 't1', nome: 'T1', codigo: 'T1', inicio: '09:36', fim: '20:00', pausaMin: 120 });

describe('hora da pausa na tela', () => {
  it('texto do turno com e sem a hora da pausa', () => {
    expect(horarioDoTurno(T1())).toBe('09:36 às 20:00');
    expect(horarioDoTurno({ ...T1(), pausaInicio: '13:00' })).toBe('09:36 às 13:00 e 15:00 às 20:00');
  });
  it('a saída guarda a hora; a volta vem da duração', () => {
    const t = T1();
    mudarHoraDaPausa(t, 'saida', '13:00');
    expect(t.pausaInicio).toBe('13:00');
    expect(voltaDaPausa(t)).toBe('15:00');
  });
  it('a volta acerta a duração (pausaMin)', () => {
    const t = { ...T1(), pausaInicio: '13:00' };
    mudarHoraDaPausa(t, 'volta', '14:00');
    expect(t.pausaMin).toBe(60);
    expect(horarioDoTurno(t)).toBe('09:36 às 13:00 e 14:00 às 20:00');
  });
  it('sem a saída, a volta não muda nada; saída vazia tira o campo', () => {
    const t = T1();
    mudarHoraDaPausa(t, 'volta', '14:00');
    expect(t.pausaMin).toBe(120);
    const u = { ...T1(), pausaInicio: '13:00' };
    mudarHoraDaPausa(u, 'saida', '');
    expect('pausaInicio' in u).toBe(false);
    expect(u.pausaMin).toBe(120);
  });
  it('confere antes de salvar: dentro do turno e com duração', () => {
    expect(conferirHoraDaPausa(T1(), 'T1')).toBeNull();
    expect(conferirHoraDaPausa({ ...T1(), pausaInicio: '13:00' }, 'T1')).toBeNull();
    expect(conferirHoraDaPausa({ ...T1(), pausaInicio: '19:00' }, 'T1')).toContain('precisa ficar dentro do turno');
    expect(conferirHoraDaPausa({ ...T1(), pausaMin: 0, pausaInicio: '13:00' }, 'T1')).toContain('precisa ter minutos');
  });
});
