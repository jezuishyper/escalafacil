import type { DiaFuncionamento } from '@escalafacil/tipos';
import { describe, expect, it } from 'vitest';
import { aplicarAosDiasAbertos, horarioSugerido } from './horario-loja.js';

const dias = (): DiaFuncionamento[] => [
  { dia: 0, aberto: true, inicio: '08:00', fim: '20:00' },
  { dia: 1, aberto: true, inicio: '07:30', fim: '21:00' },
  { dia: 2, aberto: true, inicio: '', fim: '' },
  { dia: 3, aberto: true, inicio: '08:00', fim: '20:00' },
  { dia: 4, aberto: true, inicio: '08:00', fim: '20:00' },
  { dia: 5, aberto: true, inicio: '08:00', fim: '20:00' },
  { dia: 6, aberto: false, inicio: '08:00', fim: '13:00' },
];

describe('mesmo horário todos os dias', () => {
  it('preenche abertura e fechamento de todos os dias abertos', () => {
    const r = aplicarAosDiasAbertos(dias(), '07:00', '22:00');
    expect(r.quantos).toBe(6);
    expect(r.dias.filter(d => d.aberto).map(d => `${d.inicio}-${d.fim}`)).toEqual(Array(6).fill('07:00-22:00'));
  });

  it('dia fechado fica fechado e com o horário que tinha', () => {
    const r = aplicarAosDiasAbertos(dias(), '07:00', '22:00');
    expect(r.dias[6]).toEqual({ dia: 6, aberto: false, inicio: '08:00', fim: '13:00' });
  });

  it('depois de aplicar, dá para mudar um dia só (domingo mais cedo) e fechar outro', () => {
    const todos = dias().map(d => ({ ...d, aberto: true }));
    const r = aplicarAosDiasAbertos(todos, '08:00', '20:00');
    const ajustados = r.dias.map(d => (d.dia === 6 ? { ...d, fim: '13:00' } : d.dia === 2 ? { ...d, aberto: false } : d));
    expect(ajustados.map(d => (d.aberto ? `${d.inicio}-${d.fim}` : 'fechado'))).toEqual([
      '08:00-20:00', '08:00-20:00', 'fechado', '08:00-20:00', '08:00-20:00', '08:00-20:00', '08:00-13:00',
    ]);
  });

  it('não altera a lista recebida e guarda os mesmos campos de sempre', () => {
    const antes = dias();
    const copia = JSON.parse(JSON.stringify(antes)) as DiaFuncionamento[];
    const r = aplicarAosDiasAbertos(antes, '06:00', '23:00');
    expect(antes).toEqual(copia);
    r.dias.forEach(d => expect(Object.keys(d).sort()).toEqual(['aberto', 'dia', 'fim', 'inicio']));
  });

  it('sugere o horário mais comum entre os dias abertos', () => {
    expect(horarioSugerido(dias())).toEqual({ inicio: '08:00', fim: '20:00' });
    expect(horarioSugerido(dias().map(d => ({ ...d, aberto: false })))).toEqual({ inicio: '', fim: '' });
  });
});
