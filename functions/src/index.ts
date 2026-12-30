// Cloud Functions v2 do EscalaFácil. Cada função confere papel e loja de quem chama
// e grava na Auditoria. A lógica fica nos módulos; aqui só a ligação com o Firebase.
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { logger, setGlobalOptions } from 'firebase-functions/v2';
import { onDocumentCreated, onDocumentWritten, type Change, type DocumentSnapshot, type FirestoreEvent } from 'firebase-functions/v2/firestore';
import { defineSecret } from 'firebase-functions/params';
import { onCall, onRequest, type CallableRequest } from 'firebase-functions/v2/https';
import { segundaDaSemana } from '@escalafacil/motor';
import type { Cobertura, Semana } from '@escalafacil/tipos';
import type { Contexto } from './comum.js';
import { acaoDoAdmin as acaoAdm, fichaDaEmpresa as fichaEmp, listarEmpresas as listarEmp, saudeDasFuncoes as saudeFn, visaoGeral as visaoGer } from './admin.js';
import { correioDoFirebase, noEmulador, projetoAtual, saudePeloMonitoring } from './google.js';
import { aoDesligarColaborador, aprovarCobertura as aprovar, cancelarCobertura as cancelarCob, disponiveisParaCobrir as disponiveis, horasEmOutrasLojas as horasFora, pedirCobertura as pedir } from './coberturas.js';
import { conferirCpf as conferirCpfDaLoja } from './conferir-documento.js';
import { alterarModoEquipe as alterarModo, criarEmpresa as criarEmp, renomear as renomearEmpLoja } from './empresa.js';
import { registrarEnvio as registrarEnv } from './envios.js';
import { cancelarFerias as cancelarFer, marcarFerias as marcarFer, semanasDoPeriodo } from './ferias.js';
import { linkDoPdf as linkPdf, responderLink, tokenDoCaminho } from './links.js';
import { criarLoja as criarLj } from './lojas.js';
import { aoPublicar, gerarPdfDaSemana, type Balde } from './pdf.js';
import { aceitarConvite as aceitar, alterarAcesso as alterarAc, convidarMembro as convidar, recusarConvite as recusar } from './membros.js';
import { atualizarHorarios as atualizarHor, publicarSemana as publicar, reabrirSemana as reabrir } from './publicar.js';
import { codigosDoAdmin, recuperarDuasEtapas as recuperar } from './recuperacao.js';
import { atualizarResumo, resumosDepoisDaPrimeira } from './resumos.js';

// São Paulo: mais perto dos clientes. Teto de instâncias para conter custo.
setGlobalOptions({ region: 'southamerica-east1', maxInstances: 10 });

initializeApp();
const db = getFirestore();
const auth = getAuth();
const balde = (): Balde => getStorage().bucket();
/** Chave dos links assinados dos PDFs: só no Secret Manager (firebase functions:secrets:set CHAVE_LINKS_PDF). */
const chaveDosLinks = defineSecret('CHAVE_LINKS_PDF');

/** Nomes das funções (para a tela de saúde do admin). Mantenha junto com os exports abaixo. */
const FUNCOES = [
  'criarEmpresa', 'criarLoja', 'convidarMembro', 'aceitarConvite', 'recusarConvite', 'alterarAcesso', 'alterarModoEquipe', 'renomear', 'publicarSemana', 'reabrirSemana',
  'atualizarHorarios', 'marcarFerias', 'cancelarFerias', 'pedirCobertura', 'disponiveisParaCobrir', 'aprovarCobertura', 'cancelarCobertura',
  'horasEmOutrasLojas', 'registrarEnvio', 'linkDoPdf', 'baixarPdf', 'gerarPdf', 'gerarPdfs', 'gerarResumoDaCobertura', 'cancelarCoberturasDeQuemSaiu',
  'gerarResumoDasFerias', 'gerarResumo', 'gerarResumoDaLinha', 'adminVisaoGeral', 'adminEmpresas', 'adminFicha', 'adminAcao', 'adminSaude',
  'adminCodigos', 'recuperarDuasEtapas', 'conferirCpf',
];
const correio = correioDoFirebase();
/**
 * Emulador local (projeto demo-*): o emulador de Auth não faz a verificação em duas etapas por
 * aplicativo, então ela é dispensada lá. No dev e no prod, o token precisa vir com o segundo fator.
 */
const emuladorLocal = noEmulador() && projetoAtual().startsWith('demo-');
const saude = emuladorLocal ? undefined : saudePeloMonitoring(FUNCOES);

const contexto = (req: CallableRequest): Contexto => ({
  db, auth, uid: req.auth?.uid ?? '', admin: req.auth?.token.admin === true, agora: new Date(), origem: req.rawRequest?.ip ?? '',
  segundoFator: emuladorLocal || !!(req.auth?.token.firebase as { sign_in_second_factor?: string } | undefined)?.sign_in_second_factor,
  correio, ...(saude ? { saude } : {}),
});
type Dados = Record<string, unknown>;
const chamavel = <R>(logica: (ctx: Contexto, dados: Dados) => Promise<R>) =>
  onCall(req => logica(contexto(req), (req.data ?? {}) as Dados));

export const criarEmpresa = chamavel(criarEmp);
export const criarLoja = chamavel(criarLj);
export const convidarMembro = chamavel(convidar);
export const aceitarConvite = chamavel(aceitar);
export const recusarConvite = chamavel(recusar);
export const alterarAcesso = chamavel(alterarAc);
export const alterarModoEquipe = chamavel(alterarModo);
export const renomear = chamavel(renomearEmpLoja);
export const publicarSemana = chamavel(publicar);
export const reabrirSemana = chamavel(reabrir);
export const atualizarHorarios = chamavel(atualizarHor);
export const marcarFerias = chamavel(marcarFer);
export const cancelarFerias = chamavel(cancelarFer);
export const pedirCobertura = chamavel(pedir);
export const disponiveisParaCobrir = chamavel(disponiveis);
export const aprovarCobertura = chamavel(aprovar);
export const cancelarCobertura = chamavel(cancelarCob);
export const horasEmOutrasLojas = chamavel(horasFora);
export const conferirCpf = chamavel(conferirCpfDaLoja);
export const registrarEnvio = chamavel(registrarEnv);
// Painel do admin da plataforma (só com a verificação em duas etapas): números agregados, nunca dados de funcionário.
export const adminVisaoGeral = chamavel(visaoGer);
export const adminEmpresas = chamavel(listarEmp);
export const adminFicha = chamavel(fichaEmp);
export const adminAcao = chamavel(acaoAdm);
export const adminSaude = chamavel(saudeFn);
export const adminCodigos = chamavel(codigosDoAdmin);
/** Sem login: quem perdeu o celular do aplicativo usa um código de recuperação. */
export const recuperarDuasEtapas = chamavel(recuperar);
export const linkDoPdf = onCall({ secrets: [chaveDosLinks] }, req => linkPdf(contexto(req), (req.data ?? {}) as Dados, chaveDosLinks.value(), balde()));

/** /pdf/<token>: entrega o PDF se o link estiver assinado e dentro da validade. */
export const baixarPdf = onRequest({ secrets: [chaveDosLinks], memory: '256MiB' }, async (req, res) => {
  const r = await responderLink(chaveDosLinks.value(), balde(), tokenDoCaminho(req.path), new Date(), db);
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
  await Promise.all([c.lojaBase, c.lojaDestino].map(l => atualizarResumo(db, ev.params.org, l, segundaDaSemana(c.dia), new Date(), mudouEm(ev))));
});

/** Pessoa desligada: cancela as coberturas dela de hoje em diante, nas duas lojas (achado 2.4). */
export const cancelarCoberturasDeQuemSaiu = onDocumentWritten('orgs/{org}/lojas/{loja}/colaboradores/{colab}', async ev => {
  const canceladas = await aoDesligarColaborador(db, ev.params.org, ev.params.loja, ev.params.colab,
    ev.data?.before.data(), ev.data?.after.data(), new Date());
  if (canceladas.length) logger.info('coberturas canceladas de quem foi desligado', { org: ev.params.org, quantas: canceladas.length });
});

/** Férias marcadas ou canceladas: refaz os resumos das semanas do período. */
export const gerarResumoDasFerias = onDocumentWritten('orgs/{org}/lojas/{loja}/ferias/{id}', async ev => {
  const f = (ev.data?.after.data() ?? ev.data?.before.data()) as { inicio: string; fim: string } | undefined;
  if (!f) return;
  await Promise.all(semanasDoPeriodo(f.inicio, f.fim).map(s => atualizarResumo(db, ev.params.org, ev.params.loja, s, new Date(), mudouEm(ev))));
});

/** Hora do banco em que o documento do gatilho foi gravado (apagado: a hora do evento). */
function mudouEm(ev: FirestoreEvent<Change<DocumentSnapshot> | undefined>): Timestamp {
  const depois = ev.data?.after;
  return depois?.exists && depois.updateTime ? depois.updateTime : Timestamp.fromDate(new Date(ev.time));
}

/** Atualiza resumos/{semana} quando a semana ou uma linha dela muda. */
export const gerarResumo = onDocumentWritten('orgs/{org}/lojas/{loja}/semanas/{semana}', async ev => {
  const { org, loja, semana } = ev.params;
  await atualizarResumo(db, org, loja, semana, new Date(), mudouEm(ev));
  await resumosDepoisDaPrimeira(db, org, loja, semana, ev.data?.before.data() as Semana | undefined, ev.data?.after.data() as Semana | undefined, new Date());
});
// Montar a escala ou importar grava a equipe inteira de uma vez: um gatilho por linha, todos querendo o mesmo cálculo.
// Um por vez em cada instância: o primeiro calcula e os seguintes veem que o resumo já cobre a mudança deles.
export const gerarResumoDaLinha = onDocumentWritten({ document: 'orgs/{org}/lojas/{loja}/semanas/{semana}/linhas/{colab}', concurrency: 1 }, async ev => {
  const resultado = await atualizarResumo(db, ev.params.org, ev.params.loja, ev.params.semana, new Date(), mudouEm(ev));
  logger.info('resumo da semana', { loja: ev.params.loja, semana: ev.params.semana, resultado });
});
