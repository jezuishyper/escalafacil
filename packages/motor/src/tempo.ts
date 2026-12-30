// Horários e durações, em minutos.
import { diaDaSemana, somarDias } from './datas.js';
import type { Turno } from './tipos.js';

// Na ordem da configuração da loja (segunda a domingo). Para os dias de uma semana da escala, use nomeDoDia.
export const NOMES_DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
export const NOMES_DIAS_COMPLETOS = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];

/** Nome curto do dia que está na posição `d` da semana que começa em `inicio` ("Dom", na posição 0 da que começa no domingo). */
export const nomeCurtoDoDia = (inicio: string, d: number): string => NOMES_DIAS[diaDaSemana(somarDias(inicio, d))] ?? '';
/** O mesmo, por extenso: "Domingo". */
export const nomeDoDia = (inicio: string, d: number): string => NOMES_DIAS_COMPLETOS[diaDaSemana(somarDias(inicio, d))] ?? '';
/** "no domingo", "na segunda". */
export const noDiaDaSemana = (inicio: string, d: number): string =>
  `${diaDaSemana(somarDias(inicio, d)) > 4 ? 'no' : 'na'} ${nomeDoDia(inicio, d).toLowerCase()}`;

/** "07:30" → 450. Texto inválido vale 0. */
export function paraMinutos(hhmm: string | undefined): number {
  if (!hhmm || !hhmm.includes(':')) return 0;
  const [h, m] = hhmm.split(':').map(Number) as [number, number];
  return (Number.isNaN(h) ? 0 : h) * 60 + (Number.isNaN(m) ? 0 : m);
}

/** 450 → "07:30" (dá a volta no dia). */
export function paraHorario(totalMin: number): string {
  const m = ((Math.round(totalMin) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Para ler na tela: 42h, 33h36, 24 min. */
export function formatarHoras(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return !h && m ? `${m} min` : `${h}h${m ? String(m).padStart(2, '0') : ''}`;
}

/** Início e fim em minutos; fim menor ou igual ao início passa da meia-noite. */
export function intervalo(inicio: string, fim: string): [number, number] {
  const a = paraMinutos(inicio);
  const b = paraMinutos(fim);
  return [a, b <= a ? b + 1440 : b];
}

type TurnoComPausa = Pick<Turno, 'inicio' | 'fim' | 'pausaMin' | 'pausaInicio'>;

/**
 * Saída e volta da pausa, quando o turno tem a hora da pausa e ela cabe inteira dentro do turno
 * (depois da entrada e antes da saída). Hora fora do formato, pausa zero ou fora do turno: null
 * (o turno aparece só com a entrada e a saída, como antes).
 */
export function horaDaPausa(t: TurnoComPausa | null | undefined): { saida: string; volta: string } | null {
  if (!t?.pausaInicio || !/^([01]\d|2[0-3]):[0-5]\d$/.test(t.pausaInicio)) return null;
  const pausa = Math.max(0, Number(t.pausaMin) || 0);
  if (!pausa) return null;
  const [de, ate] = intervalo(t.inicio, t.fim);
  let saida = paraMinutos(t.pausaInicio);
  if (saida < de) saida += 1440;
  if (saida <= de || saida + pausa >= ate) return null;
  return { saida: paraHorario(saida), volta: paraHorario(saida + pausa) };
}

/** Os trechos de trabalho do turno: dois com a hora da pausa ([entrada, saída], [volta, fim]), um sem ela. */
export function trechosDoTurno(t: TurnoComPausa): [string, string][] {
  const p = horaDaPausa(t);
  return p ? [[t.inicio, p.saida], [p.volta, t.fim]] : [[t.inicio, t.fim]];
}

/** Minutos de trabalho do turno (sem a pausa). */
export function minutosLiquidos(turno: Pick<Turno, 'inicio' | 'fim' | 'pausaMin'> | null | undefined): number {
  if (!turno) return 0;
  const [inicio, fim] = intervalo(turno.inicio, turno.fim);
  const pausa = Math.max(0, Number(turno.pausaMin) || 0);
  return Math.max(0, fim - inicio - pausa);
}
