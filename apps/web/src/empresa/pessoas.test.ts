import type { Membro } from '@escalafacil/tipos';
import { describe, expect, it } from 'vitest';
import { agruparPessoas, buscarPessoas } from './pessoas.js';

const m = (nome: string, papel: Membro['papel'], lojas: string[] = [], extra: Partial<Membro> = {}): Membro =>
  ({ uid: nome, nome, email: `${nome.toLowerCase()}@exemplo.test`, papel, lojas, ativo: true, ...extra } as Membro);
const LOJAS = [{ id: 'l1', nome: 'Gravatá Matriz' }, { id: 'l2', nome: 'Caruaru' }];
const TODAS = [
  m('Zilda', 'gerente', ['l1']), m('Ana', 'gerente', ['l1']), m('Duda', 'dono'), m('Sol', 'supervisor', ['l1', 'l2']), m('Leo', 'leitura', ['l2']),
  m('Nino', 'gerente', []), m('Velho', 'gerente', ['l2'], { ativo: false }), m('Novo', 'gerente', ['l2'], { ativo: false, convitePendente: { nomeEmpresa: 'E', convidadoPor: 'x', em: '2026-12-01' } }), m('Lojafora', 'gerente', ['apagada']),
];

describe('pessoas por loja', () => {
  it('cada pessoa uma vez, na ordem: empresa, mais de uma loja, cada loja, sem loja, desligadas', () => {
    const g = agruparPessoas(TODAS, LOJAS);
    expect(g.map(x => [x.titulo, x.pessoas.map(p => p.nome)])).toEqual([
      ['Toda a empresa', ['Duda']], ['Mais de uma loja', ['Sol']], ['Gravatá Matriz', ['Ana', 'Zilda']], ['Caruaru', ['Leo', 'Novo']], ['Sem loja', ['Lojafora', 'Nino']], ['Acesso desligado', ['Velho']],
    ]);
    expect(g.flatMap(x => x.pessoas)).toHaveLength(TODAS.length);
  });
  it('busca por nome, e-mail, papel ou loja, sem acento, com todas as palavras', () => {
    const o = { papel: (x: Membro) => (x.papel === 'leitura' ? 'Só consulta' : x.papel), lojas: (x: Membro) => x.lojas.map(id => LOJAS.find(l => l.id === id)?.nome ?? '').join(', ') };
    const nomes = (b: string) => buscarPessoas(TODAS, b, o).map(x => x.nome);
    expect(nomes('ana')).toEqual(['Ana']);
    expect(nomes('gravata gerente')).toEqual(['Zilda', 'Ana']);
    expect(nomes('so consulta')).toEqual(['Leo']);
    expect(nomes('sol@')).toEqual(['Sol']);
    expect(nomes('  ')).toHaveLength(TODAS.length);
    expect(nomes('xyz')).toEqual([]);
  });
});
