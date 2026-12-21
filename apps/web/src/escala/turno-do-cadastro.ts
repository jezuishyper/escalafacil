// "Usar o turno do cadastro": quando o turno de costume de uma pessoa muda na Equipe (ou pela planilha),
// o rascunho já montado continua com o turno antigo (Santana, 20/12/2026: todos no T1). Aqui está o que
// pode mudar: só o turno dos dias de trabalho que ainda não passaram e que não foram mudados à mão.
// Folgas, ausências, férias e o folguista ficam como estão.
import type { Celula, Turno } from '@escalafacil/motor';

export type PessoaDoCadastro = { id: string; turnoPadrao: string; ativo: boolean; tipo?: string | undefined };
export type TrocaDoTurno = { colab: string; de: string[]; para: string; dias: number[]; depois: Celula[] };

export function trocasParaOCadastro(o: {
  linhas: Record<string, Celula[]>;
  equipe: PessoaDoCadastro[];
  /** Os turnos que valem na semana (na reaberta, os guardados nela). */
  turnos: Turno[];
  /** O dia já passou (não muda mais). */
  passou: (d: number) => boolean;
  /** Dias de férias da pessoa na semana. */
  ferias: (colab: string) => number[];
}): TrocaDoTurno[] {
  const trocas: TrocaDoTurno[] = [];
  for (const p of o.equipe) {
    if (!p.ativo || p.tipo === 'folguista') continue;
    const para = o.turnos.find(t => t.id === p.turnoPadrao)?.id;
    const linha = o.linhas[p.id];
    if (!para || !linha) continue;
    const deFerias = new Set(o.ferias(p.id));
    const dias = linha.flatMap((c, d) => (
      c.tipo === 'TURNO' && !c.manual && !c.ferias && !deFerias.has(d) && !o.passou(d) && c.turnoId !== para ? [d] : []));
    if (!dias.length) continue;
    const de = [...new Set(dias.map(d => linha[d]?.turnoId ?? ''))];
    const depois = linha.map((c, d) => (dias.includes(d) ? { tipo: 'TURNO' as const, turnoId: para } : { ...c }));
    trocas.push({ colab: p.id, de, para, dias, depois });
  }
  return trocas;
}

/** Quantas pessoas têm dia de trabalho num turno que não está na lista (o arquivado, depois de atualizar). */
export function pessoasEmTurnoFora(linhas: Record<string, Celula[]>, turnos: Turno[]): number {
  const ids = new Set(turnos.map(t => t.id));
  return Object.values(linhas).filter(l => l.some(c => c.tipo === 'TURNO' && !ids.has(c.turnoId))).length;
}
