// Modos de equipe: no `independentes` as horas externas vêm vazias e nada muda (ver caracterização);
// no `compartilhada`, horas em outra loja contam para o limite semanal, os dias seguidos e o descanso.
import { describe, expect, it } from 'vitest';
import { montarSemana, validarSemana, type EntradaMotor, type HorasExternas } from '../src/index.js';
import { CENARIOS } from './caracterizacao/cenarios.js';
import { paraEntrada } from './caracterizacao/motor-novo.js';

const base = (): EntradaMotor => {
  const c = CENARIOS.find(x => x.nome === 'comercio-domingo-fechado');
  if (!c) throw new Error('cenário sumiu');
  const e = paraEntrada(c.estado, c.semana, c.hoje);
  // Ana: segunda a sexta de manhã (7h20 por dia = 36h40 na semana).
  const m = { tipo: 'TURNO' as const, turnoId: 'sh_m' };
  const f = { tipo: 'FOLGA' as const, turnoId: '' };
  e.semana = { ana: [m, m, m, m, m, f, f] };
  return e;
};
const com = (externas: HorasExternas): EntradaMotor => ({ ...base(), horasExternas: externas });
const regrasDaAna = (e: EntradaMotor) => validarSemana(e).problemas.filter(p => p.colaboradorId === 'ana').map(p => `${p.regra}:${p.dia}`);
const jornada = (data: string, inicio: string, fim: string) => ({ data, inicio, fim, pausaMin: 60, lojaId: 'loja_2' });

describe('modo independentes (sem horas externas)', () => {
  it('a semana de 5 dias fica dentro da regra', () => {
    expect(regrasDaAna(base())).toEqual([]);
  });
});

describe('modo compartilhada (horas em outra loja)', () => {
  it('horas em outra loja contam para o limite semanal', () => {
    const e = com({ ana: [jornada('2026-12-19', '08:00', '15:00')] }); // sábado, 6h
    expect(regrasDaAna(e)).toContain('limite-semanal:null');
    const semanal = validarSemana(e).problemas.find(p => p.regra === 'limite-semanal');
    expect(semanal?.gravidade).toBe('bloqueia');
    expect(semanal?.mensagem).toBe('Seriam 42h40 na semana. O máximo é 42h.');
    expect(validarSemana(e).resumo.porColaborador.ana?.minutosTrabalhados).toBe(2560);
  });

  it('dias em outra loja contam para os dias seguidos, vindos da semana anterior', () => {
    const anterior = ['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'];
    const e = com({ ana: anterior.map(d => jornada(d, '08:00', '12:00')) });
    expect(regrasDaAna(e)).toContain('dias-seguidos:null');
    expect(validarSemana(e).problemas.find(p => p.regra === 'dias-seguidos')?.mensagem)
      .toBe('Seriam 10 dias seguidos de trabalho. O máximo é 6.');
  });

  it('jornada em outra loja conta para o descanso entre jornadas', () => {
    const e = com({ ana: [jornada('2026-12-14', '15:00', '23:00')] }); // segunda à noite, antes da terça às 7h
    const descanso = validarSemana(e).problemas.find(p => p.regra === 'descanso-entre-jornadas');
    expect(descanso?.dia).toBe(1);
    expect(descanso?.mensagem).toBe('Só 8h de descanso entre Seg e Ter. O mínimo é 11h.');
  });

  it('a montagem automática evita o dia que quebraria o descanso', () => {
    const e = com({ ana: [jornada('2026-12-15', '19:00', '23:00')] }); // terça à noite (3h)
    e.semana = {};
    const linhas = montarSemana(e);
    expect(linhas.ana?.[2]?.tipo).not.toBe('TURNO'); // quarta às 7h teria só 8h de descanso
    const regras = validarSemana({ ...e, semana: linhas }).problemas.filter(p => p.colaboradorId === 'ana').map(p => p.regra);
    expect(regras).not.toContain('descanso-entre-jornadas');
    // Em aberto: a cota da 5x2 ainda não desconta os dias em outra loja, então pode sobrar "folgas-demais".
  });
});
