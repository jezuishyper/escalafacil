// Coberturas entre lojas (modo compartilhada). Só o servidor grava; aqui só se lê.
// O dono lê todas; os outros, as que tocam as lojas deles (de origem ou de destino), como as regras pedem.
import type { Cobertura, Membro } from '@escalafacil/tipos';
import { collection, onSnapshot, orderBy, query, where, type Unsubscribe } from 'firebase/firestore';
import { C } from './caminhos.js';
import { fb } from './firebase.js';

export type CoberturaComId = Cobertura & { id: string };

/** Coberturas de uma loja numa semana (quem vem de outra loja trabalhar aqui). */
export function observarQuemVem(org: string, loja: string, de: string, ate: string, aoMudar: (c: CoberturaComId[]) => void, aoFalhar: (e: unknown) => void): Unsubscribe {
  return onSnapshot(query(collection(fb().db, C.coberturas(org)), where('lojaDestino', '==', loja), where('dia', '>=', de), where('dia', '<=', ate), orderBy('dia')),
    s => aoMudar(s.docs.map(x => ({ id: x.id, ...x.data() as Cobertura }))), aoFalhar);
}

const ler = (d: { docs: { id: string; data(): unknown }[] }): CoberturaComId[] => d.docs.map(x => ({ id: x.id, ...x.data() as Cobertura }));

export function observarCoberturas(org: string, membro: Membro, desde: string, aoMudar: (c: CoberturaComId[]) => void, aoFalhar: (e: unknown) => void): Unsubscribe {
  const base = collection(fb().db, C.coberturas(org));
  if (membro.papel === 'dono') {
    return onSnapshot(query(base, where('dia', '>=', desde), orderBy('dia')), s => aoMudar(ler(s)), aoFalhar);
  }
  return observarDasLojas(org, membro.lojas.slice(0, 30), desde, aoMudar, aoFalhar);
}

/** Coberturas em que as lojas recebem ou mandam alguém. */
export function observarDasLojas(org: string, lojas: string[], desde: string, aoMudar: (c: CoberturaComId[]) => void, aoFalhar: (e: unknown) => void): Unsubscribe {
  const base = collection(fb().db, C.coberturas(org));
  if (!lojas.length) { aoMudar([]); return () => undefined; }
  const partes: Record<'destino' | 'base', CoberturaComId[]> = { destino: [], base: [] };
  const juntar = () => aoMudar([...new Map([...partes.destino, ...partes.base].map(c => [c.id, c])).values()].sort((a, b) => a.dia.localeCompare(b.dia)));
  const a = onSnapshot(query(base, where('lojaDestino', 'in', lojas), where('dia', '>=', desde), orderBy('dia')), s => { partes.destino = ler(s); juntar(); }, aoFalhar);
  const b = onSnapshot(query(base, where('lojaBase', 'in', lojas), where('dia', '>=', desde), orderBy('dia')), s => { partes.base = ler(s); juntar(); }, aoFalhar);
  return () => { a(); b(); };
}
