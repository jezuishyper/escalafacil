// Horários e durações, em minutos.
import type { Turno } from './tipos.js';

export const NOMES_DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
export const NOMES_DIAS_COMPLETOS = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];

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

/** Minutos de trabalho do turno (sem a pausa). */
export function minutosLiquidos(turno: Pick<Turno, 'inicio' | 'fim' | 'pausaMin'> | null | undefined): number {
  if (!turno) return 0;
  const [inicio, fim] = intervalo(turno.inicio, turno.fim);
  const pausa = Math.max(0, Number(turno.pausaMin) || 0);
  return Math.max(0, fim - inicio - pausa);
}
