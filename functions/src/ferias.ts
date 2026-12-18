// Caixa Férias: marcar e cancelar por período. As semanas em rascunho mudam na hora, porque a escala
// lê as férias desta caixa. Semana publicada só muda reabrindo: com o ok de quem pediu, o servidor
// reabre as que ainda não acabaram, com o motivo. As que já passaram ficam como foram publicadas.
import { FieldValue, type DocumentReference, type Transaction } from 'firebase-admin/firestore';
import { segundaDaSemana, somarDias } from '@escalafacil/motor';
import type { Ferias, Semana } from '@escalafacil/tipos';
import { registrar } from './auditoria.js';
import { reaberta } from './publicar.js';
import { erro, exigirData, exigirPapel, exigirTexto, hojeNoFuso, lojaGravavel, type Contexto } from './comum.js';
import { idDaJornada } from './entrada.js';

const MAX_DIAS = 30;
const br = (iso: string) => iso.split('-').reverse().join('/');
const diasEntre = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1;

/** Segundas-feiras das semanas que o período toca. */
export function semanasDoPeriodo(inicio: string, fim: string): string[] {
  const lista: string[] = [];
  for (let s = segundaDaSemana(inicio); s <= fim; s = somarDias(s, 7)) lista.push(s);
  return lista;
}

type Afetada = { semana: string; ref: DocumentReference; dados: Semana };

/** Semanas publicadas do período em que a pessoa aparece: as que ainda não acabaram e as que já passaram. */
async function publicadasDoPeriodo(ctx: Contexto, tx: Transaction, org: string, loja: string, f: Pick<Ferias, 'colaboradorId' | 'inicio' | 'fim'>, hoje: string) {
  const semanas = semanasDoPeriodo(f.inicio, f.fim);
  const achadas = await Promise.all(semanas.map(async (semana): Promise<Afetada | null> => {
    const ref = ctx.db.doc(`orgs/${org}/lojas/${loja}/semanas/${semana}`);
    const [s, linha] = await Promise.all([tx.get(ref), tx.get(ref.collection('linhas').doc(f.colaboradorId))]);
    const dados = s.data() as Semana | undefined;
    return dados?.status === 'publicada' && linha.exists ? { semana, ref, dados } : null;
  }));
  const publicadas = achadas.filter((x): x is Afetada => !!x);
  return { abertas: publicadas.filter(x => somarDias(x.semana, 6) >= hoje), passadas: publicadas.filter(x => somarDias(x.semana, 6) < hoje).map(x => x.semana) };
}

/** Sem o ok para reabrir, recusa e diz quais semanas publicadas mudariam (a tela pergunta). */
function exigirOk(abertas: Afetada[], reabrir: unknown): void {
  if (!abertas.length || reabrir === true) return;
  throw erro('failed-precondition', abertas.length === 1
    ? 'Há 1 semana publicada neste período. Para mudar as férias, ela precisa ser reaberta.'
    : `Há ${abertas.length} semanas publicadas neste período. Para mudar as férias, elas precisam ser reabertas.`,
  { semanasPublicadas: abertas.map(x => x.semana) });
}

function reabrirTodas(ctx: Contexto, tx: Transaction, org: string, loja: string, abertas: Afetada[], motivo: string): void {
  abertas.forEach(({ semana, ref, dados }) => {
    const versao = dados.versao + 1;
    tx.update(ref, reaberta(dados, motivo));
    registrar(ctx.db, tx, org, { quem: ctx.uid, oQue: `reabriu a semana de ${semana} (versão ${versao})`, lojaId: loja, detalhes: { motivo } });
  });
}

export type ResultadoDasFerias = {
  id: string;
  /** Semanas publicadas que voltaram para rascunho: precisam ser publicadas de novo. */
  reabertas: string[];
  /** Semanas publicadas que já passaram: não mudam. */
  passadas: string[];
  /** Dias das férias em que a pessoa já tinha cobertura aprovada em outra loja. */
  coberturas: string[];
};

export async function marcarFerias(ctx: Contexto, dados: Record<string, unknown>): Promise<ResultadoDasFerias> {
  const org = exigirTexto(dados.org, 'a empresa', 60);
  const loja = exigirTexto(dados.loja, 'a loja', 60);
  const colaboradorId = exigirTexto(dados.colaboradorId, 'a pessoa', 60);
  const inicio = exigirData(dados.inicio, 'O início das férias');
  const fim = exigirData(dados.fim, 'O fim das férias');
  if (fim < inicio) throw erro('invalid-argument', 'O fim das férias precisa ser depois do início.');
  if (diasEntre(inicio, fim) > MAX_DIAS) {
    throw erro('invalid-argument', `Um período de férias tem no máximo ${MAX_DIAS} dias. Para dois períodos seguidos, marque um de cada vez.`);
  }
  return ctx.db.runTransaction(async tx => {
    await exigirPapel(ctx, org, ['dono', 'supervisor', 'gerente'], loja, tx);
    const { fuso } = await lojaGravavel(ctx, org, loja, tx);
    const L = `orgs/${org}/lojas/${loja}`;
    const pessoa = await tx.get(ctx.db.doc(`${L}/colaboradores/${colaboradorId}`));
    if (!pessoa.exists || pessoa.get('ativo') !== true) throw erro('not-found', 'Pessoa não encontrada na equipe desta loja.');
    const nome = String(pessoa.get('nome'));
    const outras = (await tx.get(ctx.db.collection(`${L}/ferias`).where('colaboradorId', '==', colaboradorId))).docs.map(d => d.data() as Ferias);
    const junto = outras.find(f => f.inicio <= fim && f.fim >= inicio);
    if (junto) throw erro('already-exists', `${nome} já tem férias de ${br(junto.inicio)} a ${br(junto.fim)}. Cancele essas antes de marcar outras nos mesmos dias.`);

    const f = { colaboradorId, inicio, fim };
    const { abertas, passadas } = await publicadasDoPeriodo(ctx, tx, org, loja, f, hojeNoFuso(ctx.agora, fuso));
    const jornadas = await Promise.all(semanasDoPeriodo(inicio, fim).map(s => tx.get(ctx.db.doc(`orgs/${org}/jornadas/${idDaJornada(loja, colaboradorId, s)}`))));
    const coberturas = jornadas.filter(j => j.get('lojaBase') === loja && j.get('colaboradorId') === colaboradorId).flatMap(j => (j.get('dias') as { data: string }[]).map(x => x.data))
      .filter(d => d >= inicio && d <= fim).sort();
    exigirOk(abertas, dados.reabrir);

    const ref = ctx.db.collection(`${L}/ferias`).doc();
    tx.set(ref, { ...f, criadaPor: ctx.uid, criadaEm: FieldValue.serverTimestamp() });
    reabrirTodas(ctx, tx, org, loja, abertas, `Férias de ${nome}, de ${br(inicio)} a ${br(fim)}`);
    registrar(ctx.db, tx, org, { quem: ctx.uid, oQue: `marcou férias de ${nome}, de ${inicio} a ${fim}`, lojaId: loja, detalhes: f });
    return { id: ref.id, reabertas: abertas.map(x => x.semana), passadas, coberturas };
  });
}

export async function cancelarFerias(ctx: Contexto, dados: Record<string, unknown>): Promise<ResultadoDasFerias> {
  const org = exigirTexto(dados.org, 'a empresa', 60);
  const loja = exigirTexto(dados.loja, 'a loja', 60);
  const id = exigirTexto(dados.id, 'as férias', 60);
  return ctx.db.runTransaction(async tx => {
    await exigirPapel(ctx, org, ['dono', 'supervisor', 'gerente'], loja, tx);
    const { fuso } = await lojaGravavel(ctx, org, loja, tx);
    const ref = ctx.db.doc(`orgs/${org}/lojas/${loja}/ferias/${id}`);
    const f = (await tx.get(ref)).data() as Ferias | undefined;
    if (!f) throw erro('not-found', 'Férias não encontradas. Talvez já tenham sido canceladas.');
    const nome = String((await tx.get(ctx.db.doc(`orgs/${org}/lojas/${loja}/colaboradores/${f.colaboradorId}`))).get('nome') ?? 'pessoa removida');
    const { abertas, passadas } = await publicadasDoPeriodo(ctx, tx, org, loja, f, hojeNoFuso(ctx.agora, fuso));
    exigirOk(abertas, dados.reabrir);
    tx.delete(ref);
    reabrirTodas(ctx, tx, org, loja, abertas, `Férias canceladas de ${nome}, de ${br(f.inicio)} a ${br(f.fim)}`);
    registrar(ctx.db, tx, org, { quem: ctx.uid, oQue: `cancelou as férias de ${nome}, de ${f.inicio} a ${f.fim}`, lojaId: loja, detalhes: { colaboradorId: f.colaboradorId, inicio: f.inicio, fim: f.fim } });
    return { id, reabertas: abertas.map(x => x.semana), passadas, coberturas: [] };
  });
}
