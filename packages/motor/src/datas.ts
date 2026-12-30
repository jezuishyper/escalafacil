// Utilitários de data do motor. Sempre em texto ISO (AAAA-MM-DD) e em UTC,
// para que o resultado não dependa do fuso de quem roda o código.

const FORMATO_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Converte "AAAA-MM-DD" em Date (meia-noite UTC). Recusa datas inválidas. */
function lerDataIso(iso: string): Date {
  const partes = FORMATO_ISO.exec(iso);
  if (!partes) throw new Error(`Data inválida: "${iso}". Use o formato AAAA-MM-DD.`);
  const [, ano, mes, dia] = partes.map(Number) as [number, number, number, number];
  const data = new Date(Date.UTC(ano, mes - 1, dia));
  if (data.getUTCFullYear() !== ano || data.getUTCMonth() !== mes - 1 || data.getUTCDate() !== dia) {
    throw new Error(`Data inválida: "${iso}".`);
  }
  return data;
}

function escreverDataIso(data: Date): string {
  return data.toISOString().slice(0, 10);
}

/**
 * A semana começa no domingo (Jezuis, 30/12/2026), a partir desta data. As de antes já tinham passado e continuam
 * de segunda a domingo, como foram publicadas. O domingo 27/12/2026 aparece nas duas: na última antiga e na primeira nova.
 */
export const PRIMEIRA_SEMANA_NO_DOMINGO = '2026-12-27';

/** Dia da semana da data, na ordem da configuração da loja: 0 = segunda ... 6 = domingo. */
export const diaDaSemana = (iso: string): number => (lerDataIso(iso).getUTCDay() + 6) % 7;

/** Em que posição (0 a 6) está o domingo da semana que começa em `inicio`: 0 na que começa no domingo, 6 na antiga. */
export const posicaoDoDomingo = (inicio: string): number => 6 - diaDaSemana(inicio);

/** Primeiro dia da semana da data (chave de `semanas/{semana}`): o domingo, ou a segunda nas semanas antigas. */
export function inicioDaSemana(iso: string): string {
  const dia = diaDaSemana(iso);
  return somarDias(iso, iso >= PRIMEIRA_SEMANA_NO_DOMINGO ? -((dia + 1) % 7) : -dia);
}

/** A semana que fica `n` semanas depois (ou antes, se negativo). Só difere de 7 em 7 dias na passagem de 21/12 para 27/12/2026. */
export function semanaVizinha(semana: string, n: number): string {
  let s = semana;
  for (let i = 0; i < n; i++) s = s < PRIMEIRA_SEMANA_NO_DOMINGO && somarDias(s, 7) > PRIMEIRA_SEMANA_NO_DOMINGO ? PRIMEIRA_SEMANA_NO_DOMINGO : somarDias(s, 7);
  for (let i = 0; i > n; i--) s = somarDias(s, s === PRIMEIRA_SEMANA_NO_DOMINGO ? -6 : -7);
  return s;
}

/** A data é o primeiro dia de uma semana? */
export const ehInicioDeSemana = (iso: string): boolean => inicioDaSemana(iso) === iso;

/** Soma dias a uma data ISO. */
export function somarDias(iso: string, dias: number): string {
  const data = lerDataIso(iso);
  data.setUTCDate(data.getUTCDate() + dias);
  return escreverDataIso(data);
}

/** "2026-12-16" → "2026-12": o mês da data. */
export const mesDe = (iso: string): string => iso.slice(0, 7);

/** "2026-12-16" → "16/12". */
export function diaMesBr(iso: string): string {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

/** Número da semana desde 01/01/1970 (arredondado), usado para variar o rodízio de semana a semana. */
export function numeroDaSemana(inicioIso: string): number {
  return Math.round(lerDataIso(inicioIso).getTime() / 604800000);
}
