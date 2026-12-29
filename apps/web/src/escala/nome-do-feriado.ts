// Nome curto dos feriados conhecidos, só para a coluna estreita do dia fechado na grade ("Confraternização Universal"
// quebrava no meio da palavra). O nome inteiro continua no `title` da coluna, no Escaleto e na tela Loja.
const CURTOS: [comeco: string, curto: string][] = [
  ['confraternizacao universal', 'Ano-Novo'], ['dia do trabalh', 'Dia do Trabalho'], ['independencia', '7 de Setembro'],
  ['nossa senhora aparecida', 'N. Sra. Aparecida'], ['proclamacao da republica', 'República'],
  ['dia nacional de zumbi', 'Consc. Negra'], ['consciencia negra', 'Consc. Negra'], ['dia da consciencia negra', 'Consc. Negra'],
  ['sexta-feira da paixao', 'Paixão'], ['paixao de cristo', 'Paixão'], ['data magna', 'Data Magna'],
];

/** Nome cadastrado à mão que não está na lista: fica como foi escrito. */
export function nomeCurtoDoFeriado(nome: string): string {
  const n = nome.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
  return CURTOS.find(([comeco]) => n.startsWith(comeco))?.[1] ?? nome;
}
