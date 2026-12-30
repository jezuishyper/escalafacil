// A semana que atravessa a virada do mês aparece em duas páginas: a de dezembro vai até o dia 31 e a de janeiro começa
// no dia 1º. É só a tela: no banco e na lei, a semana continua uma só, de segunda a domingo.
import { segundaDaSemana, somarDias } from '@escalafacil/motor';
import { nomeDaSemana, semanaCurta } from '../ui/html.js';

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** Os dias da semana (0 = segunda) que são do mesmo mês. Semana inteira num mês só = um trecho, de 0 a 6. */
export type Trecho = { inicio: string; fim: string; de: number; ate: number };

export function trechosDaSemana(segunda: string): Trecho[] {
  const mes = (d: number) => somarDias(segunda, d).slice(0, 7);
  const virada = [1, 2, 3, 4, 5, 6].find(d => mes(d) !== mes(0));
  const trecho = (de: number, ate: number): Trecho => ({ inicio: somarDias(segunda, de), fim: somarDias(segunda, ate), de, ate });
  return virada === undefined ? [trecho(0, 6)] : [trecho(0, virada - 1), trecho(virada, 6)];
}

/** A página em que o dia aparece. */
export function trechoDoDia(dia: string): Trecho {
  const trechos = trechosDaSemana(segundaDaSemana(dia));
  return trechos.find(t => dia >= t.inicio && dia <= t.fim) ?? (trechos[0] as Trecho);
}

export const trechoSeguinte = (t: Trecho): Trecho => trechoDoDia(somarDias(t.fim, 1));
export const trechoAnterior = (t: Trecho): Trecho => trechoDoDia(somarDias(t.inicio, -1));
export const semanaInteira = (t: Trecho): boolean => t.de === 0 && t.ate === 6;
export const mesDoTrecho = (t: Trecho): string => MESES[Number(t.inicio.slice(5, 7)) - 1] ?? '';

const dia = (iso: string) => Number(iso.slice(8));

/** "28 a 31 de dezembro", "1 a 3 de janeiro de 2027", "31 de janeiro" (com o ano quando não é o de hoje). */
export function nomeDoTrecho(t: Trecho, hoje: string): string {
  if (semanaInteira(t)) return nomeDaSemana(t.inicio, hoje);
  const ano = t.inicio.slice(0, 4);
  return `${t.de === t.ate ? '' : `${dia(t.inicio)} a `}${dia(t.fim)} de ${mesDoTrecho(t)}${ano === hoje.slice(0, 4) ? '' : ` de ${ano}`}`;
}

/** O mesmo, no celular: "28/12 a 31/12". */
export function trechoCurto(t: Trecho, hoje: string): string {
  if (semanaInteira(t)) return semanaCurta(t.inicio, hoje);
  const curto = (iso: string) => `${dia(iso)}/${Number(iso.slice(5, 7))}`;
  const ano = t.inicio.slice(0, 4);
  return `${t.de === t.ate ? '' : `${curto(t.inicio)} a `}${curto(t.fim)}${ano === hoje.slice(0, 4) ? '' : `/${ano}`}`;
}
