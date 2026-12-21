// API pública do motor: formato da saída, pureza e escolha do pacote pela vigência.
import { describe, expect, it } from 'vitest';
import { ajustarTurno, conferirTurno, escolherPacote, montarSemana, simular, sugerirCorrecao, validarSemana, type Celula } from '../src/index.js';
import { CENARIOS } from './caracterizacao/cenarios.js';
import { paraEntrada } from './caracterizacao/motor-novo.js';
import { PACOTE_FASE1, PACOTE_FASE2 } from './caracterizacao/pacotes.js';

const entradaDe = (nome: string) => {
  const c = CENARIOS.find(x => x.nome === nome);
  if (!c) throw new Error(nome);
  return paraEntrada(c.estado, c.semana, c.hoje);
};
const T = (turnoId: string): Celula => ({ tipo: 'TURNO', turnoId });
const F: Celula = { tipo: 'FOLGA', turnoId: '' };

describe('escolherPacote', () => {
  const real = [{ ...PACOTE_FASE1, inicio: '2026-12-16' }, PACOTE_FASE2];
  it('usa 42h até a semana de 06 a 12/12/2027', () => {
    expect(escolherPacote(real, '2027-12-06').id).toBe('phase1');
  });
  it('semana da virada (13 a 19/12/2027, metade em cada fase): usa a mais restritiva, 40h, na semana inteira', () => {
    expect(escolherPacote(real, '2027-12-13').id).toBe('phase2');
  });
  it('a primeira semana de 42h é a que contém 16/12/2026', () => {
    expect(escolherPacote(real, '2026-12-14').id).toBe('phase1');
  });
  it('recusa semana sem pacote vigente', () => {
    expect(() => escolherPacote(real, '2026-12-07')).toThrow('Nenhum pacote');
  });
  it('loja que adiantou a fase usa 40h já em 2026', () => {
    expect(escolherPacote(real, '2026-12-14', { antecipar: true }).id).toBe('phase2');
    expect(escolherPacote(real, '2028-01-03', { antecipar: true }).id).toBe('phase2');
  });
});

describe('validarSemana', () => {
  it('devolve problemas no formato combinado e o resumo', () => {
    const e = entradaDe('comercio-domingo-fechado');
    e.semana = { ana: [T('sh_m'), T('sh_m'), T('sh_m'), T('sh_m'), T('sh_m'), T('sh_m'), F] };
    const { problemas, resumo } = validarSemana(e);
    expect(problemas).toEqual([expect.objectContaining({
      regra: 'regime-5x2', gravidade: 'bloqueia', colaboradorId: 'ana', dia: null,
      mensagem: 'Ficaria só 1 folga na semana. Na escala 5x2 são 5 dias de trabalho e 2 folgas.',
      baseLegal: expect.stringContaining('EC 141/2026'), sugestoes: [],
    }), expect.objectContaining({
      regra: 'limite-semanal', gravidade: 'bloqueia', mensagem: 'Seriam 44h na semana. O máximo é 42h.',
    })]);
    expect(resumo).toMatchObject({ segunda: '2026-12-14', pacote: 'phase1', bloqueios: 2, alertas: 0 });
    expect(resumo.porColaborador.ana).toMatchObject({ diasTrabalhados: 6, folgas: 1, valido: false, valido5x2: false });
  });

  it('turno acima do limite diário e intervalo curto bloqueiam', () => {
    const e = entradaDe('turnos-fora-da-lei');
    e.semana = { ana: [T('sh_l'), T('sh_l'), T('sh_l'), T('sh_l'), F, F, F] };
    const graves = validarSemana(e).problemas.map(p => `${p.regra}/${p.gravidade}`);
    expect(graves).toEqual(expect.arrayContaining(['turno-limite-diario/bloqueia', 'turno-pausa-minima/bloqueia']));
  });

  it('não altera a entrada (função pura) e repete o resultado', () => {
    const e = entradaDe('dias-seguidos-semana-anterior');
    const copia = structuredClone(e);
    const a = montarSemana(e);
    expect(e).toEqual(copia);
    expect(montarSemana(e)).toEqual(a);
  });
});

describe('sugerirCorrecao e simular', () => {
  it('corrige uma semana sem folga', () => {
    const e = entradaDe('comercio-domingo-fechado');
    e.semana = { ...montarSemana(e), ana: Array.from({ length: 7 }, () => T('sh_m')) };
    const r = sugerirCorrecao(e, 'ana');
    expect(r.corrigiu).toBe(true);
    expect(validarSemana({ ...e, semana: { ...e.semana, ana: r.semana } }).problemas.filter(p => p.colaboradorId === 'ana')).toEqual([]);
  });

  it('simular mostra só o problema que a mudança cria', () => {
    const e = entradaDe('comercio-domingo-fechado');
    e.semana = { ana: [T('sh_m'), T('sh_m'), T('sh_m'), T('sh_m'), T('sh_m'), F, F] };
    const r = simular(e, 'ana', [T('sh_m'), T('sh_m'), T('sh_m'), T('sh_m'), T('sh_m'), T('sh_m'), F]);
    expect(r.problemasNovos.map(p => p.regra)).toEqual(['regime-5x2', 'limite-semanal']);
  });
});

describe('turnos', () => {
  const turno = { id: 'x', nome: 'Longo', codigo: 'L', inicio: '07:00', fim: '17:00', pausaMin: 30 };
  it('confere limite diário e pausa', () => {
    expect(conferirTurno(turno, PACOTE_FASE1).map(p => p.regra)).toEqual(['turno-limite-diario', 'turno-pausa-minima']);
  });
  it('a explicação da pausa máxima usa o número do pacote (achado 4.4)', () => {
    const partido = { id: 'p', nome: 'Partido', codigo: 'P', inicio: '07:00', fim: '19:00', pausaMin: 240 };
    const comum = conferirTurno(partido, PACOTE_FASE1).find(p => p.regra === 'turno-pausa-maxima');
    expect(comum?.explicacao).toContain('pausa maior que 2h,');
    const tresHoras = { ...PACOTE_FASE1, pausa: { ...PACOTE_FASE1.pausa, pausaMaximaMin: 180 } };
    expect(conferirTurno(partido, tresHoras).find(p => p.regra === 'turno-pausa-maxima')?.explicacao).toContain('pausa maior que 3h,');
  });
  it('ajusta o turno para a lei de hoje sem alterar o original', () => {
    const r = ajustarTurno(turno, [PACOTE_FASE1, PACOTE_FASE2], '2026-12-16');
    expect(r).toEqual({ mudou: true, turno: { ...turno, pausaMin: 60, fim: '16:24' } });
    expect(turno.pausaMin).toBe(30);
    expect(ajustarTurno(turno, [PACOTE_FASE1, PACOTE_FASE2], '2027-12-16').turno.fim).toBe('16:00');
  });
});

describe('fase da lei na validação', () => {
  const D = (id: string): Celula => ({ tipo: 'TURNO', turnoId: id });
  it('semana da virada (13 a 19/12/2027): 40h e 8h na semana inteira, inclusive segunda e terça', () => {
    const e = entradaDe('fase2-turno-8h24');
    e.pacotes = [{ ...PACOTE_FASE1, inicio: '2026-12-16' }, PACOTE_FASE2];
    e.semana = { ana: [D('sh_d'), D('sh_d'), D('sh_d'), D('sh_d'), D('sh_d'), F, F] }; // 5 x 8h24 = 42h
    const { problemas, resumo } = validarSemana(e);
    expect(resumo.pacote).toBe('phase2');
    expect(problemas.map(p => p.mensagem)).toEqual(expect.arrayContaining([
      'O turno Dia todo tem 8h24 de trabalho. O limite é 8h por dia.',
      'Seriam 42h na semana. O máximo é 40h.',
    ]));
  });

  it('adiantar a fase de 40h: desligado por padrão, ligado na configuração da loja', () => {
    const e = entradaDe('fase1-ultima-semana');
    e.segunda = '2026-12-14';
    e.hoje = '2026-12-14';
    e.semana = { ana: [D('sh_d'), D('sh_d'), D('sh_d'), D('sh_d'), D('sh_d'), F, F] };
    expect(e.loja.anteciparFase40h).toBeUndefined();
    expect(validarSemana(e).resumo.pacote).toBe('phase1');
    expect(validarSemana(e).problemas).toEqual([]);

    const adiantada = { ...e, loja: { ...e.loja, anteciparFase40h: true } };
    expect(validarSemana(adiantada).resumo.pacote).toBe('phase2');
    expect(validarSemana(adiantada).problemas.map(p => p.mensagem)).toContain('Seriam 42h na semana. O máximo é 40h.');
  });
});
