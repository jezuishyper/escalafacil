// Caixa Resumos: horas, alertas, coberturas e status de cada semana da loja (para o painel do dono).
import { FieldValue, type Firestore, type Timestamp } from 'firebase-admin/firestore';
import { ehInicioDeSemana, SEMANAS_ANTES, semanaVizinha, somarDias, temPacote, validarSemana } from '@escalafacil/motor';
import type { Loja, Semana } from '@escalafacil/tipos';
import { hojeNoFuso } from './comum.js';
import { lerPrimeiraPublicada, montarEntrada } from './entrada.js';

export type ResultadoDoResumo = 'calculado' | 'ja-atualizado' | 'sem-loja' | 'antes-das-regras' | 'outro-mais-novo' | 'semana-antiga';

const menor = (a: Timestamp, b: Timestamp) => (a.toMillis() <= b.toMillis() ? a : b);

/**
 * Recalcula resumos/{semana} da loja. Chamado pelos gatilhos de semana, linha, férias e cobertura.
 *
 * Gravar muitas linhas de uma vez (montar a escala, importar, semente) dispara um gatilho por linha,
 * e cada um lê a loja inteira (pessoas e 12 semanas de linhas). Para não refazer o mesmo cálculo
 * centenas de vezes, o resumo guarda `lidoEm`: a hora do banco em que a leitura começou.
 * - `mudouEm` (a hora em que o documento do gatilho foi gravado) já coberta por `lidoEm`: não recalcula.
 * - Na gravação, um resumo já guardado com `lidoEm` mais novo não é trocado por um mais velho.
 */
export async function atualizarResumo(
  db: Firestore, org: string, loja: string, semana: string, agora: Date, mudouEm?: Timestamp,
): Promise<ResultadoDoResumo> {
  // Gravada quando a semana começava na segunda (de 28/12/2026 em diante): o painel só lê as que começam no domingo.
  if (!ehInicioDeSemana(semana)) return 'semana-antiga';
  const ref = db.doc(`orgs/${org}/lojas/${loja}/resumos/${semana}`);
  const [lojaSnap, semanaSnap, resumoSnap] = await Promise.all([
    db.doc(`orgs/${org}/lojas/${loja}`).get(), db.doc(`orgs/${org}/lojas/${loja}/semanas/${semana}`).get(), ref.get(),
  ]);
  const guardado = resumoSnap.get('lidoEm') as Timestamp | undefined;
  if (mudouEm && guardado && guardado.toMillis() >= mudouEm.toMillis()) return 'ja-atualizado';
  // Tudo que for lido daqui em diante já inclui o que foi gravado até este momento do banco.
  const lidoEm = menor(menor(lojaSnap.readTime, semanaSnap.readTime), resumoSnap.readTime);
  const dadosLoja = lojaSnap.data() as Loja | undefined;
  if (!dadosLoja) return 'sem-loja';
  const status = (semanaSnap.data() as Semana | undefined)?.status ?? 'vazia';
  const { entrada } = await montarEntrada(db, db, org, loja, semana, hojeNoFuso(agora, dadosLoja.fuso));
  // Semana anterior às regras da 5x2: não há o que conferir, e o resumo que existir fica como está.
  if (!temPacote(entrada.pacotes, semana)) return 'antes-das-regras';
  const { resumo } = validarSemana(entrada);
  const coberturas = await db.collection(`orgs/${org}/coberturas`)
    .where('lojaDestino', '==', loja).where('dia', '>=', semana).where('dia', '<=', somarDias(semana, 6)).get();
  const novo = {
    semana,
    status: Object.keys(entrada.semana).length ? status : 'vazia',
    minutosPorColaborador: Object.fromEntries(Object.entries(resumo.porColaborador).map(([id, r]) => [id, r.minutosTrabalhados])),
    alertas: resumo.alertas,
    bloqueios: resumo.bloqueios,
    coberturas: coberturas.docs.filter(d => d.get('status') === 'aprovada').length,
    lidoEm,
    atualizadoEm: FieldValue.serverTimestamp(),
  };
  return db.runTransaction(async tx => {
    const atual = (await tx.get(ref)).get('lidoEm') as Timestamp | undefined;
    if (atual && atual.toMillis() > lidoEm.toMillis()) return 'outro-mais-novo' as const;
    tx.set(ref, novo);
    return 'calculado' as const;
  });
}

/**
 * Publicou a primeira semana da loja: a contagem começa nela, e os rascunhos que já estavam montados depois dela
 * passam a segui-la. Refaz o resumo deles, para o painel do dono não mostrar a conta de antes. Devolve quais refez.
 */
export async function resumosDepoisDaPrimeira(
  db: Firestore, org: string, loja: string, semana: string, antes: Semana | undefined, depois: Semana | undefined, agora: Date,
): Promise<string[]> {
  if (depois?.status !== 'publicada' || antes?.status === 'publicada' || depois.versao !== 1) return [];
  if (await lerPrimeiraPublicada(db, db, org, loja) !== semana) return [];
  const seguintes = Array.from({ length: SEMANAS_ANTES }, (_, i) => semanaVizinha(semana, i + 1));
  const docs = await db.getAll(...seguintes.map(s => db.doc(`orgs/${org}/lojas/${loja}/semanas/${s}`)));
  const montadas = docs.filter(d => d.exists).map(d => d.id);
  for (const s of montadas) await atualizarResumo(db, org, loja, s, agora);
  return montadas;
}
