// Colaboradores da loja. Desligar = ativo: false (o histórico fica).
import type { Colaborador } from '@escalafacil/tipos';
import { addDoc, collection, doc, onSnapshot, setDoc, writeBatch, type Unsubscribe } from 'firebase/firestore';
import { C } from './caminhos.js';
import { fb } from './firebase.js';

export type ColaboradorComId = Colaborador & { id: string };

export function observarEquipe(org: string, loja: string, aoMudar: (c: ColaboradorComId[]) => void, aoFalhar: (e: unknown) => void): Unsubscribe {
  return onSnapshot(collection(fb().db, C.colaboradores(org, loja)),
    s => aoMudar(s.docs.map(d => ({ id: d.id, ...d.data() as Colaborador })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))),
    aoFalhar);
}

/** Cria (sem id) ou atualiza a pessoa. Devolve o id. */
export async function salvarColaborador(org: string, loja: string, id: string | undefined, c: Colaborador): Promise<string> {
  const { db } = fb();
  if (id) { await setDoc(doc(db, C.colaborador(org, loja, id)), c); return id; }
  return (await addDoc(collection(db, C.colaboradores(org, loja)), c)).id;
}

/** Grava várias pessoas de uma vez (importação de planilha), em lotes de até 400. */
export async function importarColaboradores(org: string, loja: string, lista: Colaborador[]): Promise<number> {
  const { db } = fb();
  for (let i = 0; i < lista.length; i += 400) {
    const lote = writeBatch(db);
    lista.slice(i, i + 400).forEach(c => lote.set(doc(collection(db, C.colaboradores(org, loja))), c));
    await lote.commit();
  }
  return lista.length;
}
