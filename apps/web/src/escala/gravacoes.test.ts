import type { Celula } from '@escalafacil/motor';
import type { LinhaDaSemana } from '@escalafacil/tipos';
import { describe, expect, it } from 'vitest';
import { gravacoesDaCorrecao, linhaNova } from './gravacoes.js';

const T = (turnoId = 'm'): Celula => ({ tipo: 'TURNO', turnoId });
const F: Celula = { tipo: 'FOLGA', turnoId: '' };
const A: Celula = { tipo: 'AUSENCIA', turnoId: '' };

describe('linhaNova com férias', () => {
  const X: Celula = { tipo: 'AUSENCIA', turnoId: '', ferias: true };
  it('o dia de férias não é gravado: fica o que estava escalado antes', () => {
    const antes: LinhaDaSemana = { dias: [T(), T(), A, T(), T(), F, F], versao: 3, atualizadoPor: 'x', ausencias: [{ dia: 2, motivo: 'Atestado' }] };
    const g = linhaNova('2027-01-04', 'ana', [X, X, X, T('n'), T(), F, F], antes);
    expect(g.dias).toEqual([T(), T(), A, T('n'), T(), F, F]);
    expect(g.ausencias).toEqual([{ dia: 2, motivo: 'Atestado' }]);
  });
  it('sem linha antes: o dia de férias fica como folga', () => {
    expect(linhaNova('2027-01-04', 'ana', [X, T(), T(), T(), T(), T(), F], undefined).dias[0]).toEqual(F);
  });
});

describe('gravacoesDaCorrecao', () => {
  it('a semana seguinte mantém as ausências que já estavam marcadas (bug: gravava vazio)', () => {
    const seguinte: LinhaDaSemana = {
      dias: [A, A, T(), T(), T(), F, F], versao: 4, atualizadoPor: 'gerente',
      ausencias: [{ dia: 0, motivo: 'Atestado' }, { dia: 1, motivo: 'Atestado' }],
    };
    const atual: LinhaDaSemana = { dias: [T(), T(), T(), T(), T(), T(), T()], versao: 2, atualizadoPor: 'gerente', ausencias: [] };
    const g = gravacoesDaCorrecao('ana', '2026-12-14', '2026-12-21', atual, seguinte, {
      semana: [T(), T(), T(), T(), T(), F, F],
      semanaSeguinte: [A, A, F, T(), T(), T(), F],
    });
    expect(g).toHaveLength(2);
    expect(g[1]).toMatchObject({ semana: '2026-12-21', versaoVista: 4, ausencias: seguinte.ausencias });
  });

  it('a semana da tela mantém as ausências dela e leva a versão vista', () => {
    const atual: LinhaDaSemana = { dias: [A, T(), T(), T(), T(), T(), T()], versao: 7, atualizadoPor: 'x', ausencias: [{ dia: 0, motivo: 'Férias' }] };
    const [g] = gravacoesDaCorrecao('ana', '2026-12-14', '2026-12-21', atual, undefined, { semana: [A, T(), T(), T(), T(), F, F] });
    expect(g).toMatchObject({ semana: '2026-12-14', versaoVista: 7, ausencias: [{ dia: 0, motivo: 'Férias' }] });
  });

  it('ausência de um dia que deixou de ser ausência não fica para trás', () => {
    const seguinte: LinhaDaSemana = { dias: [A, T(), T(), T(), T(), F, F], versao: 1, atualizadoPor: 'x', ausencias: [{ dia: 0, motivo: 'Atestado' }, { dia: 3, motivo: 'velha' }] };
    const g = gravacoesDaCorrecao('ana', '2026-12-14', '2026-12-21', undefined, seguinte, { semana: [T(), T(), T(), T(), T(), F, F], semanaSeguinte: [A, F, T(), T(), T(), T(), F] });
    expect(g[1]?.ausencias).toEqual([{ dia: 0, motivo: 'Atestado' }]);
  });

  it('sem linha na semana seguinte: versão 0 e nenhuma ausência', () => {
    const g = gravacoesDaCorrecao('ana', '2026-12-14', '2026-12-21', undefined, undefined, { semana: [T(), T(), T(), T(), T(), F, F], semanaSeguinte: [F, T(), T(), T(), T(), T(), F] });
    expect(g[1]).toMatchObject({ versaoVista: 0, ausencias: [] });
  });
});
