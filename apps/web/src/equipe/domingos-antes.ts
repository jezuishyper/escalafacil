// Domingos seguidos que a pessoa trabalhou antes de entrar no sistema (tela Equipe). O motor soma isso aos
// domingos da escala para o rodízio (mulher: domingos alternados, CLT art. 386). Funções puras.
import { segundaDaSemana, somarDias } from '@escalafacil/motor';
import type { Colaborador } from '@escalafacil/tipos';
import { diaMes } from '../ui/html.js';

/** O máximo que a tela oferece (nenhuma regra deixa passar de 3 domingos seguidos). */
const MAXIMO = 4;

export type DomingosAntes = {
  domingosSeguidosAntes: number;
  /** Segunda-feira a partir da qual o sistema conta sozinho (o dia seguinte ao domingo escolhido). '' = a primeira semana com escala. */
  semanaDoHistorico: string;
};

/** O que o formulário mostra ao abrir. Valor fora do formato no banco conta como nenhum. */
export function domingosDoCadastro(c: Colaborador | undefined, hoje: string): DomingosAntes {
  const n = Number(c?.domingosSeguidosAntes);
  const quantos = Number.isInteger(n) && n > 0 ? n : 0;
  return { domingosSeguidosAntes: quantos, semanaDoHistorico: quantos ? (c?.semanaDoHistorico ?? '') : segundaDaSemana(hoje) };
}

export function opcoesDeQuantos(atual: number): { valor: number; rotulo: string }[] {
  return Array.from({ length: Math.max(MAXIMO, atual) + 1 }, (_, n) => ({ valor: n, rotulo: n === 0 ? 'Nenhum' : n === 1 ? '1 domingo' : `${n} domingos seguidos` }));
}

/**
 * Até que domingo a pessoa contou: o da semana passada ou o desta (quem monta a primeira escala no meio da
 * semana). O que já estava gravado continua na lista.
 */
export function opcoesDeDomingo(hoje: string, gravada: string | undefined, atual: string): { valor: string; rotulo: string }[] {
  const segunda = segundaDaSemana(hoje);
  const lista = [
    { valor: segunda, rotulo: `${diaMes(somarDias(segunda, -1))} (semana passada)` },
    { valor: somarDias(segunda, 7), rotulo: `${diaMes(somarDias(segunda, 6))} (esta semana)` },
  ];
  for (const x of new Set([gravada ?? segunda, atual])) {
    if (lista.some(o => o.valor === x)) continue;
    lista.push({ valor: x, rotulo: /^\d{4}-\d{2}-\d{2}$/.test(x) ? diaMes(somarDias(x, -1)) : 'O último antes da primeira escala' });
  }
  return lista;
}

/**
 * Os campos do histórico a gravar. Sem mudança (e no folguista, para quem o rodízio não vale), ficam como
 * estavam. Os dias seguidos contam até a mesma data: se ela muda, eles deixam de valer e saem.
 */
export function historicoParaGravar(antes: Colaborador | undefined, f: DomingosAntes & { tipo: string }): Pick<Colaborador, 'diasSeguidosAntes' | 'domingosSeguidosAntes' | 'semanaDoHistorico'> {
  const h: Pick<Colaborador, 'diasSeguidosAntes' | 'domingosSeguidosAntes' | 'semanaDoHistorico'> = {};
  const semanaAntes = antes?.semanaDoHistorico ?? '';
  const quantos = f.domingosSeguidosAntes;
  const igual = quantos === (antes?.domingosSeguidosAntes ?? 0) && (quantos === 0 || f.semanaDoHistorico === semanaAntes);
  if (igual || f.tipo === 'folguista') {
    if (antes?.diasSeguidosAntes !== undefined) h.diasSeguidosAntes = antes.diasSeguidosAntes;
    if (antes?.domingosSeguidosAntes !== undefined) h.domingosSeguidosAntes = antes.domingosSeguidosAntes;
    if (antes?.semanaDoHistorico !== undefined) h.semanaDoHistorico = antes.semanaDoHistorico;
    return h;
  }
  const semana = quantos ? f.semanaDoHistorico : semanaAntes;
  if (quantos) h.domingosSeguidosAntes = quantos;
  if (antes?.diasSeguidosAntes !== undefined && semana === semanaAntes) h.diasSeguidosAntes = antes.diasSeguidosAntes;
  if (semana && Object.keys(h).length) h.semanaDoHistorico = semana;
  return h;
}
