// O nome do turno cabe numa linha só dentro do quadro do dia, na grade da Escala. A letra encolhe conforme a
// largura do quadro (CSS: `.nome-turno`, com 100cqi / --larg), e para isso o CSS precisa saber quanto o nome
// ocupa. Aqui está essa conta: a largura do texto em "em" (1 = o tamanho da letra).

/** Largura de cada letra na Plus Jakarta Sans 600, medida no Chrome em 28/12/2026. */
const LARGURAS: [number, string][] = [
  [0.18, ' '], [0.27, 'ijlI'], [0.35, ',:.()'], [0.41, 'rJ1ft'], [0.49, 'ªz/º'], [0.55, 'sTxLv7'],
  [0.60, 'ky-aFZhnuE269'], [0.65, 'ce358–X+oPRSY4'], [0.69, 'gbdpqKVAB'], [0.74, 'U0HDN'], [0.78, '&C'],
  [0.88, 'GwMOQ'], [0.92, 'm'], [1.01, 'W'],
];
const LARGURA = new Map(LARGURAS.flatMap(([l, letras]) => [...letras].map(x => [x, l] as const)));
/** Letra fora da tabela (emoji, outro alfabeto): conta como a mais larga, para nunca passar do quadro. */
const DESCONHECIDA = 1.4;

/** Até aqui o nome ajusta o tamanho da grade inteira; o mais comprido encolhe sozinho. */
export const LARGURA_MAXIMA_DA_GRADE = 8;

/** Acima disto a grade dá mais espaço aos dias (classe `nomes-longos`): menos folga em volta e coluna de nomes menor. */
export const NOME_CURTO = 5;

/** Largura do texto em "em". O acento não muda a largura da letra. */
export function larguraDoNome(nome: string): number {
  const letras = [...nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '')];
  return letras.reduce((n, x) => n + (LARGURA.get(x) ?? DESCONHECIDA), 0);
}

/** O maior nome entre os turnos da semana: com ele, todos os turnos da grade ficam com a mesma letra. */
export function larguraDaGrade(nomes: string[]): number {
  return Math.max(1, ...nomes.map(larguraDoNome).filter(l => l <= LARGURA_MAXIMA_DA_GRADE));
}

/** O valor de `--larg` do nome: o da grade, ou o dele quando é mais comprido. */
export const larguraNaCelula = (nome: string, grade = 1): string => Math.max(larguraDoNome(nome), grade).toFixed(2);
