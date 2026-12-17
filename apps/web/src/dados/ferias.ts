// Férias por período. Só o servidor grava (pode precisar reabrir semanas publicadas); aqui só se lê.
import type { Ferias } from '@escalafacil/tipos';
import { collection, onSnapshot, query, where, type Unsubscribe } from 'firebase/firestore';
import { C } from './caminhos.js';
import { fb } from './firebase.js';

export type FeriasComId = Ferias & { id: string };

/** Férias da loja que terminam em `desde` ou depois, da mais próxima à mais distante. */
export function observarFerias(org: string, loja: string, desde: string, aoMudar: (f: FeriasComId[]) => void, aoFalhar: (e: unknown) => void): Unsubscribe {
  return onSnapshot(query(collection(fb().db, C.ferias(org, loja)), where('fim', '>=', desde)),
    s => aoMudar(s.docs.map(d => ({ id: d.id, ...d.data() as Ferias })).sort((a, b) => a.inicio.localeCompare(b.inicio))), aoFalhar);
}
