// Empresas da pessoa, membros, grupos e auditoria (caixas da empresa).
import type { Empresa, Grupo, Membro, RegistroAuditoria } from '@escalafacil/tipos';
import {
  addDoc, collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, setDoc, where,
  type Unsubscribe,
} from 'firebase/firestore';
import { C } from './caminhos.js';
import { fb } from './firebase.js';

export type Vinculo = { org: string; empresa: Empresa; membro: Membro };
/** Convite ainda não aceito: a pessoa não lê a empresa, só o próprio convite (com o nome dela). */
export type Convite = { org: string; membro: Membro };

/** Empresas em que a pessoa é membro ativo, e os convites que ela ainda não respondeu. */
export async function minhasEmpresas(uid: string): Promise<{ vinculos: Vinculo[]; convites: Convite[] }> {
  const { db } = fb();
  const snap = await getDocs(query(collectionGroup(db, 'members'), where('uid', '==', uid)));
  const meus = snap.docs.map(d => ({ org: d.ref.parent.parent?.id ?? '', membro: d.data() as Membro })).filter(x => x.org);
  const ativos = meus.filter(x => x.membro.ativo);
  const convites = meus.filter(x => !x.membro.ativo && x.membro.convitePendente);
  const empresas = await Promise.all(ativos.map(x => getDoc(doc(db, C.empresa(x.org)))));
  const vinculos = ativos.flatMap((x, i) => {
    const e = empresas[i]?.data() as Empresa | undefined;
    return e ? [{ ...x, empresa: e }] : [];
  });
  return { vinculos, convites };
}

/** Acompanha o próprio acesso: se o dono desativar ou mudar o papel, a tela muda na hora. */
export function observarMeuAcesso(org: string, uid: string, aoMudar: (m: Membro | null) => void): Unsubscribe {
  return onSnapshot(doc(fb().db, C.membro(org, uid)), s => aoMudar(s.exists() ? s.data() as Membro : null), () => aoMudar(null));
}

export function observarEmpresa(org: string, aoMudar: (e: Empresa | null) => void): Unsubscribe {
  return onSnapshot(doc(fb().db, C.empresa(org)), s => aoMudar(s.exists() ? s.data() as Empresa : null), () => aoMudar(null));
}

/** Todos os membros (só o dono lê). */
export function observarMembros(org: string, aoMudar: (m: Membro[]) => void, aoFalhar: (e: unknown) => void): Unsubscribe {
  return onSnapshot(collection(fb().db, C.membros(org)), s => aoMudar(s.docs.map(d => d.data() as Membro)), aoFalhar);
}

export type GrupoComId = Grupo & { id: string };
export function observarGrupos(org: string, aoMudar: (g: GrupoComId[]) => void, aoFalhar: (e: unknown) => void): Unsubscribe {
  return onSnapshot(collection(fb().db, C.grupos(org)), s => aoMudar(s.docs.map(d => ({ id: d.id, ...d.data() as Grupo }))), aoFalhar);
}
export async function salvarGrupo(org: string, id: string | undefined, g: Grupo): Promise<void> {
  const { db } = fb();
  if (id) await setDoc(doc(db, C.grupos(org), id), g);
  else await addDoc(collection(db, C.grupos(org)), g);
}
export const apagarGrupo = (org: string, id: string): Promise<void> => deleteDoc(doc(fb().db, C.grupos(org), id));

export type RegistroComId = RegistroAuditoria & { id: string };
/** Últimos registros da auditoria. O supervisor só lê os das lojas dele, por isso o filtro por loja. */
export async function lerAuditoria(org: string, lojaId?: string, max = 100): Promise<RegistroComId[]> {
  const base = collection(fb().db, C.auditoria(org));
  const q = lojaId ? query(base, where('lojaId', '==', lojaId), orderBy('quando', 'desc'), limit(max)) : query(base, orderBy('quando', 'desc'), limit(max));
  return (await getDocs(q)).docs.map(d => ({ id: d.id, ...d.data() as RegistroAuditoria }));
}
