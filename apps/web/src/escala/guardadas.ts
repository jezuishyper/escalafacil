// Mudanças guardadas no aparelho até o servidor confirmar. Se o servidor recusar (outra pessoa
// gravou antes, ou a mudança se perdeu sem internet), a mudança NÃO é descartada: fica aqui,
// marcada como "não entrou", para a pessoa ver ao lado da versão nova e refazer.
import type { LinhaDaSemana } from '@escalafacil/tipos';
import type { Gravacao } from './gravacoes.js';

export type Guardada = Gravacao & {
  id: string;
  org: string;
  loja: string;
  uid: string;
  quando: number;
  situacao: 'enviando' | 'nao-entrou';
  motivo?: string;
};

/** Onde guardar (localStorage no app; memória nos testes). */
export type Armazem = Pick<Storage, 'getItem' | 'setItem'>;

export const chaveDaLinha = (g: Pick<Guardada, 'org' | 'loja' | 'semana' | 'colab'>): string => `${g.org}|${g.loja}|${g.semana}|${g.colab}`;
const mesmosDias = (a: LinhaDaSemana['dias'], b: LinhaDaSemana['dias']) =>
  a.length === b.length && a.every((x, i) => x.tipo === b[i]?.tipo && (x.tipo !== 'TURNO' || x.turnoId === b[i]?.turnoId));

/**
 * Situação de uma mudança guardada diante da linha no servidor.
 * - confirmada: o servidor tem exatamente a versão desta mudança.
 * - nao-entrou: o servidor tem uma versão mais nova de outra pessoa (ou outra), ou a fila de
 *   envio já esvaziou e a mudança não chegou.
 * - esperando: ainda na fila de envio (sem internet).
 */
export function situacaoNoServidor(g: Guardada, noServidor: LinhaDaSemana | undefined, filaVazia: boolean): 'confirmada' | 'nao-entrou' | 'esperando' {
  const v = noServidor?.versao ?? 0;
  if (noServidor && v === g.versaoVista + 1 && noServidor.atualizadoPor === g.uid && mesmosDias(noServidor.dias, g.dias)) return 'confirmada';
  if (v > g.versaoVista) return 'nao-entrou';
  return filaVazia ? 'nao-entrou' : 'esperando';
}

export class Caderno {
  private ouvintes = new Set<() => void>();
  constructor(private armazem: Armazem, private nome: string) {}

  listar(): Guardada[] {
    try {
      const v = JSON.parse(this.armazem.getItem(this.nome) ?? '[]') as unknown;
      return Array.isArray(v) ? v as Guardada[] : [];
    } catch { return []; }
  }

  private salvar(lista: Guardada[]): void {
    this.armazem.setItem(this.nome, JSON.stringify(lista));
    this.ouvintes.forEach(f => f());
  }

  /** Guarda a mudança. Uma mais nova da mesma linha substitui a anterior (é o que a pessoa quer agora). */
  guardar(g: Guardada): void {
    this.salvar([...this.listar().filter(x => chaveDaLinha(x) !== chaveDaLinha(g)), g]);
  }

  /** Tira a mudança confirmada (ou descartada pela pessoa). Só tira se ainda for a mesma mudança. */
  retirar(id: string): void {
    const lista = this.listar();
    if (lista.some(x => x.id === id)) this.salvar(lista.filter(x => x.id !== id));
  }

  naoEntrou(id: string, motivo: string): void {
    const lista = this.listar();
    const g = lista.find(x => x.id === id);
    if (!g) return;
    this.salvar(lista.map(x => (x.id === id ? { ...x, situacao: 'nao-entrou' as const, motivo } : x)));
  }

  /** Mudanças desta pessoa que não entraram na semana da loja. */
  naoEntraram(uid: string, org: string, loja: string, semana?: string): Guardada[] {
    return this.listar().filter(x => x.uid === uid && x.org === org && x.loja === loja && x.situacao === 'nao-entrou' && (!semana || x.semana === semana));
  }

  ouvir(f: () => void): () => void {
    this.ouvintes.add(f);
    return () => { this.ouvintes.delete(f); };
  }
}
