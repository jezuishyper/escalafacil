// Colaboradores da loja. Desligar = ativo: false (o histórico fica).
// CPF e celular ficam na caixa Documentos, que só o dono e o gerente da loja leem (o supervisor cadastra sem ver).
import type { Colaborador, DocumentoColaborador } from '@escalafacil/tipos';
import { collection, doc, getDoc, onSnapshot, writeBatch, type Unsubscribe } from 'firebase/firestore';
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

/** CPF e celular da equipe (id → documento). Só para dono e gerente: para os outros, o banco recusa. */
export function observarDocumentos(org: string, loja: string, aoMudar: (c: Record<string, DocumentoColaborador>) => void, aoFalhar: (e: unknown) => void): Unsubscribe {
  return onSnapshot(collection(fb().db, documentos(org, loja)),
    s => aoMudar(Object.fromEntries(s.docs.map(d => [d.id, d.data() as DocumentoColaborador]))), aoFalhar);
}

/** CPF e celular de uma pessoa (só dono e gerente). */
export async function lerDocumento(org: string, loja: string, id: string): Promise<DocumentoColaborador> {
  return ((await getDoc(doc(fb().db, documentos(org, loja), id))).data() ?? {}) as DocumentoColaborador;
}

/**
 * Cria (sem id) ou atualiza a pessoa, com o CPF e o celular como devem ficar (vazio = apaga).
 * Cadastro e documento vão juntos (um lote). `documento` null = quem salva não vê CPF nem celular (supervisor): o que
 * está guardado fica como está. Devolve o id.
 */
export async function salvarColaborador(org: string, loja: string, id: string | undefined, c: Colaborador, documento: DocumentoColaborador | null): Promise<string> {
  const { db } = fb();
  const ref = id ? doc(db, C.colaborador(org, loja, id)) : doc(collection(db, C.colaboradores(org, loja)));
  const lote = writeBatch(db);
  lote.set(ref, c);
  const docRef = doc(db, documentos(org, loja), ref.id);
  if (documento && (documento.cpf || documento.telefone)) {
    lote.set(docRef, { ...(documento.cpf ? { cpf: documento.cpf } : {}), ...(documento.telefone ? { telefone: documento.telefone } : {}) } satisfies DocumentoColaborador);
  } else if (documento && id) lote.delete(docRef);
  await lote.commit();
  return ref.id;
}

/** Grava o resultado da importação (já conferido na prévia), em lotes. Devolve quantas pessoas. */
export async function importarColaboradores(org: string, loja: string, lista: GravacaoDePessoa[]): Promise<number> {
  const { db } = fb();
  // Até 2 gravações por pessoa (cadastro e documento): 200 pessoas por lote ficam abaixo do limite de 500.
  for (let i = 0; i < lista.length; i += 200) {
    const lote = writeBatch(db);
    lista.slice(i, i + 200).forEach(g => {
      const ref = g.id ? doc(db, C.colaborador(org, loja, g.id)) : doc(collection(db, C.colaboradores(org, loja)));
      lote.set(ref, g.dados);
      if (g.cpf || g.telefone) {
        lote.set(doc(db, documentos(org, loja), ref.id), { ...(g.cpf ? { cpf: g.cpf } : {}), ...(g.telefone ? { telefone: g.telefone } : {}) } satisfies DocumentoColaborador, { merge: true });
      }
    });
    await lote.commit();
  }
  return lista.length;
}
