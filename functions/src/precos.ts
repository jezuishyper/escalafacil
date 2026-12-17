// Tabela de preços (precos.json) e as contas da mensalidade. Funções puras: sem banco.
import type { DataIso, StatusEmpresa } from '@escalafacil/tipos';
import TABELA from './precos.json' with { type: 'json' };

export type Faixa = { ate: number | null; rotulo: string };
export type Plano = { nome: string; porLoja: number[] };
export type TabelaDePrecos = { diasDeTeste: number; faixas: Faixa[]; planos: Record<string, Plano> };

export const PRECOS: TabelaDePrecos = TABELA as TabelaDePrecos;

/** Posição da faixa de uma loja com `pessoas` ativas (a última faixa não tem teto). */
export function indiceDaFaixa(pessoas: number, tabela = PRECOS): number {
  const i = tabela.faixas.findIndex(f => f.ate === null || pessoas <= f.ate);
  return i < 0 ? tabela.faixas.length - 1 : i;
}

export const faixaDe = (pessoas: number, tabela = PRECOS): string => tabela.faixas[indiceDaFaixa(pessoas, tabela)]?.rotulo ?? '';

export const nomeDoPlano = (plano: string, tabela = PRECOS): string => tabela.planos[plano]?.nome ?? plano;

/** Mensalidade de uma loja no plano (sem desconto). Plano que não existe na tabela vale 0. */
export function valorDaLoja(plano: string, pessoas: number, tabela = PRECOS): number {
  return tabela.planos[plano]?.porLoja[indiceDaFaixa(pessoas, tabela)] ?? 0;
}

export type Desconto = { percentual: number; ate: DataIso };
export const descontoEmVigor = (d: Desconto | undefined, hoje: DataIso): boolean => !!d && d.ate >= hoje;

/** Mensalidade da empresa: soma das lojas, menos o desconto em vigor. Arredonda em centavos. */
export function valorDaEmpresa(plano: string, pessoasPorLoja: number[], desconto: Desconto | undefined, hoje: DataIso, tabela = PRECOS): number {
  const bruto = pessoasPorLoja.reduce((soma, p) => soma + valorDaLoja(plano, p, tabela), 0);
  const fator = descontoEmVigor(desconto, hoje) ? 1 - Math.min(100, Math.max(0, desconto?.percentual ?? 0)) / 100 : 1;
  return Math.round(bruto * fator * 100) / 100;
}

/** Quem entra na receita prevista: ativas e atrasadas (a atrasada ainda deve pagar). Isenta, suspensa, cancelada e teste não. */
export const pagante = (s: StatusEmpresa): boolean => s === 'ativa' || s === 'atrasada';
