// Aprovar várias coberturas de uma vez. Quem decide cada uma continua sendo o servidor, com o motor nas duas
// lojas: aqui só se chama uma por vez, na ordem (a aprovação de uma muda as horas que valem para a seguinte).

export type NaoAprovada<T> = { cobertura: T; motivos: string[] };
export type ResultadoDoLote<T> = { aprovadas: T[]; naoAprovadas: NaoAprovada<T>[] };

/** Chama `aprovar` para cada uma. Se uma falhar, segue para a próxima e guarda o motivo. */
export async function aprovarUmaAUma<T>(lista: T[], aprovar: (c: T) => Promise<unknown>, motivosDoErro: (e: unknown) => string[], andou?: (vez: number, total: number) => void): Promise<ResultadoDoLote<T>> {
  const r: ResultadoDoLote<T> = { aprovadas: [], naoAprovadas: [] };
  for (const [i, c] of lista.entries()) {
    andou?.(i + 1, lista.length);
    try { await aprovar(c); r.aprovadas.push(c); } catch (e) { r.naoAprovadas.push({ cobertura: c, motivos: motivosDoErro(e) }); }
  }
  return r;
}

const quantas = (n: number) => `${n} ${n === 1 ? 'cobertura aprovada' : 'coberturas aprovadas'}`;
export function tituloDoLote(r: ResultadoDoLote<unknown>): string {
  const n = r.naoAprovadas.length;
  if (!n) return `${quantas(r.aprovadas.length)}. As horas já contam nas duas lojas.`;
  return r.aprovadas.length ? `${quantas(r.aprovadas.length)}, ${n} não` : n === 1 ? 'A cobertura não foi aprovada' : `Nenhuma das ${n} foi aprovada`;
}
