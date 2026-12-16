// Lê do banco tudo que o motor precisa para uma loja e uma semana (EntradaMotor).
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { somarDias, type EntradaMotor, type HorasExternas, type Linhas, type PacoteRegras } from '@escalafacil/motor';
import type { Colaborador, ConfigLoja, DocRegras, Empresa, Jornada, LinhaDaSemana, Loja } from '@escalafacil/tipos';
import { erro } from './comum.js';

/** Semanas lidas para trás (domingos e dias seguidos) e para frente (sequência que continua). */
export const SEMANAS_ANTES = 8;
export const SEMANAS_DEPOIS = 3;

type Fonte = Firestore | Transaction;
const lerDoc = (db: Firestore, fonte: Fonte, caminho: string) =>
  fonte === db ? db.doc(caminho).get() : (fonte as Transaction).get(db.doc(caminho));
const lerColecao = (db: Firestore, fonte: Fonte, consulta: FirebaseFirestore.Query) =>
  fonte === db ? consulta.get() : (fonte as Transaction).get(consulta);

export type DadosDaLoja = {
  loja: Loja;
  config: ConfigLoja;
  colaboradores: Record<string, Colaborador>;
  pacotes: PacoteRegras[];
};

export async function lerDadosDaLoja(db: Firestore, fonte: Fonte, org: string, lojaId: string): Promise<DadosDaLoja> {
  const [lojaSnap, configSnap, colabsSnap] = await Promise.all([
    lerDoc(db, fonte, `orgs/${org}/lojas/${lojaId}`),
    lerDoc(db, fonte, `orgs/${org}/lojas/${lojaId}/config/atual`),
    lerColecao(db, fonte, db.collection(`orgs/${org}/lojas/${lojaId}/colaboradores`)),
  ]);
  const loja = lojaSnap.data() as Loja | undefined;
  const config = configSnap.data() as ConfigLoja | undefined;
  if (!loja) throw erro('not-found', 'Loja não encontrada.');
  if (!config) throw erro('failed-precondition', 'A loja ainda não tem horário e turnos configurados.');
  const regrasSnap = await lerColecao(db, fonte, db.collection('regras').where('conjunto', '==', config.pacoteRegras));
  const pacotes = regrasSnap.docs.map(d => paraPacote(d.data() as DocRegras));
  if (!pacotes.length) throw erro('failed-precondition', `O pacote de regras "${config.pacoteRegras}" não foi encontrado.`);
  const colaboradores = Object.fromEntries(colabsSnap.docs.map(d => [d.id, d.data() as Colaborador]));
  return { loja, config, colaboradores, pacotes };
}

function paraPacote(r: DocRegras): PacoteRegras {
  const { conjunto: _conjunto, validadoPor: _validadoPor, ...pacote } = r;
  return pacote;
}

/** Linhas de uma semana da loja: colaboradorId → 7 dias. */
export async function lerLinhas(db: Firestore, fonte: Fonte, org: string, lojaId: string, semana: string): Promise<Linhas> {
  const snap = await lerColecao(db, fonte, db.collection(`orgs/${org}/lojas/${lojaId}/semanas/${semana}/linhas`));
  return Object.fromEntries(snap.docs.map(d => [d.id, (d.data() as LinhaDaSemana).dias]));
}

/** Jornadas em outras lojas (modo compartilhada) das pessoas desta loja, nas semanas lidas. */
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

/** Converte os dados do banco na entrada do motor. */
export function paraEntrada(dados: DadosDaLoja, lojaId: string, semana: string, hoje: string, semanas: Map<string, Linhas>, externas: HorasExternas): EntradaMotor {
  const { loja, config, colaboradores, pacotes } = dados;
  const em = (n: number) => semanas.get(somarDias(semana, 7 * n)) ?? {};
  return {
    segunda: semana,
    hoje,
    pacotes,
    loja: {
      id: lojaId,
      cidadeId: loja.cidadeId,
      segmento: loja.segmento,
      dias: config.dias,
      turnos: config.turnos,
      modo: config.modo,
      setores: config.setores,
      turnosArquivados: config.turnosArquivados ?? [],
      versoes: (config.historico ?? []).map(v => ({ ate: v.ate, dias: v.dias, turnos: v.turnos, modo: v.modo })),
      anteciparFase40h: !!config.anteciparFase40h,
    },
    // Os feriados da configuração já são os da loja, com a regra escolhida para cada um.
    feriados: (config.feriados ?? []).map(f => ({ id: f.id, data: f.data, nome: f.nome, abrangencia: f.abrangencia, regra: f.regra })),
    colaboradores: Object.entries(colaboradores).filter(([, c]) => c.ativo).map(([id, c]) => ({
      id, nome: c.nome, setorId: c.setor, turnoPadraoId: c.turnoPadrao, sexo: c.sexo,
      ...(c.diasSeguidosAntes !== undefined ? { diasSeguidosAntes: c.diasSeguidosAntes } : {}),
      ...(c.domingosSeguidosAntes !== undefined ? { domingosSeguidosAntes: c.domingosSeguidosAntes } : {}),
      ...(c.semanaDoHistorico ? { semanaDoHistorico: c.semanaDoHistorico } : {}),
    })),
    semanaAnterior: em(-1),
    semana: em(0),
    semanaSeguinte: em(1),
    maisSemanasAnteriores: Array.from({ length: SEMANAS_ANTES - 1 }, (_, i) => em(-2 - i)),
    maisSemanasSeguintes: Array.from({ length: SEMANAS_DEPOIS - 1 }, (_, i) => em(2 + i)),
    horasExternas: externas,
  };
}

/** Lê tudo e monta a entrada do motor para a loja e a semana. */
export async function montarEntrada(db: Firestore, fonte: Fonte, org: string, lojaId: string, semana: string, hoje: string) {
  const dados = await lerDadosDaLoja(db, fonte, org, lojaId);
  const datas = Array.from({ length: SEMANAS_ANTES + 1 + SEMANAS_DEPOIS }, (_, i) => somarDias(semana, 7 * (i - SEMANAS_ANTES)));
  const linhas = await Promise.all(datas.map(w => lerLinhas(db, fonte, org, lojaId, w)));
  const semanas = new Map(datas.map((w, i) => [w, linhas[i] ?? {}]));
  const externas = await lerHorasExternas(db, fonte, org, lojaId, datas);
  return { dados, entrada: paraEntrada(dados, lojaId, semana, hoje, semanas, externas) };
}
