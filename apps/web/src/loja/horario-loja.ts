// "Mesmo horário todos os dias" na tela Loja: abertura e fechamento digitados uma vez vão para os dias abertos.
// Os dados continuam os de sempre (os 7 dias em `dias`): depois dá para mudar um dia ou fechar um dia.
import type { DiaFuncionamento } from '@escalafacil/tipos';

/** Copia abertura e fechamento para os dias abertos; os fechados ficam como estão. Não altera a lista recebida. */
export function aplicarAosDiasAbertos(dias: DiaFuncionamento[], inicio: string, fim: string): { dias: DiaFuncionamento[]; quantos: number } {
  let quantos = 0;
  const novos = dias.map(d => {
    // Campo por campo (nunca o dia lido espalhado): os dados ficam com os mesmos 4 campos de sempre.
    if (!d.aberto) return { dia: d.dia, aberto: false, inicio: d.inicio, fim: d.fim };
    quantos++;
    return { dia: d.dia, aberto: true, inicio, fim };
  });
  return { dias: novos, quantos };
}

/** Horário para sugerir no "mesmo horário": o mais comum entre os dias abertos (no empate, o que vem primeiro na semana). */
export function horarioSugerido(dias: DiaFuncionamento[]): { inicio: string; fim: string } {
  const contagem = new Map<string, { inicio: string; fim: string; n: number }>();
  dias.filter(d => d.aberto && d.inicio && d.fim).forEach(d => {
    const chave = `${d.inicio}|${d.fim}`;
    const atual = contagem.get(chave);
    if (atual) atual.n++; else contagem.set(chave, { inicio: d.inicio, fim: d.fim, n: 1 });
  });
  let melhor: { inicio: string; fim: string; n: number } | undefined;
  contagem.forEach(x => { if (!melhor || x.n > melhor.n) melhor = x; });
  return melhor ? { inicio: melhor.inicio, fim: melhor.fim } : { inicio: '', fim: '' };
}
