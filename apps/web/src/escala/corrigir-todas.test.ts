import { faltasDaSemana, sugerirCorrecao, validarSemana, type Celula, type EntradaMotor, type PacoteRegras } from '@escalafacil/motor';
import { describe, expect, it } from 'vitest';
import { corrigirTodas } from './corrigir-todas.js';

const PACOTE: PacoteRegras = {
  id: '2026-12-42h', versao: 1, inicio: '2026-12-16', fim: '2027-12-15', limiteSemanalMin: 2520, limiteDiarioMin: 504, divisorSalarioHora: 210,
  folgasPorSemana: 2, maxDiasSeguidos: 6, descansoMin: { semFolga: 660, umaFolga: 2100, duasFolgas: 3540 },
  domingosSeguidos: { homemComercio: 2, homemServicos: 3, mulher: 1, naoInformado: 1 },
  pausa: { acimaDeMinCurta: 240, pausaCurtaMin: 15, acimaDeMinLonga: 360, pausaLongaMin: 60, pausaMaximaMin: 120 },
};
const T: Celula = { tipo: 'TURNO', turnoId: 'm' };
const F: Celula = { tipo: 'FOLGA', turnoId: '' };
const IDS = ['a', 'b', 'c', 'd'];
/** Quatro no Caixa, mínimo 2 por dia, todos com 6 dias de trabalho (só 1 folga). */
const entrada = (semana: Record<string, Celula[]> = Object.fromEntries(IDS.map(id => [id, [T, T, T, T, T, T, F]]))): EntradaMotor => ({
  segunda: '2027-01-04', hoje: '2027-01-04', pacotes: [PACOTE], feriados: [],
  loja: {
    id: 'l', cidadeId: 'c', segmento: 'comercio', modo: 'unico',
    dias: [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: dia < 6, inicio: '07:00', fim: '20:00' })),
    turnos: [{ id: 'm', nome: 'Manhã', codigo: 'M', inicio: '07:00', fim: '15:00', pausaMin: 60 }],
    setores: [{ id: 'cx', nome: 'Caixa', minimo: 2, modoMinimo: 'dia' }],
  },
  colaboradores: IDS.map(id => ({ id, nome: id, setorId: 'cx', turnoPadraoId: 'm', sexo: 'M' as const })),
  semanaAnterior: {}, semana, semanaSeguinte: {}, horasExternas: {},
});

describe('corrigir todas', () => {
  it('cada correção conta com as anteriores: ninguém fica fora da regra e o mínimo continua coberto', async () => {
    const e = entrada();
    const antes = JSON.stringify(e);
    const r = await corrigirTodas(e, IDS);
    expect(r.feitas.map(f => f.colab)).toEqual(IDS);
    expect(r).toMatchObject({ semJeito: [], sobra: [], faltas: { antes: 0, depois: 0 } });
    const depois = { ...e, semana: Object.fromEntries(r.feitas.map(f => [f.colab, f.correcao.semana])) };
    expect(validarSemana(depois).problemas).toEqual([]);
    expect(faltasDaSemana(depois)).toEqual([]);
    expect(JSON.stringify(e)).toBe(antes); // não mexe na entrada
  });
  it('uma por uma sem contar com as outras daria a folga no mesmo dia (o que esta função evita)', () => {
    const e = entrada();
    const soltas = { ...e, semana: Object.fromEntries(IDS.map(id => [id, sugerirCorrecao(e, id).semana])) };
    expect(faltasDaSemana(soltas).length).toBeGreaterThan(0);
  });
  it('quem o banco não deixa gravar fica como está e continua na lista do que falta', async () => {
    const r = await corrigirTodas(entrada(), IDS, x => x.colab !== 'b');
    expect(r.feitas.map(f => f.colab)).toEqual(['a', 'c', 'd']);
    expect(r.semJeito).toEqual(['b']);
    expect(new Set(r.sobra.map(p => p.colaboradorId))).toEqual(new Set(['b']));
  });
});
