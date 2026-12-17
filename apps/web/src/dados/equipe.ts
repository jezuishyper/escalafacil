// Colaboradores da loja. Desligar = ativo: false (o histórico fica).
// O CPF fica na caixa Documentos, que só o dono e o gerente da loja leem.
import type { Colaborador, DocumentoColaborador } from '@escalafacil/tipos';
import { collection, deleteDoc, doc, onSnapshot, writeBatch, type Unsubscribe } from 'firebase/firestore';
import type { GravacaoDePessoa } from '../equipe/importacao.js';
import { C } from './caminhos.js';
import { fb } from './firebase.js';

export type ColaboradorComId = Colaborador & { id: string };

const documentos = (org: string, loja: string) => `${C.loja(org, loja)}/documentos`;

export function observarEquipe(org: string, loja: string, aoMudar: (c: ColaboradorComId[]) => void, aoFalhar: (e: unknown) => void): Unsubscribe {
  return onSnapshot(collection(fb().db, C.colaboradores(org, loja)),
    s => aoMudar(s.docs.map(d => ({ id: d.id, ...d.data() as Colaborador })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))),
    aoFalhar);
}

/** CPFs da equipe (id → CPF). Só para dono e gerente: para os outros, o banco recusa. */
export function observarCpfs(org: string, loja: string, aoMudar: (c: Record<string, string>) => void, aoFalhar: (e: unknown) => void): Unsubscribe {
  return onSnapshot(collection(fb().db, documentos(org, loja)),
    s => aoMudar(Object.fromEntries(s.docs.map(d => [d.id, (d.data() as DocumentoColaborador).cpf]))), aoFalhar);
}

/**
 * Cria (sem id) ou atualiza a pessoa. cpf: texto = grava; null = apaga; undefined = não mexe.
 * Cadastro e CPF vão juntos (um lote). Devolve o id.
 */
export async function salvarColaborador(org: string, loja: string, id: string | undefined, c: Colaborador, cpf?: string | null): Promise<string> {
  const { db } = fb();
  const ref = id ? doc(db, C.colaborador(org, loja, id)) : doc(collection(db, C.colaboradores(org, loja)));
  const lote = writeBatch(db);
  lote.set(ref, c);
  if (cpf) lote.set(doc(db, documentos(org, loja), ref.id), { cpf } satisfies DocumentoColaborador);
  await lote.commit();
  if (cpf === null && id) await deleteDoc(doc(db, documentos(org, loja), ref.id));
  return ref.id;
}

/** Grava o resultado da importação (já conferido na prévia), em lotes. Devolve quantas pessoas. */
export async function importarColaboradores(org: string, loja: string, lista: GravacaoDePessoa[]): Promise<number> {
  const { db } = fb();
  // Até 2 gravações por pessoa (cadastro e CPF): 200 pessoas por lote ficam abaixo do limite de 500.
  for (let i = 0; i < lista.length; i += 200) {
    const lote = writeBatch(db);
    lista.slice(i, i + 200).forEach(g => {
      const ref = g.id ? doc(db, C.colaborador(org, loja, g.id)) : doc(collection(db, C.colaboradores(org, loja)));
      lote.set(ref, g.dados);
      if (g.cpf) lote.set(doc(db, documentos(org, loja), ref.id), { cpf: g.cpf } satisfies DocumentoColaborador);
    });
    await lote.commit();
  }
  return lista.length;
}
