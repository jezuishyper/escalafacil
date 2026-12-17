// Textos prontos para mandar pelo WhatsApp: escala da loja, escala de uma pessoa e avisos de cobertura.
// Sem CPF nem telefone no texto.
import type { Cobertura } from '@escalafacil/tipos';

/** Na tela, junto do botão de enviar: o que o registro prova e o que não prova. */
export const AVISO_DO_REGISTRO = 'O app registra que o envio foi feito pelo app: quem enviou, quando e qual versão. Ele não sabe se a mensagem chegou nem se foi lida.';

const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const data = (iso: string) => new Date(`${iso}T12:00:00Z`);
const ddmm = (iso: string) => iso.slice(8, 10) + '/' + iso.slice(5, 7);
const somar = (iso: string, n: number) => new Date(data(iso).getTime() + n * 86_400_000).toISOString().slice(0, 10);

/** "21/12 a 27/12/2026" */
export const periodo = (segunda: string) => `${ddmm(segunda)} a ${ddmm(somar(segunda, 6))}/${somar(segunda, 6).slice(0, 4)}`;
/** "quinta, 24/12" */
export const diaPorExtenso = (iso: string) => `${DIAS[data(iso).getUTCDay()] ?? ''}, ${ddmm(iso)}`;

export type SobreAEscala = { loja: string; semana: string; versao: number };

export function mensagemDaLoja(e: SobreAEscala): { titulo: string; texto: string } {
  return {
    titulo: `Escala ${e.loja}, ${periodo(e.semana)}`,
    texto: `Escala da semana de ${periodo(e.semana)}: ${e.loja} (versão ${e.versao}).`,
  };
}

export function mensagemIndividual(e: SobreAEscala & { nome: string }): { titulo: string; texto: string } {
  const primeiro = e.nome.split(' ')[0] ?? e.nome;
  return {
    titulo: `Escala de ${e.nome}, ${periodo(e.semana)}`,
    texto: `Olá, ${primeiro}! Sua escala da semana de ${periodo(e.semana)}: ${e.loja} (versão ${e.versao}).`,
  };
}

/** Quando o link vai junto (WhatsApp Web), avisa até quando ele abre. */
export const comValidade = (texto: string, horas: number) => `${texto} O link do PDF abre por ${horas} horas.`;

export type AssuntoDaCobertura = 'pedido' | 'aprovacao' | 'cancelamento' | 'recusa';

export const assuntoDaCobertura = (c: Pick<Cobertura, 'status'>): AssuntoDaCobertura =>
  ({ pedida: 'pedido', aprovada: 'aprovacao', cancelada: 'cancelamento', recusada: 'recusa' } as const)[c.status];

/** Aviso de pedido, aprovação, recusa ou cancelamento de cobertura. */
export function mensagemDaCobertura(c: Cobertura): { assunto: AssuntoDaCobertura; titulo: string; texto: string } {
  const assunto = assuntoDaCobertura(c);
  const quem = `${c.nome ?? 'A pessoa'}${c.funcao ? ` (${c.funcao})` : ''}`;
  const destino = c.nomeLojaDestino ?? 'a outra loja';
  const turno = c.turno ? `, turno ${c.turno.nome} (${c.turno.inicio} às ${c.turno.fim})` : '';
  const motivo = c.motivo ? ` Motivo: ${c.motivo}.` : '';
  const quando = diaPorExtenso(c.dia);
  const textos: Record<AssuntoDaCobertura, [string, string]> = {
    pedido: ['Pedido de cobertura', `Pedido de cobertura: ${quem}, da ${c.nomeLojaBase ?? 'outra loja'}, para cobrir a ${destino} na ${quando}${turno}. Aguardando aprovação.`],
    aprovacao: ['Cobertura aprovada', `Cobertura aprovada: ${quem}, da ${c.nomeLojaBase ?? 'outra loja'}, vai cobrir a ${destino} na ${quando}${turno}.`],
    recusa: ['Cobertura recusada', `Pedido de cobertura recusado: ${quem} não vai cobrir a ${destino} na ${quando}.${motivo}`],
    cancelamento: ['Cobertura cancelada', `Cobertura cancelada: ${quem} não vai mais cobrir a ${destino} na ${quando}.${motivo}`],
  };
  const [titulo, texto] = textos[assunto];
  return { assunto, titulo, texto };
}
