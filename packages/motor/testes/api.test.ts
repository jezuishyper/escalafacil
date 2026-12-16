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
  it('usa 42h até a semana que termina antes de 16/12/2027', () => {
    expect(escolherPacote(real, '2027-12-12').id).toBe('phase1');
  });
  it('a semana que contém 16/12/2027 já usa 40h', () => {
    expect(escolherPacote(real, '2027-12-19').id).toBe('phase2');
  });
  it('recusa semana sem pacote vigente', () => {
    expect(() => escolherPacote(real, '2026-12-13')).toThrow('Nenhum pacote');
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

  it('alerta do turno configurado não bloqueia', () => {
    const e = entradaDe('turnos-fora-da-lei');
    e.semana = { ana: [T('sh_l'), T('sh_l'), T('sh_l'), T('sh_l'), F, F, F] };
    const graves = validarSemana(e).problemas.map(p => `${p.regra}/${p.gravidade}`);
    expect(graves).toEqual(expect.arrayContaining(['turno-limite-diario/alerta', 'turno-pausa-minima/alerta']));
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
  it('ajusta o turno para a lei de hoje sem alterar o original', () => {
    const r = ajustarTurno(turno, [PACOTE_FASE1, PACOTE_FASE2], '2026-12-16');
    expect(r).toEqual({ mudou: true, turno: { ...turno, pausaMin: 60, fim: '16:24' } });
    expect(turno.pausaMin).toBe(30);
    expect(ajustarTurno(turno, [PACOTE_FASE1, PACOTE_FASE2], '2027-12-16').turno.fim).toBe('16:00');
  });
});
