// Quem vem de outra loja cobrir nesta semana, uma linha por pessoa (função pura, para a tela Escala).
import { minutosLiquidos, somarDias } from '@escalafacil/motor';
import type { Cobertura } from '@escalafacil/tipos';

export type DiaCoberto = { turnoId: string; turno: string; /** Setor em que vem trabalhar; vazio nos pedidos antigos, que não contam no mínimo. */ setorId: string; inicio: string; fim: string; pedida: boolean };
export type QuemVem = {
  colaboradorId: string;
  nome: string;
  funcao: string;
  lojaBase: string;
  /** Os 7 dias da semana, a partir do primeiro. */
  dias: (DiaCoberto | null)[];
  /** Minutos aprovados nesta loja na semana (pedido sem resposta não conta). */
  minutos: number;
};

/**
 * Coberturas canceladas que esta loja precisa saber (a que receberia e a da pessoa), de hoje em diante:
 * fora as que a própria pessoa cancelou e as que ela já marcou como vistas.
 */
export function avisosDeCancelamento<C extends Cobertura & { id: string }>(coberturas: C[], loja: string, uid: string, hoje: string, vistos: string[]): C[] {
  return coberturas.filter(c => c.status === 'cancelada' && (c.lojaDestino === loja || c.lojaBase === loja)
    && c.dia >= hoje && c.canceladaPor !== uid && !vistos.includes(c.id));
}

export function quemVemCobrir(coberturas: Cobertura[], segunda: string): QuemVem[] {
  const datas = Array.from({ length: 7 }, (_, d) => somarDias(segunda, d));
  const pessoas = new Map<string, QuemVem>();
  for (const c of coberturas) {
    const d = datas.indexOf(c.dia);
    if (d < 0 || (c.status !== 'aprovada' && c.status !== 'pedida')) continue;
    const p = pessoas.get(c.colaboradorId) ?? {
      colaboradorId: c.colaboradorId, nome: c.nome ?? 'Pessoa de outra loja', funcao: c.funcao ?? '', lojaBase: c.nomeLojaBase ?? 'outra loja do grupo',
      dias: Array.from({ length: 7 }, () => null), minutos: 0,
    };
    pessoas.set(c.colaboradorId, p);
    const pedida = c.status === 'pedida';
    // Dois pedidos para o mesmo dia: o aprovado é o que vale.
    if (pedida && p.dias[d]) continue;
    p.dias[d] = { turnoId: c.turnoId, turno: c.turno?.nome ?? 'Turno', setorId: c.setor ?? '', inicio: c.turno?.inicio ?? '', fim: c.turno?.fim ?? '', pedida };
    if (!pedida && c.turno) p.minutos += minutosLiquidos(c.turno);
  }
  return [...pessoas.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}
