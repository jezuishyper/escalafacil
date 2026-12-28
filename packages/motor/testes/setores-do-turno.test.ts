// Turno liberado só para alguns setores (Turno.setores): o mínimo "por turno" do setor só é cobrado nos
// turnos liberados para ele. Sem o campo (ou fora do formato), todos os setores, como sempre foi.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { diasDaSemana, faltasDaSemana, montarSemana, turnoAtendeSetor, type Celula, type EntradaMotor, type Turno } from '../src/index.js';
import { criarContexto } from '../src/contexto.js';
import { buscar } from '../src/montagem.js';
import { CENARIOS } from './caracterizacao/cenarios.js';
import { executarNoMotor } from './caracterizacao/motor-novo.js';
import { PACOTE_FASE1 } from './caracterizacao/pacotes.js';

const SEG = '2027-01-04';
const T = (turnoId: string): Celula => ({ tipo: 'TURNO', turnoId });
const F: Celula = { tipo: 'FOLGA', turnoId: '' };
const semana = (turnoId: string, dias: number[]): Celula[] => [0, 1, 2, 3, 4, 5, 6].map(d => (dias.includes(d) ? T(turnoId) : F));

/** Quatro turnos; `liberados` diz quais atendem o açougue (null = nenhum turno com o campo). O caixa vai em todos. */
function turnos(liberados: string[] | null): Turno[] {
  return ([['t1', '06:00', '14:20'], ['t2', '08:00', '16:20'], ['t3', '12:00', '20:20'], ['t4', '14:00', '22:20']] as const).map(([id, inicio, fim]) => ({
    id, nome: id.toUpperCase(), codigo: id.toUpperCase(), inicio, fim, pausaMin: 60,
    ...(liberados && !liberados.includes(id) ? { setores: ['cx'] } : {}),
  }));
}
function entrada(liberados: string[] | null, o: Partial<EntradaMotor> = {}, modoMinimo: 'turno' | 'dia' = 'turno'): EntradaMotor {
  return {
    segunda: SEG, hoje: SEG, pacotes: [PACOTE_FASE1],
    loja: {
      id: 'l', cidadeId: 'gravatá', segmento: 'comercio', modo: 'turnos',
      dias: [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: true, inicio: '06:00', fim: '23:00' })),
      turnos: turnos(liberados),
      setores: [{ id: 'ac', nome: 'Açougue', minimo: 1, modoMinimo }, { id: 'cx', nome: 'Caixa', minimo: 0, modoMinimo: 'dia' }],
    },
    feriados: [],
    colaboradores: [
      { id: 'ana', nome: 'Ana', setorId: 'ac', turnoPadraoId: 't1', sexo: 'F' },
      { id: 'caio', nome: 'Caio', setorId: 'ac', turnoPadraoId: 't3', sexo: 'M' },
    ],
    semanaAnterior: {}, semanaSeguinte: {}, horasExternas: {},
    // Ana (T1) de segunda a sexta; Caio (T3) de segunda a quinta e no sábado.
    semana: { ana: semana('t1', [0, 1, 2, 3, 4]), caio: semana('t3', [0, 1, 2, 3, 5]) },
    ...o,
  };
}
const resumo = (e: EntradaMotor) => faltasDaSemana(e).map(f => `${f.setorId}|${f.dia}|${f.turnoId}|${f.falta}`);

describe('turno só para alguns setores: as faltas', () => {
  it('açougue só no T1 e no T3: sem falta no T2 e no T4; falta no T1 e no T3 quando falta gente', () => {
    expect(resumo(entrada(['t1', 't3']))).toEqual(['ac|4|t3|1', 'ac|5|t1|1', 'ac|6|t1|1', 'ac|6|t3|1']);
  });
  it('sem o campo, os 4 turnos são cobrados (como sempre foi)', () => {
    const faltas = resumo(entrada(null));
    expect(faltas).toHaveLength(4 + 14);
    expect(faltas.filter(f => /t2|t4/.test(f))).toHaveLength(14);
  });
  it('mínimo por dia não muda', () => {
    const semGente = { semana: { ana: semana('t1', [0]) } };
    expect(resumo(entrada(['t1', 't3'], semGente, 'dia'))).toEqual(resumo(entrada(null, semGente, 'dia')));
    expect(resumo(entrada(['t1', 't3'], semGente, 'dia'))).toHaveLength(6);
  });
  it('a lista de turnos do dia continua inteira (a tela mostra todos)', () => {
    expect(diasDaSemana(entrada(['t1', 't3']))[0]?.turnos.map(t => t.id)).toEqual(['t1', 't2', 't3', 't4']);
  });
});

describe('turno só para alguns setores: a montagem', () => {
  const comBia = (liberados: string[] | null) => entrada(liberados, {
    semana: {}, colaboradores: [{ id: 'bia', nome: 'Bia', setorId: 'ac', turnoPadraoId: 't2', sexo: 'F' }],
  });
  it('não chama ninguém no domingo para cobrir um turno que o setor não tem', () => {
    expect(montarSemana(comBia(null)).bia?.[6]).toEqual(T('t2')); // T2 cobrado: vai no domingo
    expect(montarSemana(comBia(['t1', 't3'])).bia?.[6]).toEqual(F);
  });
  it('quem está num turno fora da lista continua na escala, no turno dela (nada é apagado)', () => {
    const linha = montarSemana(comBia(['t1', 't3'])).bia ?? [];
    expect(linha.filter(c => c.tipo === 'TURNO')).toHaveLength(5);
    expect(linha.every(c => c.tipo === 'FOLGA' || c.turnoId === 't2')).toBe(true);
  });
  it('a busca de combinação não persegue o mínimo num turno que o setor não tem', () => {
    // Sábado pede 3 no turno e tem 2; nos outros dias o T2 já tem a pessoa que precisa.
    const colegas = ['c1', 'c2'].map(id => ({ id, nome: id, setorId: 'ac', turnoPadraoId: 't2', sexo: 'M' as const }));
    const achada = (liberados: string[] | null) => {
      const e = entrada(liberados, {
        colaboradores: [{ id: 'bia', nome: 'Bia', setorId: 'ac', turnoPadraoId: 't2', sexo: 'F' }, ...colegas],
        semana: { bia: semana('', []), c1: semana('t2', [0, 1, 2, 5]), c2: semana('t2', [3, 4, 5, 6]) },
      });
      e.loja.setores = [{ id: 'ac', nome: 'Açougue', minimo: 1, modoMinimo: 'turno', minimoPorDia: { sab: 3 } }];
      const ctx = criarContexto(e);
      return ctx.colaboradores[0] ? buscar(ctx, ctx.colaboradores[0], SEG, () => false) : null;
    };
    expect(achada(null)?.[5]?.tipo).toBe('TURNO');
    expect(achada(['t1', 't3'])?.[5]?.tipo).toBe('FOLGA');
  });
});

describe('sem o campo, vazio ou fora do formato: todos os setores', () => {
  const tortos: [string, unknown][] = [['lista vazia', []], ['nulo', null], ['texto', 'cx'], ['número', 3], ['mapa', { cx: true }], ['lista sem nenhum texto', [1, null, '']]];
  it.each(tortos)('%s = todos', (_nome, valor) => {
    const e = entrada(null);
    e.loja.turnos = e.loja.turnos.map(t => ({ ...t, setores: valor as string[] }));
    expect(resumo(e)).toEqual(resumo(entrada(null)));
    expect(montarSemana(e)).toEqual(montarSemana(entrada(null)));
  });
  it('turnoAtendeSetor', () => {
    expect(turnoAtendeSetor({}, 'ac')).toBe(true);
    expect(turnoAtendeSetor({ setores: [] }, 'ac')).toBe(true);
    expect(turnoAtendeSetor({ setores: ['cx'] }, 'ac')).toBe(false);
    expect(turnoAtendeSetor({ setores: ['cx', 'ac'] }, 'ac')).toBe(true);
  });

  // Os 27 cenários dourados (motor = legado) com todos os setores marcados em todos os turnos (sem o campo: motor-novo.test.ts).
  const referencia = (nome: string): unknown =>
    JSON.parse(readFileSync(new URL(`./caracterizacao/__dourados__/${nome}.json`, import.meta.url), 'utf8'));
  const comTodos = (e: EntradaMotor): EntradaMotor => ({
    ...e, loja: { ...e.loja, turnos: e.loja.turnos.map(t => ({ ...t, setores: e.loja.setores.map(s => s.id) })) },
  });
  it.each(CENARIOS.map(c => [c.nome, c] as const))('dourado com todos os setores marcados: %s', (nome, c) => {
    expect(JSON.parse(JSON.stringify(executarNoMotor(c, comTodos)))).toEqual(referencia(nome));
  });
});
