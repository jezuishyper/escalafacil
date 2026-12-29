// Lista de Pessoas e acessos: busca e grupos. Só organiza o que aparece; quem muda o acesso é o servidor.
import type { Membro } from '@escalafacil/tipos';

const normal = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** Nome, e-mail, papel ou loja; todas as palavras digitadas têm de aparecer, sem ligar para acento. */
export function buscarPessoas(lista: Membro[], busca: string, o: { papel: (m: Membro) => string; lojas: (m: Membro) => string }): Membro[] {
  const palavras = normal(busca).split(/\s+/).filter(Boolean);
  if (!palavras.length) return lista;
  return lista.filter(m => {
    const tudo = normal([m.nome, m.email, o.papel(m), m.papel === 'dono' ? '' : o.lojas(m)].join(' '));
    return palavras.every(p => tudo.includes(p));
  });
}

export type GrupoDePessoas = { titulo: string; pessoas: Membro[] };

/** Donos, quem cuida de mais de uma loja, cada loja na ordem da empresa, sem loja e, no fim, os acessos desligados. Cada pessoa aparece uma vez. */
export function agruparPessoas(lista: Membro[], lojas: { id: string; nome: string }[]): GrupoDePessoas[] {
  const ligada = (m: Membro) => m.ativo || !!m.convitePendente;
  const daEquipe = lista.filter(m => ligada(m) && m.papel !== 'dono');
  const ids = new Set(lojas.map(l => l.id));
  const dela = (m: Membro) => m.lojas.filter(id => ids.has(id));
  return [
    { titulo: 'Toda a empresa', pessoas: lista.filter(m => ligada(m) && m.papel === 'dono') },
    { titulo: 'Mais de uma loja', pessoas: daEquipe.filter(m => dela(m).length > 1) },
    ...lojas.map(l => ({ titulo: l.nome, pessoas: daEquipe.filter(m => { const x = dela(m); return x.length === 1 && x[0] === l.id; }) })),
    { titulo: 'Sem loja', pessoas: daEquipe.filter(m => !dela(m).length) },
    { titulo: 'Acesso desligado', pessoas: lista.filter(m => !ligada(m)) },
  ].filter(g => g.pessoas.length)
    .map(g => ({ ...g, pessoas: [...g.pessoas].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')) }));
}
