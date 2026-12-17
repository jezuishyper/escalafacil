// Cloud Functions v2 do EscalaFácil. Cada função confere papel e loja de quem chama
// e grava na Auditoria. A lógica fica nos módulos; aqui só a ligação com o Firebase.
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { setGlobalOptions } from 'firebase-functions/v2';
import { onDocumentCreated, onDocumentWritten } from 'firebase-functions/v2/firestore';
import { defineSecret } from 'firebase-functions/params';
import { onCall, onRequest, type CallableRequest } from 'firebase-functions/v2/https';
import { segundaDaSemana } from '@escalafacil/motor';
import type { Cobertura } from '@escalafacil/tipos';
import type { Contexto } from './comum.js';
import { noEmulador, projetoAtual } from './google.js';
import { aprovarCobertura as aprovar, cancelarCobertura as cancelarCob, horasEmOutrasLojas as horasFora, pedirCobertura as pedir } from './coberturas.js';
import { alterarModoEquipe as alterarModo, criarEmpresa as criarEmp } from './empresa.js';
import { registrarEnvio as registrarEnv } from './envios.js';
import { cancelarFerias as cancelarFer, marcarFerias as marcarFer, semanasDoPeriodo } from './ferias.js';
import { linkDoPdf as linkPdf, responderLink, tokenDoCaminho } from './links.js';
import { criarLoja as criarLj } from './lojas.js';
import { aoPublicar, gerarPdfDaSemana, type Balde } from './pdf.js';
import { alterarAcesso as alterarAc, convidarMembro as convidar } from './membros.js';
import { atualizarHorarios as atualizarHor, publicarSemana as publicar, reabrirSemana as reabrir } from './publicar.js';
import { atualizarResumo } from './resumos.js';

// São Paulo: mais perto dos clientes. Teto de instâncias para conter custo.
setGlobalOptions({ region: 'southamerica-east1', maxInstances: 10 });

initializeApp();
const db = getFirestore();
const auth = getAuth();
const balde = (): Balde => getStorage().bucket();
/** Chave dos links assinados dos PDFs: só no Secret Manager (firebase functions:secrets:set CHAVE_LINKS_PDF). */
const chaveDosLinks = defineSecret('CHAVE_LINKS_PDF');

/**
 * Emulador local (projeto demo-*): o emulador de Auth não faz a verificação em duas etapas por
 * aplicativo, então ela é dispensada lá. No dev e no prod, o token precisa vir com o segundo fator.
 */
const emuladorLocal = noEmulador() && projetoAtual().startsWith('demo-');

const contexto = (req: CallableRequest): Contexto => ({
  db, auth, uid: req.auth?.uid ?? '', admin: req.auth?.token.admin === true, agora: new Date(),
  segundoFator: emuladorLocal || !!(req.auth?.token.firebase as { sign_in_second_factor?: string } | undefined)?.sign_in_second_factor,
});
type Dados = Record<string, unknown>;
const chamavel = <R>(logica: (ctx: Contexto, dados: Dados) => Promise<R>) =>
  onCall(req => logica(contexto(req), (req.data ?? {}) as Dados));

export const criarEmpresa = chamavel(criarEmp);
export const criarLoja = chamavel(criarLj);
export const convidarMembro = chamavel(convidar);
export const alterarAcesso = chamavel(alterarAc);
export const alterarModoEquipe = chamavel(alterarModo);
export const publicarSemana = chamavel(publicar);
export const reabrirSemana = chamavel(reabrir);
export const atualizarHorarios = chamavel(atualizarHor);
export const marcarFerias = chamavel(marcarFer);
export const cancelarFerias = chamavel(cancelarFer);
export const pedirCobertura = chamavel(pedir);
export const aprovarCobertura = chamavel(aprovar);
export const cancelarCobertura = chamavel(cancelarCob);
export const horasEmOutrasLojas = chamavel(horasFora);
export const registrarEnvio = chamavel(registrarEnv);
export const linkDoPdf = onCall({ secrets: [chaveDosLinks] }, req => linkPdf(contexto(req), (req.data ?? {}) as Dados, chaveDosLinks.value(), balde()));

/** /pdf/<token>: entrega o PDF se o link estiver assinado e dentro da validade. */
export const baixarPdf = onRequest({ secrets: [chaveDosLinks], memory: '256MiB' }, async (req, res) => {
  const r = await responderLink(chaveDosLinks.value(), balde(), tokenDoCaminho(req.path), new Date());
  res.status(r.status).set(r.cabecalhos).send(r.corpo);
});
export const gerarPdf = onCall({ memory: '512MiB', timeoutSeconds: 120 }, req => gerarPdfDaSemana(contexto(req), (req.data ?? {}) as Dados, balde()));

/** Publicação nova: gera o PDF da loja e o de cada pessoa, e marca a versão anterior como substituída. */
export const gerarPdfs = onDocumentCreated({ document: 'orgs/{org}/lojas/{loja}/publicacoes/{id}', memory: '512MiB', timeoutSeconds: 300 }, ev =>
  aoPublicar(db, balde(), ev.params.org, ev.params.loja, ev.params.id));

/** Cobertura aprovada ou cancelada: refaz o resumo da semana nas duas lojas. */
export const gerarResumoDaCobertura = onDocumentWritten('orgs/{org}/coberturas/{id}', async ev => {
  const c = (ev.data?.after.data() ?? ev.data?.before.data()) as Cobertura | undefined;
  if (!c) return;
  await Promise.all([c.lojaBase, c.lojaDestino].map(l => atualizarResumo(db, ev.params.org, l, segundaDaSemana(c.dia), new Date())));
});

/** Férias marcadas ou canceladas: refaz os resumos das semanas do período. */
export const gerarResumoDasFerias = onDocumentWritten('orgs/{org}/lojas/{loja}/ferias/{id}', async ev => {
  const f = (ev.data?.after.data() ?? ev.data?.before.data()) as { inicio: string; fim: string } | undefined;
  if (!f) return;
  await Promise.all(semanasDoPeriodo(f.inicio, f.fim).map(s => atualizarResumo(db, ev.params.org, ev.params.loja, s, new Date())));
});

/** Atualiza resumos/{semana} quando a semana ou uma linha dela muda. */
export const gerarResumo = onDocumentWritten('orgs/{org}/lojas/{loja}/semanas/{semana}', ev =>
  atualizarResumo(db, ev.params.org, ev.params.loja, ev.params.semana, new Date()));
export const gerarResumoDaLinha = onDocumentWritten('orgs/{org}/lojas/{loja}/semanas/{semana}/linhas/{colab}', ev =>
  atualizarResumo(db, ev.params.org, ev.params.loja, ev.params.semana, new Date()));
