// A conta do mês: recomeça do zero todo dia 1º (Jezuis, 30/12/2026). Serve para mostrar e para dividir os domingos
// na montagem. Os limites da lei (domingos seguidos, dias seguidos, descanso) NÃO usam esta conta: eles são da
// sequência da pessoa e atravessam a virada do mês (`historico`, em regras.ts).
import { contaComoFeriado, criarContexto, externasNoDia, feriadoNaData, linhaDe, temExterna, type Contexto } from './contexto.js';
import { mesDe, posicaoDoDomingo, somarDias } from './datas.js';
import type { Colaborador, EntradaMotor } from './tipos.js';

export type ContaDoMes = {
  /** "2027-01" */
  mes: string;
  /** Primeiro dia com escala da pessoa no mês (o dia 1º, se ela já estava na conta) e último dia contado. */
  de: string;
  ate: string;
  diasTrabalhados: number;
  folgas: number;
  /** Descanso em feriado que não cai no domingo: é à parte das folgas da semana. */
  descansosDeFeriado: number;
  /** Férias, falta e atestado: nem trabalho nem folga. */
  ausencias: number;
  domingosTrabalhados: number;
  domingosDeFolga: number;
};

/**
 * Domingos que a pessoa já trabalhou no mês do domingo desta semana, antes dele: é por onde o rodízio começa.
 * No primeiro domingo do mês todos têm zero, e quem desempata é o último domingo trabalhado (semanasDesdeDomingo).
 */
export function domingosNoMes(ctx: Contexto, c: Colaborador, segunda: string): number {
  const dom = posicaoDoDomingo(segunda);
  const mes = mesDe(somarDias(segunda, dom));
  let n = 0;
  for (let w = somarDias(segunda, -7); mesDe(somarDias(w, dom)) === mes; w = somarDias(w, -7)) {
    if (linhaDe(ctx, w, c.id)?.[dom]?.tipo === 'TURNO' || temExterna(ctx, c.id, w, dom)) n++;
  }
  return n;
}

/**
 * A conta de cada mês que passa pela semana, do dia 1º até o último dia dela. Semana que atravessa a virada tem dois
 * meses: o que fecha e o que começa, e cada dia entra só no seu. Só contam os dias com escala: semana que o motor
 * recebe vazia (antes da primeira publicada da loja) e semana sem a linha da pessoa ficam de fora.
 */
export function contasDoMes(entrada: EntradaMotor, colaboradorId: string): ContaDoMes[] {
  const ctx = criarContexto(entrada);
  const { segunda } = entrada;
  const dom = posicaoDoDomingo(segunda);
  const ultimo = somarDias(segunda, 6);
  const contas = new Map<string, ContaDoMes>();
  // O dia 1º fica, no máximo, 5 semanas antes; `semanasParaLer` traz 8.
  for (let n = 5; n >= 0; n--) {
    const w = somarDias(segunda, -7 * n);
    const linha = linhaDe(ctx, w, colaboradorId);
    for (let d = 0; d < 7; d++) {
      const data = somarDias(w, d);
      const mes = mesDe(data);
      if (mes !== mesDe(segunda) && mes !== mesDe(ultimo)) continue;
      const fora = externasNoDia(ctx, colaboradorId, data).length > 0;
      const cel = linha?.[d];
      if (!cel && !fora) continue;
      let conta = contas.get(mes);
      if (!conta) {
        conta = { mes, de: data, ate: data, diasTrabalhados: 0, folgas: 0, descansosDeFeriado: 0, ausencias: 0, domingosTrabalhados: 0, domingosDeFolga: 0 };
        contas.set(mes, conta);
      }
      conta.ate = data;
      if (cel?.tipo === 'TURNO' || fora) {
        conta.diasTrabalhados++;
        if (d === dom) conta.domingosTrabalhados++;
      } else if (cel?.tipo === 'AUSENCIA') {
        conta.ausencias++;
      } else if (d !== dom && contaComoFeriado(feriadoNaData(ctx, ctx.loja, data))) {
        conta.descansosDeFeriado++;
      } else {
        conta.folgas++;
        if (d === dom) conta.domingosDeFolga++;
      }
    }
  }
  return [...contas.values()];
}
