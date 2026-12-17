// Caixa Resumos: horas, alertas, coberturas e status de cada semana da loja (para o painel do dono).
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { somarDias, temPacote, validarSemana } from '@escalafacil/motor';
import type { Loja, Semana } from '@escalafacil/tipos';
import { hojeNoFuso } from './comum.js';
import { montarEntrada } from './entrada.js';

/** Recalcula resumos/{semana} da loja. Chamado pelo gatilho gerarResumo. */
export async function atualizarResumo(db: Firestore, org: string, loja: string, semana: string, agora: Date): Promise<void> {
  const ref = db.doc(`orgs/${org}/lojas/${loja}/resumos/${semana}`);
  const [lojaSnap, semanaSnap] = await Promise.all([db.doc(`orgs/${org}/lojas/${loja}`).get(), db.doc(`orgs/${org}/lojas/${loja}/semanas/${semana}`).get()]);
  const dadosLoja = lojaSnap.data() as Loja | undefined;
  if (!dadosLoja) return;
  const status = (semanaSnap.data() as Semana | undefined)?.status ?? 'vazia';
  const { entrada } = await montarEntrada(db, db, org, loja, semana, hojeNoFuso(agora, dadosLoja.fuso));
  // Semana anterior às regras da 5x2: não há o que conferir, e o resumo que existir fica como está.
  if (!temPacote(entrada.pacotes, semana)) return;
  const { resumo } = validarSemana(entrada);
  const coberturas = await db.collection(`orgs/${org}/coberturas`)
    .where('lojaDestino', '==', loja).where('dia', '>=', semana).where('dia', '<=', somarDias(semana, 6)).get();
  await ref.set({
    semana,
    status: Object.keys(entrada.semana).length ? status : 'vazia',
    minutosPorColaborador: Object.fromEntries(Object.entries(resumo.porColaborador).map(([id, r]) => [id, r.minutosTrabalhados])),
    alertas: resumo.alertas,
    bloqueios: resumo.bloqueios,
    coberturas: coberturas.docs.filter(d => d.get('status') === 'aprovada').length,
    atualizadoEm: FieldValue.serverTimestamp(),
  });
}
