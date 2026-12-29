// Caixa Assinatura (assinaturas/{org}): status, plano e condições da empresa, e o reflexo nas lojas.
// Todo jeito de mudar o status passa por alterarAssinatura: o painel do admin (origem "admin") e,
// na Etapa 8, o webhook do Asaas (origem "asaas", ver asaas.ts). Nenhum status apaga dado.
import { Timestamp, type DocumentReference, type DocumentSnapshot, type Firestore, type Transaction } from 'firebase-admin/firestore';
import type { Assinatura, Carimbo, Empresa, Loja, MudancaDeStatus, OrigemDoStatus, StatusAssinatura, StatusEmpresa } from '@escalafacil/tipos';
import { registrar } from './auditoria.js';
import { erro } from './comum.js';

export const STATUS_EMPRESA: StatusEmpresa[] = ['teste', 'ativa', 'atrasada', 'suspensa', 'cancelada', 'isenta'];

/**
 * O que a loja recebe em assinatura.status. Suspensa e cancelada usam o bloqueio que já existe
 * (loja só em leitura: regras do banco e lojaGravavel). Atrasada continua funcionando.
 */
export const STATUS_DA_LOJA: Record<StatusEmpresa, StatusAssinatura> = {
  teste: 'teste', ativa: 'ativa', atrasada: 'ativa', isenta: 'ativa', suspensa: 'suspensa', cancelada: 'cancelada',
};

export const NOME_DO_STATUS: Record<StatusEmpresa, string> = {
  teste: 'em teste', ativa: 'ativa', atrasada: 'atrasada', suspensa: 'suspensa', cancelada: 'cancelada', isenta: 'isenta',
};

/**
 * Empresas de antes da Etapa 7 não têm assinaturas/{org}: o status sai das lojas (alguma ativa = ativa;
 * todas suspensas = suspensa; todas canceladas = cancelada; senão, teste).
 */
export function assinaturaDeAntes(empresa: Partial<Empresa> | undefined, lojas: Loja[]): Assinatura {
  const s = lojas.map(l => l.assinatura?.status);
  const status: StatusEmpresa = s.includes('ativa') ? 'ativa'
    : s.length && s.every(x => x === 'suspensa') ? 'suspensa'
      : s.length && s.every(x => x === 'cancelada') ? 'cancelada' : 'teste';
  const entrouEm = (empresa?.criadaEm ?? Timestamp.fromMillis(0)) as Carimbo;
  return { status, plano: lojas[0]?.assinatura?.plano ?? 'mensal', entrouEm, historico: [], atualizadaEm: entrouEm };
}

export const lerAssinaturaDe = (snap: DocumentSnapshot, empresa: Partial<Empresa> | undefined, lojas: Loja[]): Assinatura =>
  (snap.data() as Assinatura | undefined) ?? assinaturaDeAntes(empresa, lojas);

/**
 * Empresa suspensa ou cancelada fica só para consulta: nada novo é gravado no que é da empresa (convites,
 * acessos, lojas novas, modo de equipe; achado 3.3). As lojas já ficam só em leitura pelo espelho do status.
 */
export function exigirEmpresaGravavel(status: StatusEmpresa): void {
  if (status === 'cancelada') throw erro('failed-precondition', 'A assinatura da empresa foi cancelada: ela fica só para consulta.');
  if (status === 'suspensa') throw erro('failed-precondition', 'A assinatura da empresa está suspensa: ela fica só para consulta até ser regularizada.');
}

/** Lê o status da empresa (empresa de antes da Etapa 7: pelas lojas) e recusa se ela estiver suspensa ou cancelada. */
export async function empresaGravavel(db: Firestore, org: string, tx?: Transaction): Promise<void> {
  const ler = (r: DocumentReference) => (tx ? tx.get(r) : r.get());
  const ass = await ler(db.doc(`assinaturas/${org}`));
  let a = ass.data() as Assinatura | undefined;
  if (!a) {
    const consulta = db.collection(`orgs/${org}/lojas`);
    const [empresa, lojas] = await Promise.all([ler(db.doc(`orgs/${org}`)), tx ? tx.get(consulta) : consulta.get()]);
    a = assinaturaDeAntes(empresa.data() as Empresa | undefined, lojas.docs.map(d => d.data() as Loja));
  }
  exigirEmpresaGravavel(a.status);
}

/** Assinatura de uma empresa que acabou de ser criada (em teste). */
export function assinaturaNova(plano: string, testeAte: string, agora: Date, quem: string): Assinatura {
  const quando = Timestamp.fromDate(agora) as Carimbo;
  return {
    status: 'teste', plano, entrouEm: quando, testeAte, atualizadaEm: quando,
    historico: [{ de: null, para: 'teste', quando, quem, origem: 'admin', motivo: 'Empresa cadastrada' }],
  };
}

export type Autor = { quem: string; origem: OrigemDoStatus; motivo: string; agora: Date };

/** O que uma mudança quer fazer, decidido olhando a assinatura atual. */
export type Mudanca = {
  status?: StatusEmpresa;
  /** Outros campos da assinatura (plano, desconto, testeAte...). */
  campos?: { [K in 'plano' | 'desconto' | 'testeAte' | 'asaas']?: Assinatura[K] | undefined };
  /** Texto da auditoria, como os outros: "suspendeu a empresa". */
  oQue: string;
  detalhes?: Record<string, unknown>;
};

/**
 * Lê a assinatura e as lojas, aplica a mudança, espelha o status em cada loja e grava a auditoria,
 * tudo numa transação. `decidir` pode recusar (lançar erro) olhando o estado atual.
 */
export async function alterarAssinatura(db: Firestore, org: string, autor: Autor, decidir: (atual: Assinatura) => Mudanca): Promise<Assinatura> {
  return db.runTransaction(async tx => {
    const [empresaSnap, assSnap, lojasSnap] = await Promise.all([
      tx.get(db.doc(`orgs/${org}`)),
      tx.get(db.doc(`assinaturas/${org}`)),
      tx.get(db.collection(`orgs/${org}/lojas`)),
    ]);
    if (!empresaSnap.exists) throw erro('not-found', 'Empresa não encontrada.');
    const lojas = lojasSnap.docs.map(d => d.data() as Loja);
    const atual = lerAssinaturaDe(assSnap, empresaSnap.data() as Empresa, lojas);
    const m = decidir(atual);
    const quando = Timestamp.fromDate(autor.agora) as Carimbo;
    // Campo com undefined (ex.: desconto retirado) some na gravação, em limpar().
    const novo = { ...atual, ...m.campos, atualizadaEm: quando } as Assinatura;
    if (m.status && m.status !== atual.status) {
      const passo: MudancaDeStatus = { de: atual.status, para: m.status, quando, quem: autor.quem, origem: autor.origem, motivo: autor.motivo };
      novo.status = m.status;
      novo.historico = [...atual.historico, passo];
      espelharNasLojas(tx, lojasSnap.docs.map(d => d.ref), m.status);
    }
    if (m.campos?.plano && m.campos.plano !== atual.plano) {
      lojasSnap.docs.forEach(d => tx.update(d.ref, { 'assinatura.plano': m.campos?.plano }));
    }
    tx.set(db.doc(`assinaturas/${org}`), limpar(novo));
    registrar(db, tx, org, {
      quem: autor.quem, oQue: m.oQue,
      detalhes: { motivo: autor.motivo, origem: autor.origem, plataforma: true, ...(m.detalhes ?? {}) },
    });
    return novo;
  });
}

function espelharNasLojas(tx: Transaction, lojas: FirebaseFirestore.DocumentReference[], status: StatusEmpresa): void {
  lojas.forEach(ref => tx.update(ref, { 'assinatura.status': STATUS_DA_LOJA[status] }));
}

/** Tira os campos undefined (o Firestore recusa; o documento é regravado inteiro, então somem). */
function limpar(a: Assinatura): Record<string, unknown> {
  return Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined));
}
