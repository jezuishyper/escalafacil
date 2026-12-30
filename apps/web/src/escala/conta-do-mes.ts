// Textos da conta do mês na semana da pessoa. Quem conta é o motor (contasDoMes); aqui só se escreve.
import type { ContaDoMes } from '@escalafacil/motor';

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const dia = (iso: string) => { const d = Number(iso.slice(8)); return d === 1 ? '1º' : String(d); };

export type LinhaDaConta = { titulo: string; fatos: [string, string][] };

/** "Janeiro, do dia 1º ao dia 10" e os números do mês até ali. */
export function linhasDaConta(contas: ContaDoMes[]): LinhaDaConta[] {
  return contas.map(c => ({
    titulo: `${MESES[Number(c.mes.slice(5)) - 1] ?? ''}, ${c.de === c.ate ? `dia ${dia(c.de)}` : `do dia ${dia(c.de)} ao dia ${dia(c.ate)}`}`,
    fatos: [
      ['Domingos', c.domingosTrabalhados + c.domingosDeFolga === 0 ? 'Nenhum até aqui' : `${plural(c.domingosTrabalhados, 'trabalhado', 'trabalhados')}, ${c.domingosDeFolga} de folga`],
      ['Dias trabalhados', String(c.diasTrabalhados)],
      ['Folgas', `${c.folgas}${c.descansosDeFeriado ? `, mais ${plural(c.descansosDeFeriado, 'descanso', 'descansos')} de feriado` : ''}`],
      ...(c.ausencias ? [['Férias e ausências', plural(c.ausencias, 'dia', 'dias')] as [string, string]] : []),
    ],
  }));
}
