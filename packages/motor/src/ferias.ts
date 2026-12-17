// Férias por período (data de início e fim). Os dias entram na semana como ausência marcada com
// `ferias`, por cima do que estava escalado: cancelar as férias devolve a escala de antes.
import { somarDias } from './datas.js';
import type { Celula, PeriodoDeFerias } from './tipos.js';

export const FERIAS = (): Celula => ({ tipo: 'AUSENCIA', turnoId: '', ferias: true });

/** Dias da semana (0 a 6) que caem em algum dos períodos. */
export function diasDeFerias(periodos: PeriodoDeFerias[] | undefined, segunda: string): number[] {
  if (!periodos?.length) return [];
  return [0, 1, 2, 3, 4, 5, 6].filter(d => {
    const data = somarDias(segunda, d);
    return periodos.some(p => p.inicio <= data && data <= p.fim);
  });
}

/** A semana com os dias de férias marcados. Não altera a linha recebida. */
export const comFerias = (linha: Celula[], dias: number[]): Celula[] =>
  (dias.length ? linha.map((c, d) => (dias.includes(d) ? FERIAS() : c)) : linha);
