// Lê do banco tudo que o motor precisa para uma loja e uma semana (EntradaMotor).
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { inicioDaSemana, paraEntrada, paraPacote, semanasParaLer, type DadosDaLoja, type HorasExternas, type Linhas } from '@escalafacil/motor';
import type { Colaborador, ConfigLoja, DocRegras, Empresa, Ferias, Jornada, LinhaDaSemana, Loja, RetratoDaConfig, Semana } from '@escalafacil/tipos';
import { erro } from './comum.js';

type Fonte = Firestore | Transaction;
const lerDoc = (db: Firestore, fonte: Fonte, caminho: string) =>
  fonte === db ? db.doc(caminho).get() : (fonte as Transaction).get(db.doc(caminho));
const lerColecao = (db: Firestore, fonte: Fonte, consulta: FirebaseFirestore.Query) =>
  fonte === db ? consulta.get() : (fonte as Transaction).get(consulta);

export type { DadosDaLoja };

export async function lerDadosDaLoja(db: Firestore, fonte: Fonte, org: string, lojaId: string): Promise<DadosDaLoja> {
  const [lojaSnap, configSnap, colabsSnap, feriasSnap] = await Promise.all([
    lerDoc(db, fonte, `orgs/${org}/lojas/${lojaId}`),
    lerDoc(db, fonte, `orgs/${org}/lojas/${lojaId}/config/atual`),
    lerColecao(db, fonte, db.collection(`orgs/${org}/lojas/${lojaId}/colaboradores`)),
    lerColecao(db, fonte, db.collection(`orgs/${org}/lojas/${lojaId}/ferias`)),
  ]);
  const loja = lojaSnap.data() as Loja | undefined;
  const config = configSnap.data() as ConfigLoja | undefined;
  if (!loja) throw erro('not-found', 'Loja não encontrada.');
  if (!config) throw erro('failed-precondition', 'A loja ainda não tem horário e turnos configurados.');
  const regrasSnap = await lerColecao(db, fonte, db.collection('regras').where('conjunto', '==', config.pacoteRegras));
  const pacotes = regrasSnap.docs.map(d => paraPacote(d.data() as DocRegras));
  if (!pacotes.length) throw erro('failed-precondition', `O pacote de regras "${config.pacoteRegras}" não foi encontrado.`);
  const colaboradores = Object.fromEntries(colabsSnap.docs.map(d => [d.id, d.data() as Colaborador]));
  return { loja, config, colaboradores, pacotes, ferias: feriasSnap.docs.map(d => d.data() as Ferias) };
}

/** Linhas de uma semana da loja: colaboradorId → 7 dias. */
export async function lerLinhas(db: Firestore, fonte: Fonte, org: string, lojaId: string, semana: string): Promise<Linhas> {
  const snap = await lerColecao(db, fonte, db.collection(`orgs/${org}/lojas/${lojaId}/semanas/${semana}/linhas`));
  return Object.fromEntries(snap.docs.map(d => [d.id, (d.data() as LinhaDaSemana).dias]));
}

/** Configuração guardada em cada semana publicada ou reaberta (as publicadas antes de existir o retrato usam a atual). */
export async function lerRetratos(db: Firestore, fonte: Fonte, org: string, lojaId: string, semanas: string[]): Promise<Map<string, RetratoDaConfig>> {
  return (await lerSituacoes(db, fonte, org, lojaId, semanas)).retratos;
}

/** Os retratos e quais semanas já foram publicadas um dia: a reaberta tem versão acima de 1, mesmo sem retrato ("usar a configuração de hoje"). */
async function lerSituacoes(db: Firestore, fonte: Fonte, org: string, lojaId: string, semanas: string[]) {
  const docs = await Promise.all(semanas.map(s => lerDoc(db, fonte, `orgs/${org}/lojas/${lojaId}/semanas/${s}`)));
  const lidas = docs.flatMap((d, i) => { const s = d.data() as Semana | undefined; return s ? [[semanas[i] ?? '', s] as const] : []; });
  return {
    retratos: new Map(lidas.flatMap(([semana, s]) => (s.retrato ? [[semana, s.retrato] as const] : []))),
    jaPublicadas: lidas.filter(([, s]) => s.status === 'publicada' || s.versao > 1).map(([semana]) => semana),
  };
}

/** A primeira semana publicada da loja, ou null: a contagem de domingos e folgas começa nela. */
export async function lerPrimeiraPublicada(db: Firestore, fonte: Fonte, org: string, lojaId: string): Promise<string | null> {
  const snap = await lerColecao(db, fonte, db.collection(`orgs/${org}/lojas/${lojaId}/publicacoes`).orderBy('semana').limit(1).select('semana'));
  const primeira = snap.docs[0]?.get('semana') as string | undefined;
  return primeira ? inicioDaSemana(primeira) : null;
}

/**
 * Id da jornada na caixa Jornadas: a loja base entra na chave. O id do colaborador só é único dentro da
 * loja, então duas pessoas de lojas diferentes com o mesmo id nunca dividem o documento (achado 1.2).
 */
export const idDaJornada = (lojaBase: string, colaboradorId: string, semana: string): string => `${lojaBase}_${colaboradorId}_${semana}`;

/**
 * Jornadas em outras lojas (modo compartilhada) das pessoas desta loja, nas semanas lidas. Lê pelo campo
 * `lojaBase`, que vale para a chave nova e para a antiga (`{colaborador}_{semana}`, até a migração rodar).
 */
export async function lerHorasExternas(db: Firestore, fonte: Fonte, org: string, lojaId: string, semanas: string[]): Promise<HorasExternas> {
  const empresa = (await lerDoc(db, fonte, `orgs/${org}`)).data() as Empresa | undefined;
  if (empresa?.modoEquipe !== 'compartilhada') return {};
  const snap = await lerColecao(db, fonte, db.collection(`orgs/${org}/jornadas`).where('lojaBase', '==', lojaId));
  const externas: HorasExternas = {};
  snap.docs.map(d => d.data() as Jornada).filter(j => semanas.includes(j.semana)).forEach(j => {
    const fora = j.dias.filter(x => x.lojaId !== lojaId);
    if (fora.length) (externas[j.colaboradorId] ??= []).push(...fora);
  });
  return externas;
}

/** Lê tudo e monta a entrada do motor para a loja e a semana. */
export async function montarEntrada(db: Firestore, fonte: Fonte, org: string, lojaId: string, semana: string, hoje: string) {
  const [daLoja, primeiraPublicada] = await Promise.all([lerDadosDaLoja(db, fonte, org, lojaId), lerPrimeiraPublicada(db, fonte, org, lojaId)]);
  const datas = semanasParaLer(semana);
  const [{ retratos, jaPublicadas }, ...linhas] = await Promise.all([lerSituacoes(db, fonte, org, lojaId, datas), ...datas.map(w => lerLinhas(db, fonte, org, lojaId, w))]);
  const dados: DadosDaLoja = { ...daLoja, primeiraPublicada, jaPublicadas };
  const semanas = new Map(datas.map((w, i) => [w, linhas[i] ?? {}]));
  const externas = await lerHorasExternas(db, fonte, org, lojaId, datas);
  return { dados, entrada: paraEntrada(dados, lojaId, semana, hoje, semanas, externas, retratos) };
}
