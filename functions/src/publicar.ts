// Caixas Semanas e Publicações: publicar (motor no servidor) e reabrir com motivo.
import { createHash } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { configComRetrato, escolherPacote, retratoDaConfig, temPacote, validarSemana, type EntradaMotor, type Linhas } from '@escalafacil/motor';
import type { RetratoDaConfig, Semana } from '@escalafacil/tipos';
import { registrar } from './auditoria.js';
import { erro, exigirPapel, exigirSegunda, exigirTexto, hojeNoFuso, lojaGravavel, recusarGerenteDeTurno, type Contexto } from './comum.js';
import { lerDadosDaLoja, montarEntrada, type DadosDaLoja } from './entrada.js';
import { lerFolha } from './folha.js';

/** JSON com as chaves em ordem: o mesmo conteúdo sempre dá o mesmo hash. */
export function jsonEstavel(x: unknown): string {
  return JSON.stringify(x, (_, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1)))
    : v));
}

export const hashDaPublicacao = (semana: string, linhas: Linhas, pacote: string, config?: RetratoDaConfig): string =>
  createHash('sha256').update(jsonEstavel({ semana, linhas, pacote, config })).digest('hex');

const ANTES_DA_LEI = 'Esta semana é anterior às regras da 5x2 (16/12/2026): ela fica só para consulta.';

type Pedido = { org?: unknown; loja?: unknown; semana?: unknown };

/**
 * Separa as linhas da semana pelo que o motor confere: só as de quem está em `entrada.colaboradores`
 * (a equipe ativa). As outras (pessoa desligada ou id sem cadastro) não vão para a publicação: se
 * tiverem algum dia que não é folga, a publicação é recusada; só com folgas, ficam de fora.
 */
export function linhasConferidas(entrada: EntradaMotor, colaboradores: DadosDaLoja['colaboradores']) {
  const naEquipe = new Set(entrada.colaboradores.map(c => c.id));
  const linhas: Linhas = {};
  const fora: { colaboradorId: string; nome: string }[] = [];
  Object.entries(entrada.semana).forEach(([id, dias]) => {
    if (naEquipe.has(id)) linhas[id] = dias;
    else if (dias.some(c => c.tipo !== 'FOLGA')) fora.push({ colaboradorId: id, nome: colaboradores[id]?.nome ?? '' });
  });
  return { linhas, fora };
}

/** "Ana Souza", "Ana Souza e a linha "x7" (sem cadastro)"... para a mensagem de recusa. */
function quemEstaFora(fora: { colaboradorId: string; nome: string }[]): string {
  const nomes = fora.map(f => f.nome || `a linha "${f.colaboradorId}" (sem cadastro)`);
  return nomes.length > 1 ? `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}` : nomes[0] ?? '';
}

/**
 * Publica a semana: roda o motor com o pacote vigente e recusa se houver problema que bloqueia.
 * Se passar, grava a publicação imutável (com hash e pacote) e marca a semana como publicada.
 * Os turnos, horários e feriados ficam guardados na semana: mudar em Loja depois não mexe nela.
 * Semana reaberta já tem os dela guardados, e são eles que valem.
 * A publicação leva a folha (nomes, ausências, quem vem cobrir, regra): é dela que sai o PDF.
 * O resumo é atualizado pelo gatilho gerarResumo; os PDFs, pelo gatilho gerarPdfs.
 */
export async function publicarSemana(ctx: Contexto, dados: Pedido) {
  const org = exigirTexto(dados.org, 'a empresa', 60);
  const loja = exigirTexto(dados.loja, 'a loja', 60);
  const semana = exigirSegunda(dados.semana);
  return ctx.db.runTransaction(async tx => {
    recusarGerenteDeTurno(await exigirPapel(ctx, org, ['dono', 'supervisor', 'gerente'], loja, tx), loja, 'Publicar a semana');
    const lojaDoc = await lojaGravavel(ctx, org, loja, tx);
    const semanaRef = ctx.db.doc(`orgs/${org}/lojas/${loja}/semanas/${semana}`);
    const atual = (await tx.get(semanaRef)).data() as Semana | undefined;
    if (!atual) throw erro('not-found', 'Semana não encontrada. Monte a escala antes de publicar.');
    if (atual.status !== 'rascunho') throw erro('failed-precondition', 'Esta semana já está publicada. Para mudar, reabra com um motivo.');
    const { dados: daLoja, entrada: lida } = await montarEntrada(ctx.db, tx, org, loja, semana, hojeNoFuso(ctx.agora, lojaDoc.fuso));
    // O motor confere só a equipe ativa: a publicação leva exatamente essas linhas, nem mais nem menos.
    const { linhas, fora } = linhasConferidas(lida, daLoja.colaboradores);
    if (fora.length) {
      const um = fora.length === 1;
      throw erro('failed-precondition',
        `Não dá para publicar: ${quemEstaFora(fora)} não ${um ? 'está' : 'estão'} na equipe e ainda ${um ? 'tem' : 'têm'} dias marcados nesta semana. ` +
        'Volte a pessoa para a equipe, limpe a linha dela e publique de novo.',
        { foraDaEquipe: fora });
    }
    const entrada = { ...lida, semana: linhas };
    if (!Object.keys(entrada.semana).length) throw erro('failed-precondition', 'A semana está vazia. Monte a escala antes de publicar.');
    if (!temPacote(entrada.pacotes, semana)) throw erro('failed-precondition', ANTES_DA_LEI);
    const { problemas } = validarSemana(entrada);
    const bloqueios = problemas.filter(p => p.gravidade === 'bloqueia');
    if (bloqueios.length) {
      throw erro('failed-precondition', `A semana tem ${bloqueios.length} ${bloqueios.length === 1 ? 'problema' : 'problemas'} a corrigir antes de publicar.`,
        { problemas: bloqueios.map(p => ({ colaboradorId: p.colaboradorId, dia: p.dia, regra: p.regra, mensagem: p.mensagem })) });
    }
    const pacoteUsado = escolherPacote(entrada.pacotes, semana, { antecipar: !!entrada.loja.anteciparFase40h });
    const pacote = pacoteUsado.id;
    const retrato = retratoDaConfig(configComRetrato(daLoja.config, atual.retrato), semana, entrada.semana);
    const hash = hashDaPublicacao(semana, entrada.semana, pacote, retrato);
    const folha = await lerFolha(ctx.db, tx, org, loja, semana, ctx.uid, lojaDoc, daLoja, entrada, pacoteUsado);
    const publicacaoId = `${semana}_v${atual.versao}`;
    tx.create(ctx.db.doc(`orgs/${org}/lojas/${loja}/publicacoes/${publicacaoId}`), {
      semana, versao: atual.versao, linhas: entrada.semana, config: retrato, folha, hash, pacote,
      publicadaPor: ctx.uid, publicadaEm: FieldValue.serverTimestamp(),
      ...(atual.motivoReabertura ? { motivo: atual.motivoReabertura } : {}),
    });
    tx.update(semanaRef, { status: 'publicada', retrato, pacoteUsado: pacote, publicadaPor: ctx.uid, publicadaEm: FieldValue.serverTimestamp() });
    registrar(ctx.db, tx, org, { quem: ctx.uid, oQue: `publicou a semana de ${semana} (versão ${atual.versao})`, lojaId: loja, detalhes: { hash, pacote } });
    return { publicacaoId, hash, pacote, alertas: problemas.length };
  });
}

/**
 * O que muda na semana ao reabrir. Os turnos e horários de quando foi publicada continuam valendo
 * (só muda se alguém escolher atualizar); as férias voltam a ser as da caixa Férias.
 */
export const reaberta = (atual: Semana, motivo: string) => ({
  status: 'rascunho' as const, versao: atual.versao + 1, motivoReabertura: motivo, publicadaPor: '', publicadaEm: FieldValue.delete(),
  ...(atual.retrato ? { 'retrato.ferias': FieldValue.delete() } : {}),
});

/** Reabre a semana publicada para mudança: nova versão, motivo obrigatório. A publicação antiga fica guardada. */
export async function reabrirSemana(ctx: Contexto, dados: Pedido & { motivo?: unknown }) {
  const org = exigirTexto(dados.org, 'a empresa', 60);
  const loja = exigirTexto(dados.loja, 'a loja', 60);
  const semana = exigirSegunda(dados.semana);
  const motivo = exigirTexto(dados.motivo, 'o motivo da mudança', 500);
  return ctx.db.runTransaction(async tx => {
    recusarGerenteDeTurno(await exigirPapel(ctx, org, ['dono', 'supervisor', 'gerente'], loja, tx), loja, 'Reabrir a semana');
    await lojaGravavel(ctx, org, loja, tx);
    const ref = ctx.db.doc(`orgs/${org}/lojas/${loja}/semanas/${semana}`);
    const atual = (await tx.get(ref)).data() as Semana | undefined;
    if (atual?.status !== 'publicada') throw erro('failed-precondition', 'Só dá para reabrir uma semana publicada.');
    // Reaberta, ela nunca mais poderia ser publicada: não há pacote de regras para conferir.
    const { pacotes } = await lerDadosDaLoja(ctx.db, tx, org, loja);
    if (!temPacote(pacotes, semana)) throw erro('failed-precondition', ANTES_DA_LEI);
    const versao = atual.versao + 1;
    tx.update(ref, reaberta(atual, motivo));
    registrar(ctx.db, tx, org, { quem: ctx.uid, oQue: `reabriu a semana de ${semana} (versão ${versao})`, lojaId: loja, detalhes: { motivo } });
    return { versao };
  });
}

/** Semana reaberta: troca os horários guardados nela pelos de hoje da loja (a tela mostra antes o que muda). */
export async function atualizarHorarios(ctx: Contexto, dados: Pedido) {
  const org = exigirTexto(dados.org, 'a empresa', 60);
  const loja = exigirTexto(dados.loja, 'a loja', 60);
  const semana = exigirSegunda(dados.semana);
  return ctx.db.runTransaction(async tx => {
    recusarGerenteDeTurno(await exigirPapel(ctx, org, ['dono', 'supervisor', 'gerente'], loja, tx), loja, 'Atualizar a semana para a configuração de hoje');
    await lojaGravavel(ctx, org, loja, tx);
    const ref = ctx.db.doc(`orgs/${org}/lojas/${loja}/semanas/${semana}`);
    const atual = (await tx.get(ref)).data() as Semana | undefined;
    if (!atual) throw erro('not-found', 'Semana não encontrada.');
    if (atual.status !== 'rascunho') throw erro('failed-precondition', 'Semana publicada não muda. Reabra com um motivo antes de atualizar os horários.');
    if (!atual.retrato) throw erro('failed-precondition', 'Esta semana já usa a configuração de hoje.');
    tx.update(ref, { retrato: FieldValue.delete() });
    registrar(ctx.db, tx, org, { quem: ctx.uid, oQue: `atualizou a semana de ${semana} para a configuração de hoje (versão ${atual.versao})`, lojaId: loja });
    return { versao: atual.versao };
  });
}
