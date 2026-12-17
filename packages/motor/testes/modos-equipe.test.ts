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

describe('modo compartilhada: a regra é da pessoa, não da loja', () => {
  const m = { tipo: 'TURNO' as const, turnoId: 'sh_m' };
  const f = { tipo: 'FOLGA' as const, turnoId: '' };
  const curta = (data: string) => ({ data, inicio: '08:00', fim: '10:00', pausaMin: 0, lojaId: 'loja_2' });

  describe('dia em outra loja tira uma das 2 folgas da 5x2', () => {
    it('5 dias aqui + 1 em outra loja = só 1 folga', () => {
      const e = com({ ana: [curta('2026-12-19')] }); // sábado em outra loja
      const p = validarSemana(e).problemas.find(x => x.colaboradorId === 'ana' && x.regra === 'regime-5x2');
      expect(p?.mensagem).toBe('Ficaria só 1 folga na semana. Na escala 5x2 são 5 dias de trabalho e 2 folgas.');
    });

    it('4 dias aqui + 1 em outra loja fecha a 5x2', () => {
      const e = com({ ana: [curta('2026-12-19')] });
      e.semana = { ana: [m, m, m, m, f, f, f] };
      expect(regrasDaAna(e)).toEqual([]);
    });

    it('a montagem escala só os dias que faltam e nunca no dia em outra loja', () => {
      const e = com({ ana: [curta('2026-12-16')] }); // quarta em outra loja
      e.semana = {};
      const ana = montarSemana(e).ana ?? [];
      expect(ana[2]?.tipo).toBe('FOLGA');
      expect(ana.filter(x => x.tipo === 'TURNO')).toHaveLength(4);
      expect(regrasDaAna({ ...e, semana: { ana } })).toEqual([]);
    });
  });

  describe('domingo em outra loja conta no rodízio de domingos', () => {
    const domingoAberto = (): EntradaMotor => {
      const c = CENARIOS.find(x => x.nome === 'comercio-domingo-aberto');
      if (!c) throw new Error('cenário sumiu');
      return paraEntrada(c.estado, c.semana, c.hoje);
    };

    it('mulher: domingo passado em outra loja e este aqui = 2 seguidos (quinzenal)', () => {
      const e = { ...domingoAberto(), semanaAnterior: {}, horasExternas: { ana: [curta('2026-12-13')] } };
      e.semana = { ana: [m, m, m, m, f, f, m] };
      const p = validarSemana(e).problemas.find(x => x.colaboradorId === 'ana' && x.regra === 'domingo');
      expect(p?.mensagem).toBe('Seriam 2 domingos seguidos. A lei dá às mulheres folga em domingos alternados.');
    });

    it('mulher: domingo passado aqui e este em outra loja também conta', () => {
      const e = { ...domingoAberto(), horasExternas: { ana: [curta('2026-12-20')] } };
      e.semanaAnterior = { ana: [m, m, m, m, f, f, m] };
      e.semana = { ana: [f, m, m, m, m, f, f] };
      expect(validarSemana(e).problemas.find(x => x.colaboradorId === 'ana' && x.regra === 'domingo')?.mensagem)
        .toBe('Seriam 2 domingos seguidos. A lei dá às mulheres folga em domingos alternados.');
    });

    it('homem no comércio: 2 domingos em outra loja + este aqui = 3 (máximo 2)', () => {
      const e = { ...domingoAberto(), semanaAnterior: {}, horasExternas: { bruno: [curta('2026-12-06'), curta('2026-12-13')] } };
      e.maisSemanasAnteriores = [];
      e.semana = { bruno: [m, m, m, m, f, f, m] };
      expect(validarSemana(e).problemas.find(x => x.colaboradorId === 'bruno' && x.regra === 'domingo')?.mensagem)
        .toBe('Seriam 3 domingos seguidos. O máximo é 2.');
    });

    it('a montagem não põe no domingo a mulher que trabalhou o domingo passado em outra loja', () => {
      const e = { ...domingoAberto(), semanaAnterior: {}, semana: {}, horasExternas: { ana: [curta('2026-12-13')], duda: [curta('2026-12-13')] } };
      const linhas = montarSemana(e);
      expect(linhas.ana?.[6]?.tipo).toBe('FOLGA');
      expect(linhas.duda?.[6]?.tipo).toBe('FOLGA');
    });
  });
});

describe('modo compartilhada no app: só o total de minutos por dia, sem horário nem loja', () => {
  const soMinutos = (data: string, minutos: number) => ({ data, minutos, inicio: '', fim: '', pausaMin: 0, lojaId: '' });

  it('conta para o limite semanal igual à jornada com horário', () => {
    const e = com({ ana: [soMinutos('2026-12-19', 360)] }); // sábado, 6h
    expect(validarSemana(e).resumo.porColaborador.ana?.minutosTrabalhados).toBe(2560);
    expect(validarSemana(e).problemas.find(p => p.regra === 'limite-semanal')?.mensagem).toBe('Seriam 42h40 na semana. O máximo é 42h.');
  });

  it('conta para os dias seguidos', () => {
    const anterior = ['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'];
    expect(regrasDaAna(com({ ana: anterior.map(d => soMinutos(d, 240)) }))).toContain('dias-seguidos:null');
  });

  it('sem horário, não inventa problema de descanso entre jornadas', () => {
    expect(regrasDaAna(com({ ana: [soMinutos('2026-12-14', 480)] }))).not.toContain('descanso-entre-jornadas:1');
  });
});
