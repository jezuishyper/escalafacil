// Hora da pausa do turno (B1): saída e volta, opcionais. Guarda a saída (`pausaInicio`) e a duração
// (`pausaMin`); a volta é a saída + a duração. Só para mostrar: as contas da lei usam só a `pausaMin`.
import { horaDaPausa, paraHorario, paraMinutos, trechosDoTurno } from '@escalafacil/motor';
import type { Turno } from '@escalafacil/tipos';

type TurnoComPausa = Pick<Turno, 'inicio' | 'fim' | 'pausaMin' | 'pausaInicio'>;

/** "09:36 às 13:00 e 15:00 às 20:00" com a hora da pausa; "09:36 às 20:00" sem ela. */
export const horarioDoTurno = (t: TurnoComPausa): string => trechosDoTurno(t).map(([a, b]) => `${a} às ${b}`).join(' e ');

/** Volta da pausa para o campo da tela: a saída + a pausa; vazio sem a saída. */
export const voltaDaPausa = (t: TurnoComPausa): string => (t.pausaInicio ? paraHorario(paraMinutos(t.pausaInicio) + Math.max(0, Number(t.pausaMin) || 0)) : '');

/**
 * Muda a saída ou a volta da pausa no turno em edição. A saída vazia tira a hora da pausa (a duração fica).
 * A volta acerta a duração (volta − saída); sem a saída, a volta não vale.
 */
export function mudarHoraDaPausa(t: Turno, campo: 'saida' | 'volta', valor: string): void {
  if (campo === 'saida') {
    if (valor) t.pausaInicio = valor; else delete t.pausaInicio;
    return;
  }
  if (!t.pausaInicio || !valor) return;
  const min = paraMinutos(valor) - paraMinutos(t.pausaInicio);
  t.pausaMin = min < 0 ? min + 1440 : min;
}

/** O que impede salvar: a pausa marcada precisa ter duração e caber dentro do turno. */
export function conferirHoraDaPausa(t: Turno, rotulo: string): string | null {
  if (!t.pausaInicio) return null;
  if (!t.pausaMin) return `Turno ${rotulo}: com a hora da pausa, a pausa precisa ter minutos (a volta depois da saída).`;
  return horaDaPausa(t) ? null : `Turno ${rotulo}: a pausa (das ${t.pausaInicio} às ${voltaDaPausa(t)}) precisa ficar dentro do turno, entre ${t.inicio} e ${t.fim}.`;
}
