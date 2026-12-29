// Lojas que a pessoa vê, configuração da loja e pacotes de regras.
import { paraPacote, type PacoteRegras } from '@escalafacil/motor';
import type { ConfigLoja, DocRegras, Loja, Membro } from '@escalafacil/tipos';
import { collection, doc, getDoc, getDocs, onSnapshot, query, setDoc, where, type Unsubscribe } from 'firebase/firestore';
import { configParaGravar } from '../loja/salvar-config.js';
import { C } from './caminhos.js';
import { fb } from './firebase.js';

export type LojaComId = Loja & { id: string };

/** O dono vê todas as lojas; os outros, as da lista deles (uma leitura por loja, como as regras pedem). */
export async function lojasVisiveis(org: string, membro: Membro): Promise<LojaComId[]> {
  const { db } = fb();
  if (membro.papel === 'dono') {
    return (await getDocs(collection(db, C.lojas(org)))).docs.map(d => ({ id: d.id, ...d.data() as Loja }));
  }
  const docs = await Promise.all(membro.lojas.map(id => getDoc(doc(db, C.loja(org, id)))));
  return docs.flatMap(d => (d.exists() ? [{ id: d.id, ...d.data() as Loja }] : []));
}

export function observarLoja(org: string, loja: string, aoMudar: (l: LojaComId | null) => void): Unsubscribe {
  return onSnapshot(doc(fb().db, C.loja(org, loja)), s => aoMudar(s.exists() ? { id: s.id, ...s.data() as Loja } : null), () => aoMudar(null));
}

export function observarConfig(org: string, loja: string, aoMudar: (c: ConfigLoja | null) => void, aoFalhar: (e: unknown) => void): Unsubscribe {
  return onSnapshot(doc(fb().db, C.config(org, loja)), s => aoMudar(s.exists() ? s.data() as ConfigLoja : null), aoFalhar);
}

/** A configuração uma vez só (a tela Pessoas usa para mostrar os turnos de cada loja). */
export const lerConfig = async (org: string, loja: string): Promise<ConfigLoja | null> =>
  ((await getDoc(doc(fb().db, C.config(org, loja)))).data() as ConfigLoja | undefined) ?? null;

/** Grava a configuração campo por campo (configParaGravar): um campo fora da lista das regras fica de fora. */
export const salvarConfig = (org: string, loja: string, config: ConfigLoja): Promise<void> =>
  setDoc(doc(fb().db, C.config(org, loja)), configParaGravar(config));

/** Loja com assinatura em dia (suspensa ou cancelada fica só para consulta). */
export const lojaGravavel = (l: Loja | null | undefined): boolean => !!l && ['teste', 'ativa'].includes(l.assinatura.status);

const cachePacotes = new Map<string, Promise<PacoteRegras[]>>();
/** Pacotes de regras do conjunto (ex.: 2026-12), lidos uma vez por sessão. */
export function lerPacotes(conjunto: string): Promise<PacoteRegras[]> {
  let p = cachePacotes.get(conjunto);
  if (!p) {
    p = getDocs(query(collection(fb().db, 'regras'), where('conjunto', '==', conjunto)))
      .then(s => s.docs.map(d => paraPacote(d.data() as DocRegras)));
    p.catch(() => cachePacotes.delete(conjunto));
    cachePacotes.set(conjunto, p);
  }
  return p;
}
