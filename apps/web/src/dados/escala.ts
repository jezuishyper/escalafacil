// Semanas e linhas. Grava POR LINHA (uma pessoa numa semana), com o campo versao:
// a linha vai com versao = vista + 1 e a regra do banco só aceita se ninguém gravou antes.
// Funciona sem internet: a gravação fica na fila e sobe quando a conexão volta.
import type { Linhas } from '@escalafacil/motor';
import type { LinhaDaSemana, Publicacao, Resumo, RetratoDaConfig, Semana, TurnoPronto } from '@escalafacil/tipos';
import {
  collection, deleteDoc, doc, getDoc, getDocFromServer, getDocs, limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp, setDoc,
  waitForPendingWrites, type Unsubscribe,
} from 'firebase/firestore';
import { Caderno, situacaoNoServidor, type Guardada } from '../escala/guardadas.js';
import type { Gravacao } from '../escala/gravacoes.js';
import { foiPublicada, primeiraPublicadaDaLoja } from '../escala/primeira-semana.js';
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

export type SemanasVizinhas = {
  linhas: Map<string, Linhas>;
  /** Configuração guardada nas publicadas e nas reabertas. */
  retratos: Map<string, RetratoDaConfig>;
  /** De onde a contagem começa (ver DadosDaLoja do motor): null = nenhuma publicada; sem o campo = não se sabe. */
  primeiraPublicada?: string | null;
  /** As já publicadas um dia, inclusive as reabertas. */
  jaPublicadas?: string[];
};

/** A publicação mais antiga da loja. Sem internet e sem nada guardado no aparelho, não dá para saber (undefined). */
async function lerPrimeiraPublicada(org: string, loja: string): Promise<string | null | undefined> {
  try {
    const snap = await getDocs(query(collection(fb().db, C.publicacoes(org, loja)), orderBy('semana'), limit(1)));
    return (snap.docs[0]?.data() as Publicacao | undefined)?.semana ?? (snap.metadata.fromCache ? undefined : null);
  } catch { return undefined; }
}

/** Várias semanas (contexto do motor: semanas antes e depois), com a configuração guardada nas que têm. */
export async function lerVariasSemanas(org: string, loja: string, semanas: string[]): Promise<SemanasVizinhas> {
  const { db } = fb();
  const [snaps, docs] = await Promise.all([
    Promise.all(semanas.map(s => getDocs(collection(db, C.linhas(org, loja, s))))),
    // Sem internet, a semana que nunca foi aberta neste aparelho não está guardada: segue sem retrato.
    Promise.all(semanas.map(s => getDoc(doc(db, C.semana(org, loja, s))).catch(() => null))),
  ]);
  const linhas = new Map(semanas.map((s, i) => [s, Object.fromEntries((snaps[i]?.docs ?? []).map(d => [d.id, (d.data() as LinhaDaSemana).dias]))]));
  const publicadas = semanas.filter((_, i) => foiPublicada(docs[i]?.data() as Semana | undefined));
  const primeiraPublicada = await primeiraPublicadaDaLoja(linhas, publicadas, () => lerPrimeiraPublicada(org, loja));
  return {
    linhas,
    jaPublicadas: publicadas,
    ...(primeiraPublicada !== undefined ? { primeiraPublicada } : {}),
    retratos: new Map(semanas.flatMap((s, i) => {
      const dados = docs[i]?.data() as Semana | undefined;
      return dados?.retrato ? [[s, dados.retrato] as const] : [];
    })),
  };
}

/** Cria a semana em rascunho se ainda não existir. Precisa de conexão (é a única transação da escala). */
export async function garantirRascunho(org: string, loja: string, s: string): Promise<void> {
  const { db } = fb();
  const ref = doc(db, C.semana(org, loja, s));
  if ((await getDoc(ref).catch(() => null))?.exists()) return;
  await runTransaction(db, async tx => {
    if ((await tx.get(ref)).exists()) return;
    const nova: Omit<Semana, 'criadaEm'> = { status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '', criadaPor: fb().auth.currentUser?.uid ?? '' };
    tx.set(ref, { ...nova, criadaEm: serverTimestamp() });
  });
}

/** Outro gerente gravou esta linha antes: a versão dele é a que vale. */
export class ConflitoDeVersao extends Error {
  constructor(public readonly colaboradorId: string, public readonly atual: LinhaDaSemana | null) {
    super('Outra pessoa mudou esta linha antes de você.');
  }
}

/** Mudanças guardadas neste aparelho até o servidor confirmar (nunca descartadas sem a pessoa ver). */
export const caderno = new Caderno(localStorage, 'escalafacil:mudancas');

const MOTIVO_CONFLITO = 'Outra pessoa mudou a semana desta pessoa antes de a sua mudança chegar.';

/**
 * Grava a linha da pessoa com versao = vista + 1. Antes, guarda a mudança no aparelho; ela só
 * sai de lá quando o servidor confirma. Se o servidor recusar, fica marcada como "não entrou".
 * Sem internet, fica pendente até a conexão voltar. Rejeita com ConflitoDeVersao se outra
 * pessoa gravou antes.
 */
export async function gravarLinha(org: string, loja: string, g: Gravacao): Promise<void> {
  const { db, auth } = fb();
  const uid = auth.currentUser?.uid ?? '';
  const ref = doc(db, C.linha(org, loja, g.semana, g.colab));
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  caderno.guardar({ ...g, id, org, loja, uid, quando: Date.now(), situacao: 'enviando' });
  const nova: LinhaDaSemana = { dias: g.dias, ausencias: g.ausencias, versao: g.versaoVista + 1, atualizadoPor: uid };
  try {
    await setDoc(ref, nova);
    caderno.retirar(id);
  } catch (e) {
    if ((e as { code?: string }).code !== 'permission-denied') {
      caderno.naoEntrou(id, 'O servidor não aceitou a mudança.');
      throw e;
    }
    const noServidor = await getDocFromServer(ref).then(d => d.data() as LinhaDaSemana | undefined).catch(() => undefined);
    if ((noServidor?.versao ?? 0) !== g.versaoVista) {
      caderno.naoEntrou(id, MOTIVO_CONFLITO);
      throw new ConflitoDeVersao(g.colab, noServidor ?? null);
    }
    caderno.naoEntrou(id, 'A semana não aceita mais mudanças (publicada ou loja só para consulta).');
    throw e;
  }
}

/**
 * Confere as mudanças guardadas que ainda estão "enviando" (por exemplo, feitas sem internet e
 * com o app fechado antes de a conexão voltar). Espera a fila de envio esvaziar e compara com o
 * servidor. Devolve as que não entraram agora.
 */
export async function conferirGuardadas(): Promise<Guardada[]> {
  const { db, auth } = fb();
  const uid = auth.currentUser?.uid;
  if (!uid || !navigator.onLine) return [];
  await waitForPendingWrites(db);
  const novas: Guardada[] = [];
  for (const g of caderno.listar().filter(x => x.uid === uid && x.situacao === 'enviando')) {
    const noServidor = await getDocFromServer(doc(db, C.linha(g.org, g.loja, g.semana, g.colab)))
      .then(d => d.data() as LinhaDaSemana | undefined).catch(() => null);
    if (noServidor === null) continue; // sem acesso ou sem conexão: tenta de novo depois
    const s = situacaoNoServidor(g, noServidor, true);
    if (s === 'confirmada') caderno.retirar(g.id);
    else if (s === 'nao-entrou') { caderno.naoEntrou(g.id, MOTIVO_CONFLITO); novas.push(g); }
  }
  return novas;
}

/** As marcas de "turno pronto" da semana (turno → marca). Quem diz se ainda valem é escala/turno-pronto.ts. */
export function observarTurnosProntos(org: string, loja: string, s: string, aoMudar: (m: Record<string, TurnoPronto>) => void): Unsubscribe {
  return onSnapshot(collection(fb().db, C.turnosProntos(org, loja, s)),
    snap => aoMudar(Object.fromEntries(snap.docs.map(d => [d.id, d.data() as TurnoPronto]))), () => aoMudar({}));
}

/** `porNome` tem de ser o nome do próprio acesso: as regras do banco conferem. */
export async function marcarTurnoPronto(org: string, loja: string, s: string, turno: string, m: Omit<TurnoPronto, 'por' | 'em'>): Promise<void> {
  const { db, auth } = fb();
  await setDoc(doc(db, C.turnosProntos(org, loja, s), turno), {
    por: auth.currentUser?.uid ?? '', porNome: m.porNome, em: serverTimestamp(), versaoDaSemana: m.versaoDaSemana, linhas: m.linhas,
  });
}
export const desmarcarTurnoPronto = (org: string, loja: string, s: string, turno: string): Promise<void> =>
  deleteDoc(doc(fb().db, C.turnosProntos(org, loja, s), turno));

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
