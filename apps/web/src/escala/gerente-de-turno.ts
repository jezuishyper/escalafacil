// Gerente de turno: o que a tela deixa mexer. São as mesmas contas das regras do banco (firestore.rules,
// linhaDoMeuTurno e pessoaDoMeuTurno), que é quem decide: aqui servem para não oferecer o que o banco recusaria.
import type { Celula } from '@escalafacil/motor';
import type { Membro } from '@escalafacil/tipos';

type Pessoa = { turnoPadrao: string; tipo?: string | undefined };

/** Os turnos de que o gerente cuida nesta loja; undefined = a loja inteira (ou não é gerente). */
export const turnosDoGerente = (m: Membro | null | undefined, loja: string): string[] | undefined =>
  (m?.papel === 'gerente' ? m.turnosPorLoja?.[loja] : undefined);

/** Cadastro, férias, CPF e celular: só de quem é de um turno dele. */
export const ehDoMeuTurno = (p: Pessoa | undefined, meus: string[] | undefined): boolean => !meus || (!!p && meus.includes(p.turnoPadrao));

/** Escala: as pessoas dele e o folguista sem turno preferido, que não é de turno nenhum. */
export const possoEscalar = (p: Pessoa | undefined, meus: string[] | undefined): boolean =>
  ehDoMeuTurno(p, meus) || (p?.tipo === 'folguista' && !p.turnoPadrao);

const chave = (c: Celula | undefined): string => JSON.stringify(c ? Object.entries(c).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b)) : null);

/**
 * O banco aceita esta linha? Cada dia que mudou tem de ficar em folga, ausência ou num turno dele. Do folguista sem
 * turno preferido, o dia que já estava num turno de outro não muda. `antes` = a linha gravada (undefined = sem linha).
 */
export function possoGravar(p: Pessoa | undefined, antes: Celula[] | undefined, depois: Celula[], meus: string[] | undefined): boolean {
  if (!meus) return true;
  if (!possoEscalar(p, meus)) return false;
  const meu = (c: Celula | undefined) => !c?.turnoId || meus.includes(c.turnoId);
  return depois.every((c, d) => chave(c) === chave(antes?.[d]) || (meu(c) && (!!p?.turnoPadrao || meu(antes?.[d]))));
}
