// Semanas e linhas. Grava POR LINHA (uma pessoa numa semana), com o campo versao:
// a linha vai com versao = vista + 1 e a regra do banco só aceita se ninguém gravou antes.
// Funciona sem internet: a gravação fica na fila e sobe quando a conexão volta.
import type { Linhas } from '@escalafacil/motor';
import type { LinhaDaSemana, Publicacao, Resumo, Semana } from '@escalafacil/tipos';
import {
  collection, doc, getDoc, getDocFromServer, getDocs, limit, onSnapshot, orderBy, query, runTransaction, setDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { C } from './caminhos.js';
import { fb } from './firebase.js';

export type EstadoSemana = {
  semana: Semana | null;
  linhas: Record<string, LinhaDaSemana>;
  /** Há mudança daqui que ainda não chegou ao servidor (sem internet, por exemplo). */
  pendente: boolean;
  carregada: boolean;
};

/** Acompanha a semana e as linhas dela, já com as mudanças locais ainda não enviadas. */
export function observarSemana(org: string, loja: string, s: string, aoMudar: (e: EstadoSemana) => void, aoFalhar: (e: unknown) => void): Unsubscribe {
  const { db } = fb();
  const estado: EstadoSemana = { semana: null, linhas: {}, pendente: false, carregada: false };
  let semanaPendente = false;
  let linhasPendentes = false;
  let prontas = 0;
  const avisar = () => { estado.pendente = semanaPendente || linhasPendentes; estado.carregada = prontas >= 2; aoMudar({ ...estado }); };
  let primeiraSemana = true;
  let primeirasLinhas = true;
  const a = onSnapshot(doc(db, C.semana(org, loja, s)), { includeMetadataChanges: true }, snap => {
    estado.semana = snap.exists() ? snap.data() as Semana : null;
    semanaPendente = snap.metadata.hasPendingWrites;
    if (primeiraSemana) { primeiraSemana = false; prontas++; }
    avisar();
  }, aoFalhar);
  const b = onSnapshot(collection(db, C.linhas(org, loja, s)), { includeMetadataChanges: true }, snap => {
    estado.linhas = Object.fromEntries(snap.docs.map(d => [d.id, d.data() as LinhaDaSemana]));
    linhasPendentes = snap.metadata.hasPendingWrites;
    if (primeirasLinhas) { primeirasLinhas = false; prontas++; }
    avisar();
  }, aoFalhar);
  return () => { a(); b(); };
}

/** Linhas de várias semanas (contexto do motor: semanas antes e depois). */
export async function lerVariasSemanas(org: string, loja: string, semanas: string[]): Promise<Map<string, Linhas>> {
  const { db } = fb();
  const snaps = await Promise.all(semanas.map(s => getDocs(collection(db, C.linhas(org, loja, s)))));
  return new Map(semanas.map((s, i) => [s, Object.fromEntries((snaps[i]?.docs ?? []).map(d => [d.id, (d.data() as LinhaDaSemana).dias]))]));
}

/** Cria a semana em rascunho se ainda não existir. Precisa de conexão (é a única transação da escala). */
export async function garantirRascunho(org: string, loja: string, s: string): Promise<void> {
  const { db } = fb();
  const ref = doc(db, C.semana(org, loja, s));
  if ((await getDoc(ref).catch(() => null))?.exists()) return;
  await runTransaction(db, async tx => {
    if ((await tx.get(ref)).exists()) return;
    const nova: Semana = { status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' };
    tx.set(ref, nova);
  });
}

/** Outro gerente gravou esta linha antes: a versão dele é a que vale. */
export class ConflitoDeVersao extends Error {
  constructor(public readonly colaboradorId: string, public readonly atual: LinhaDaSemana | null) {
    super('Outra pessoa mudou esta linha antes de você.');
  }
}

/**
 * Grava a linha da pessoa. versaoVista = a versão que estava na tela (0 se a linha não existia).
 * Resolve quando o servidor confirma; sem internet, fica pendente até a conexão voltar.
 * Se o servidor recusar porque a versão mudou, rejeita com ConflitoDeVersao.
 */
export async function gravarLinha(org: string, loja: string, s: string, colab: string, linha: Pick<LinhaDaSemana, 'dias' | 'ausencias'>, versaoVista: number): Promise<void> {
  const { db, auth } = fb();
  const ref = doc(db, C.linha(org, loja, s, colab));
  const nova: LinhaDaSemana = { dias: linha.dias, ausencias: linha.ausencias, versao: versaoVista + 1, atualizadoPor: auth.currentUser?.uid ?? '' };
  try {
    await setDoc(ref, nova);
  } catch (e) {
    if ((e as { code?: string }).code !== 'permission-denied') throw e;
    const noServidor = await getDocFromServer(ref).then(d => d.data() as LinhaDaSemana | undefined).catch(() => undefined);
    if ((noServidor?.versao ?? 0) !== versaoVista) throw new ConflitoDeVersao(colab, noServidor ?? null);
    throw e;
  }
}

export type PublicacaoComId = Publicacao & { id: string };
export async function lerPublicacoes(org: string, loja: string, max = 30): Promise<PublicacaoComId[]> {
  const q = query(collection(fb().db, C.publicacoes(org, loja)), orderBy('publicadaEm', 'desc'), limit(max));
  return (await getDocs(q)).docs.map(d => ({ id: d.id, ...d.data() as Publicacao }));
}

export function observarResumo(org: string, loja: string, s: string, aoMudar: (r: Resumo | null) => void): Unsubscribe {
  return onSnapshot(doc(fb().db, C.resumo(org, loja, s)), d => aoMudar(d.exists() ? d.data() as Resumo : null), () => aoMudar(null));
}

/** A linha como está no banco agora (undefined se não existe). Usada para gravar a semana seguinte. */
export async function lerLinha(org: string, loja: string, s: string, colab: string): Promise<LinhaDaSemana | undefined> {
  const d = await getDoc(doc(fb().db, C.linha(org, loja, s, colab)));
  return d.exists() ? d.data() as LinhaDaSemana : undefined;
}
