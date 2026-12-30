// Caixas Coberturas e Jornadas (modo compartilhada): pedir e aprovar a cobertura de uma pessoa
// em outra loja do mesmo grupo. A aprovação roda o motor nas duas lojas na mesma transação.
import { FieldValue, type Firestore, type Transaction } from 'firebase-admin/firestore';
import {
  configComRetrato, minutosLiquidos, inicioDaSemana, semanasParaLer, somarDias, validarSemana, type Celula, type EntradaMotor, type JornadaExterna, type Problema,
} from '@escalafacil/motor';
import type { Cobertura, ConfigLoja, Empresa, Ferias, HorasEmOutrasLojas, Jornada, Loja, LojaParaCobrir, Semana } from '@escalafacil/tipos';
import { registrar } from './auditoria.js';
import { acessaLoja, erro, exigirData, exigirPapel, exigirSemana, exigirTexto, hojeNoFuso, horaNoFuso, lojaGravavel, turnosDoGerente, type Contexto } from './comum.js';
import { idDaJornada, lerDadosDaLoja, lerLinhas, lerRetratos, montarEntrada, type DadosDaLoja } from './entrada.js';

async function exigirCompartilhada(ctx: Contexto, org: string, tx: Transaction): Promise<void> {
  const empresa = (await tx.get(ctx.db.doc(`orgs/${org}`))).data() as Empresa | undefined;
  if (empresa?.modoEquipe !== 'compartilhada') {
    throw erro('failed-precondition', 'Coberturas entre lojas só existem no modo de equipe compartilhada.');
  }
}

const DE_OUTRO_TURNO = 'Você cuida só de alguns turnos desta loja. Peça e cancele coberturas só para eles.';
const DE_FERIAS = 'Esta pessoa está de férias neste dia. Escolha outra.';
/**
 * Resposta de pedirCobertura para id que não existe, pessoa desligada, de férias ou de loja fora do grupo: a mesma
 * mensagem e o mesmo código, para que o pedido não diga quem existe nem quem está de férias na outra loja (achado 1.1).
 */
const INDISPONIVEL = 'Esta pessoa não está disponível para cobrir neste dia. Escolha alguém da lista de quem pode vir.';
const indisponivel = () => erro('failed-precondition', INDISPONIVEL);

/** Configuração da loja naquela semana: se ela está publicada, a que foi guardada ao publicar. */
async function configNaSemana(ctx: Contexto, tx: Transaction, org: string, loja: string, semana: string, config: ConfigLoja): Promise<ConfigLoja> {
  const retrato = (await lerRetratos(ctx.db, tx, org, loja, [semana])).get(semana);
  return configComRetrato(config, retrato);
}

/** O turno como aparece para quem recebe a cobertura. */
const turnoVisivel = (t: ConfigLoja['turnos'][number]): NonNullable<Cobertura['turno']> => ({ nome: t.nome, inicio: t.inicio, fim: t.fim, pausaMin: t.pausaMin });

/** Pede que uma pessoa de outra loja do mesmo grupo cubra um turno nesta loja. */
export async function pedirCobertura(ctx: Contexto, dados: Record<string, unknown>): Promise<{ id: string }> {
  const org = exigirTexto(dados.org, 'a empresa', 60);
  const lojaBase = exigirTexto(dados.lojaBase, 'a loja da pessoa', 60);
  const lojaDestino = exigirTexto(dados.lojaDestino, 'a loja que precisa de cobertura', 60);
  const colaboradorId = exigirTexto(dados.colaboradorId, 'a pessoa', 60);
  const turnoId = exigirTexto(dados.turnoId, 'o turno', 60);
  const setor = exigirTexto(dados.setor, 'o setor', 60);
  const dia = exigirData(dados.dia, 'O dia');
  if (lojaBase === lojaDestino) throw erro('invalid-argument', 'A cobertura precisa ser em outra loja.');
  if (dia < hojeNoFuso(ctx.agora)) throw erro('invalid-argument', 'Não dá para pedir cobertura para um dia que já passou.');
  return ctx.db.runTransaction(async tx => {
    const meus = turnosDoGerente(await exigirPapel(ctx, org, ['dono', 'supervisor', 'gerente'], lojaDestino, tx), lojaDestino);
    if (meus && !meus.includes(turnoId)) throw erro('permission-denied', DE_OUTRO_TURNO);
    await exigirCompartilhada(ctx, org, tx);
    // O grupo vem antes de ler a loja base: loja de fora do grupo (ou que não existe) tem a mesma resposta de quem não está disponível.
    const grupos = await tx.get(ctx.db.collection(`orgs/${org}/grupos`).where('lojas', 'array-contains', lojaDestino));
    if (!grupos.docs.some(g => (g.get('lojas') as string[]).includes(lojaBase))) throw indisponivel();
    // As duas lojas precisam aceitar escrita: suspensa ou cancelada fica só em leitura.
    const [dadosDoDestino, dadosDaBase] = await Promise.all([lojaGravavel(ctx, org, lojaDestino, tx), lojaGravavel(ctx, org, lojaBase, tx)]);
    const [colab, config] = await Promise.all([
      tx.get(ctx.db.doc(`orgs/${org}/lojas/${lojaBase}/colaboradores/${colaboradorId}`)),
      tx.get(ctx.db.doc(`orgs/${org}/lojas/${lojaDestino}/config/atual`)),
    ]);
    if (!colab.exists || colab.get('ativo') !== true) throw indisponivel();
    const ferias = (await tx.get(ctx.db.collection(`orgs/${org}/lojas/${lojaBase}/ferias`).where('colaboradorId', '==', colaboradorId))).docs.map(d => d.data() as Ferias);
    if (ferias.some(f => f.inicio <= dia && dia <= f.fim)) throw indisponivel();
    const daLoja = config.data() as ConfigLoja | undefined;
    const naSemana = daLoja && await configNaSemana(ctx, tx, org, lojaDestino, inicioDaSemana(dia), daLoja);
    const turno = naSemana?.turnos.find(t => t.id === turnoId);
    if (!turno) throw erro('not-found', 'Turno não encontrado na loja.');
    if (!naSemana?.setores.some(x => x.id === setor)) throw erro('not-found', 'Setor não encontrado na loja.');
    const ref = ctx.db.collection(`orgs/${org}/coberturas`).doc();
    const cobertura: Omit<Cobertura, 'pedidaEm'> = {
      colaboradorId, lojaBase, lojaDestino, dia, turnoId, setor, status: 'pedida', pedidaPor: ctx.uid,
      nome: String(colab.get('nome')), funcao: String(colab.get('funcao') ?? ''), nomeLojaBase: dadosDaBase.nome, nomeLojaDestino: dadosDoDestino.nome, turno: turnoVisivel(turno),
    };
    tx.set(ref, { ...cobertura, pedidaEm: FieldValue.serverTimestamp() });
    registrar(ctx.db, tx, org, { quem: ctx.uid, oQue: `pediu cobertura de ${String(colab.get('nome'))} em ${dia}`, lojaId: lojaDestino, detalhes: { lojaBase, colaboradorId } });
    return { id: ref.id };
  });
}

/**
 * Quem das outras lojas do grupo pode ser chamado para cobrir um dia na loja de destino (achado 1.1). Só nome, função
 * e como a pessoa está no dia na loja dela; quem está desligado, de férias ou ausente no dia não aparece. Lojas
 * suspensas ou canceladas também não, porque o pedido seria recusado. Nada de cadastro, documentos ou semana inteira.
 */
export async function disponiveisParaCobrir(ctx: Contexto, dados: { org?: unknown; lojaDestino?: unknown; dia?: unknown }): Promise<{ lojas: LojaParaCobrir[] }> {
  const org = exigirTexto(dados.org, 'a empresa', 60);
  const lojaDestino = exigirTexto(dados.lojaDestino, 'a loja que precisa de cobertura', 60);
  const dia = exigirData(dados.dia, 'O dia');
  if (dia < hojeNoFuso(ctx.agora)) throw erro('invalid-argument', 'Não dá para pedir cobertura para um dia que já passou.');
  await exigirPapel(ctx, org, ['dono', 'supervisor', 'gerente'], lojaDestino);
  const empresa = (await ctx.db.doc(`orgs/${org}`).get()).data() as Empresa | undefined;
  if (empresa?.modoEquipe !== 'compartilhada') return { lojas: [] };
  const grupos = await ctx.db.collection(`orgs/${org}/grupos`).where('lojas', 'array-contains', lojaDestino).get();
  const vizinhas = [...new Set(grupos.docs.flatMap(g => g.get('lojas') as string[]))].filter(id => id !== lojaDestino).sort();
  const segunda = inicioDaSemana(dia);
  const d = Math.round((Date.parse(dia) - Date.parse(segunda)) / 86400000);
  const lojas = await Promise.all(vizinhas.map(async (id): Promise<LojaParaCobrir | undefined> => {
    const caminho = `orgs/${org}/lojas/${id}`;
    const [loja, config, colabs, ferias, linhas, retratos] = await Promise.all([
      ctx.db.doc(caminho).get(),
      ctx.db.doc(`${caminho}/config/atual`).get(),
      ctx.db.collection(`${caminho}/colaboradores`).where('ativo', '==', true).get(),
      ctx.db.collection(`${caminho}/ferias`).where('fim', '>=', dia).get(),
      lerLinhas(ctx.db, ctx.db, org, id, segunda),
      lerRetratos(ctx.db, ctx.db, org, id, [segunda]),
    ]);
    const daLoja = loja.data() as Loja | undefined;
    if (!daLoja || !['teste', 'ativa'].includes(daLoja.assinatura.status)) return undefined;
    const cfg = config.data() as ConfigLoja | undefined;
    const retrato = retratos.get(segunda);
    const turnos = [...(retrato?.turnos ?? []), ...(retrato?.turnosArquivados ?? []), ...(cfg?.turnos ?? []), ...(cfg?.turnosArquivados ?? [])];
    const deFerias = new Set(ferias.docs.map(f => f.data() as Ferias).filter(f => f.inicio <= dia).map(f => f.colaboradorId));
    const pessoas = colabs.docs.filter(c => !deFerias.has(c.id)).flatMap(c => {
      const cel = linhas[c.id]?.[d];
      if (cel?.tipo === 'AUSENCIA') return [];
      const t = cel?.tipo === 'TURNO' ? turnos.find(x => x.id === cel.turnoId) : undefined;
      const noDia = !cel ? 'Sem escala neste dia' : cel.tipo === 'FOLGA' ? 'De folga neste dia'
        : t ? `Trabalha das ${t.inicio} às ${t.fim} na loja dela` : 'Trabalha neste dia na loja dela';
      return [{ colaboradorId: c.id, nome: String(c.get('nome') ?? ''), funcao: String(c.get('funcao') ?? ''), noDia }];
    }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    return { id, nome: daLoja.nome, pessoas };
  }));
  return { lojas: lojas.filter((l): l is LojaParaCobrir => !!l) };
}

/** Problemas que bloqueiam e que só aparecem com a cobertura (os que já existiam não contam). */
function novosBloqueios(sem: EntradaMotor, com: EntradaMotor, colaboradorId: string): Problema[] {
  const antes = validarSemana(sem).problemas.filter(p => p.colaboradorId === colaboradorId);
  return validarSemana(com).problemas.filter(p => p.colaboradorId === colaboradorId && p.gravidade === 'bloqueia'
    && !antes.some(b => b.chave === p.chave && b.tamanho >= p.tamanho));
}

const comExterna = (e: EntradaMotor, id: string, j: JornadaExterna): EntradaMotor =>
  ({ ...e, horasExternas: { ...e.horasExternas, [id]: [...(e.horasExternas[id] ?? []), j] } });

/** A semana da pessoa na loja de destino: só o dia coberto, com os turnos da loja base como horas externas. */
function entradaNoDestino(destino: DadosDaLoja, lojaDestino: string, base: EntradaMotor, colaboradorId: string, dia: string, turnoId: string, comCobertura: boolean): EntradaMotor {
  const semana = base.segunda;
  const pessoa = base.colaboradores.find(c => c.id === colaboradorId);
  if (!pessoa) throw erro('not-found', 'Pessoa não encontrada na loja dela.');
  // Semana publicada da loja base: vale o horário que ela tinha ao publicar.
  const turnoBase = (s: string, id: string) => [...(base.turnosCongelados?.[s] ?? []), ...base.loja.turnos, ...(base.loja.turnosArquivados ?? [])].find(t => t.id === id);
  // Turnos na loja base viram horas externas, semana a semana, para o motor da loja de destino.
  const externas: JornadaExterna[] = [...(base.horasExternas[colaboradorId] ?? []).filter(j => j.lojaId !== lojaDestino)];
  const linhas = [base.semanaAnterior, base.semana, base.semanaSeguinte];
  linhas.forEach((l, i) => (l[colaboradorId] ?? []).forEach((c, d) => {
    // Em volta de 27/12/2026, dia que nenhuma semana gravada cobre vem nulo.
    const t = (c as Celula | null)?.tipo === 'TURNO' ? turnoBase(somarDias(semana, 7 * (i - 1)), c.turnoId) : undefined;
    if (t) externas.push({ data: somarDias(semana, 7 * (i - 1) + d), inicio: t.inicio, fim: t.fim, pausaMin: t.pausaMin, lojaId: base.loja.id });
  }));
  const diaIdx = Math.round((Date.parse(dia) - Date.parse(semana)) / 86400000);
  const dias: Celula[] = Array.from({ length: 7 }, (_, d) => (comCobertura && d === diaIdx ? { tipo: 'TURNO', turnoId } : { tipo: 'FOLGA', turnoId: '' }));
  const vazia = { [colaboradorId]: Array.from({ length: 7 }, (): Celula => ({ tipo: 'FOLGA', turnoId: '' })) };
  return {
    segunda: semana,
    hoje: base.hoje,
    pacotes: destino.pacotes,
    loja: {
      id: lojaDestino, cidadeId: destino.loja.cidadeId, segmento: destino.loja.segmento, dias: destino.config.dias, turnos: destino.config.turnos,
      modo: destino.config.modo, setores: destino.config.setores, anteciparFase40h: !!destino.config.anteciparFase40h,
    },
    feriados: destino.config.feriados ?? [],
    colaboradores: [{ ...pessoa, setorId: destino.config.setores[0]?.id ?? '', turnoPadraoId: turnoId }],
    semanaAnterior: vazia, semana: { [colaboradorId]: dias }, semanaSeguinte: vazia,
    horasExternas: { [colaboradorId]: externas },
  };
}

/** Aprova (rodando o motor nas duas lojas) ou recusa uma cobertura pedida. */
export async function aprovarCobertura(ctx: Contexto, dados: { org?: unknown; id?: unknown; aprovar?: unknown; motivo?: unknown }) {
  const org = exigirTexto(dados.org, 'a empresa', 60);
  const id = exigirTexto(dados.id, 'a cobertura', 60);
  const aprovar = dados.aprovar !== false;
  return ctx.db.runTransaction(async tx => {
    const membro = await exigirPapel(ctx, org, ['dono', 'supervisor'], undefined, tx);
    await exigirCompartilhada(ctx, org, tx);
    const ref = ctx.db.doc(`orgs/${org}/coberturas/${id}`);
    const c = (await tx.get(ref)).data() as Cobertura | undefined;
    if (!c) throw erro('not-found', 'Cobertura não encontrada.');
    if (c.status !== 'pedida') throw erro('failed-precondition', 'Esta cobertura já foi respondida.');
    if (!acessaLoja(membro, c.lojaBase) || !acessaLoja(membro, c.lojaDestino)) {
      throw erro('permission-denied', 'Para aprovar, você precisa ter acesso às duas lojas.');
    }
    // O grupo pode ter mudado depois do pedido: aprovar confere de novo (achado 2.5). Recusar continua livre.
    const grupos = aprovar ? await tx.get(ctx.db.collection(`orgs/${org}/grupos`).where('lojas', 'array-contains', c.lojaDestino)) : undefined;
    if (grupos && !grupos.docs.some(g => (g.get('lojas') as string[]).includes(c.lojaBase))) {
      throw erro('failed-precondition', 'As duas lojas não estão mais no mesmo grupo. Recuse ou cancele o pedido.');
    }
    if (!aprovar) {
      const pessoa = await tx.get(ctx.db.doc(`orgs/${org}/lojas/${c.lojaBase}/colaboradores/${c.colaboradorId}`));
      tx.update(ref, { status: 'recusada', aprovadaPor: ctx.uid, aprovadaEm: FieldValue.serverTimestamp(), ...(typeof dados.motivo === 'string' ? { motivo: dados.motivo.slice(0, 500) } : {}) });
      registrar(ctx.db, tx, org, { quem: ctx.uid, oQue: `recusou a cobertura de ${String(pessoa.get('nome') ?? 'pessoa removida')} em ${c.dia}`, lojaId: c.lojaDestino, detalhes: { cobertura: id } });
      return { status: 'recusada' as const };
    }

    const [lojaBase] = await Promise.all([lojaGravavel(ctx, org, c.lojaBase, tx), lojaGravavel(ctx, org, c.lojaDestino, tx)]);
    const semana = inicioDaSemana(c.dia);
    const hoje = hojeNoFuso(ctx.agora, lojaBase.fuso);
    const jornadaRef = ctx.db.doc(`orgs/${org}/jornadas/${idDaJornada(c.lojaBase, c.colaboradorId, semana)}`);
    const [{ entrada: base }, destino, jornadaSnap] = await Promise.all([
      montarEntrada(ctx.db, tx, org, c.lojaBase, semana, hoje),
      lerDadosDaLoja(ctx.db, tx, org, c.lojaDestino),
      tx.get(jornadaRef),
    ]);
    destino.config = await configNaSemana(ctx, tx, org, c.lojaDestino, semana, destino.config);
    if ((base.ferias?.[c.colaboradorId] ?? []).some(f => f.inicio <= c.dia && c.dia <= f.fim)) throw erro('failed-precondition', DE_FERIAS);
    const turno = destino.config.turnos.find(t => t.id === c.turnoId);
    if (!turno) throw erro('not-found', 'O turno pedido não existe mais na loja.');
    const nova: JornadaExterna = { data: c.dia, lojaId: c.lojaDestino, inicio: turno.inicio, fim: turno.fim, pausaMin: turno.pausaMin };

    // A regra é da pessoa: confere a semana dela na loja base (com a cobertura como hora externa)
    // e na loja de destino (com os turnos da base como horas externas).
    const problemas = [
      ...novosBloqueios(base, comExterna(base, c.colaboradorId, nova), c.colaboradorId),
      ...novosBloqueios(
        entradaNoDestino(destino, c.lojaDestino, base, c.colaboradorId, c.dia, c.turnoId, false),
        entradaNoDestino(destino, c.lojaDestino, base, c.colaboradorId, c.dia, c.turnoId, true),
        c.colaboradorId),
    ];
    const unicos = [...new Map(problemas.map(p => [p.mensagem, p])).values()];
    if (unicos.length) {
      throw erro('failed-precondition', 'Esta cobertura deixaria a pessoa fora da regra.', { problemas: unicos.map(p => ({ regra: p.regra, dia: p.dia, mensagem: p.mensagem })) });
    }

    const atual = jornadaSnap.data() as Jornada | undefined;
    // Com a loja na chave, a jornada lida é sempre da mesma pessoa. Se não for, o documento está torto:
    // recusar em vez de juntar as horas de duas pessoas (achado 1.2).
    if (atual && (atual.lojaBase !== c.lojaBase || atual.colaboradorId !== c.colaboradorId)) {
      throw erro('failed-precondition', 'As horas desta pessoa em outras lojas estão guardadas de um jeito que não confere. Peça ajuda ao suporte (suporteescalafacil5x2@gmail.com) antes de aprovar.');
    }
    const minutos = { ...(atual?.minutosPorLoja ?? {}) };
    minutos[c.lojaDestino] = (minutos[c.lojaDestino] ?? 0) + minutosLiquidos(nova);
    tx.set(jornadaRef, {
      colaboradorId: c.colaboradorId, lojaBase: c.lojaBase, semana,
      minutosPorLoja: minutos, dias: [...(atual?.dias ?? []), nova], atualizadoEm: FieldValue.serverTimestamp(),
    });
    tx.update(ref, { status: 'aprovada', turno: turnoVisivel(turno), aprovadaPor: ctx.uid, aprovadaEm: FieldValue.serverTimestamp() });
    registrar(ctx.db, tx, org, { quem: ctx.uid, oQue: `aprovou a cobertura de ${base.colaboradores.find(p => p.id === c.colaboradorId)?.nome ?? 'pessoa removida'} em ${c.dia}`, lojaId: c.lojaDestino, detalhes: { lojaBase: c.lojaBase, colaboradorId: c.colaboradorId } });
    return { status: 'aprovada' as const };
  });
}

/**
 * Cancela uma cobertura pedida ou aprovada, com motivo. Quem pode: o pedido sem resposta, quem gere a
 * loja que pediu; a aprovada, só quem poderia aprovar (dono, ou supervisor com as duas lojas).
 * A aprovada sai das horas da pessoa. As duas lojas são avisadas: cada uma tem o seu registro na
 * Auditoria, e a tela Escala das duas mostra o aviso enquanto o dia não passar.
 * Devolve as lojas cuja semana já está publicada: elas não mudam sozinhas.
 */
export async function cancelarCobertura(ctx: Contexto, dados: { org?: unknown; id?: unknown; motivo?: unknown }): Promise<{ status: 'cancelada'; publicadas: string[] }> {
  const org = exigirTexto(dados.org, 'a empresa', 60);
  const id = exigirTexto(dados.id, 'a cobertura', 60);
  const motivo = exigirTexto(dados.motivo, 'o motivo', 500);
  return ctx.db.runTransaction(async tx => {
    const membro = await exigirPapel(ctx, org, ['dono', 'supervisor', 'gerente'], undefined, tx);
    const ref = ctx.db.doc(`orgs/${org}/coberturas/${id}`);
    const c = (await tx.get(ref)).data() as Cobertura | undefined;
    if (!c) throw erro('not-found', 'Cobertura não encontrada.');
    if (!acessaLoja(membro, c.lojaBase) && !acessaLoja(membro, c.lojaDestino)) throw erro('permission-denied', 'Você não tem acesso a esta cobertura.');
    if (c.status !== 'pedida' && c.status !== 'aprovada') throw erro('failed-precondition', 'Esta cobertura já foi recusada ou cancelada.');
    const aprovada = c.status === 'aprovada';
    if (aprovada && (membro.papel === 'gerente' || !acessaLoja(membro, c.lojaBase) || !acessaLoja(membro, c.lojaDestino))) {
      throw erro('permission-denied', 'Cobertura aprovada só é cancelada pelo dono ou por um supervisor das duas lojas.');
    }
    if (!aprovada && !acessaLoja(membro, c.lojaDestino)) throw erro('permission-denied', 'O pedido só é cancelado pela loja que pediu.');
    const meus = turnosDoGerente(membro, c.lojaDestino);
    if (meus && !meus.includes(c.turnoId)) throw erro('permission-denied', DE_OUTRO_TURNO);
    const [base, destino] = await Promise.all([lojaGravavel(ctx, org, c.lojaBase, tx), lojaGravavel(ctx, org, c.lojaDestino, tx)]);
    const hoje = hojeNoFuso(ctx.agora, destino.fuso);
    if (aprovada && (c.dia < hoje || (c.dia === hoje && !!c.turno && c.turno.inicio <= horaNoFuso(ctx.agora, destino.fuso)))) {
      throw erro('failed-precondition', 'O turno desta cobertura já começou ou já passou: as horas trabalhadas ficam registradas.');
    }

    const semana = inicioDaSemana(c.dia);
    const semanas = await Promise.all([c.lojaBase, c.lojaDestino].map(l => tx.get(ctx.db.doc(`orgs/${org}/lojas/${l}/semanas/${semana}`))));
    await desfazerCobertura(ctx.db, tx, org, id, c, motivo, ctx.uid ?? '');
    const publicadas = [base, destino].filter((_, i) => aprovada && (semanas[i]?.data() as Semana | undefined)?.status === 'publicada').map(l => l.nome);
    return { status: 'cancelada' as const, publicadas };
  });
}

/**
 * Cancela a cobertura dentro da transação: tira o dia dela da jornada da pessoa (se aprovada), marca
 * "cancelada" com o motivo e registra nas duas lojas. Lê a jornada antes de gravar qualquer coisa.
 */
async function desfazerCobertura(db: Firestore, tx: Transaction, org: string, id: string, c: Cobertura, motivo: string, quem: string): Promise<void> {
  const aprovada = c.status === 'aprovada';
  const jornadaRef = db.doc(`orgs/${org}/jornadas/${idDaJornada(c.lojaBase, c.colaboradorId, inicioDaSemana(c.dia))}`);
  const jornada = (await tx.get(jornadaRef)).data() as Jornada | undefined;
  const daPessoa = jornada?.lojaBase === c.lojaBase && jornada.colaboradorId === c.colaboradorId ? jornada : undefined;
  const doDia = daPessoa?.dias.find(x => x.data === c.dia && x.lojaId === c.lojaDestino);
  if (aprovada && daPessoa && doDia) {
    const dias = daPessoa.dias.filter(x => x !== doDia);
    const { [c.lojaDestino]: antes = 0, ...outras } = daPessoa.minutosPorLoja;
    const restam = antes - minutosLiquidos(doDia);
    if (dias.length) tx.update(jornadaRef, { dias, minutosPorLoja: { ...outras, ...(restam > 0 ? { [c.lojaDestino]: restam } : {}) }, atualizadoEm: FieldValue.serverTimestamp() });
    else tx.delete(jornadaRef);
  }
  tx.update(db.doc(`orgs/${org}/coberturas/${id}`), { status: 'cancelada', motivo, canceladaPor: quem, canceladaEm: FieldValue.serverTimestamp() });
  const oQue = `cancelou ${aprovada ? 'a cobertura' : 'o pedido de cobertura'} de ${c.nome ?? 'pessoa de outra loja'} em ${c.dia}: ${motivo}`;
  for (const lojaId of [c.lojaBase, c.lojaDestino]) registrar(db, tx, org, { quem, oQue, lojaId, detalhes: { cobertura: id } });
}

/** Motivo gravado quando o sistema cancela as coberturas de quem foi desligado (achado 2.4). */
export const MOTIVO_DESLIGADA = 'A pessoa foi desligada da loja dela.';

/**
 * Gatilho do cadastro: quando a pessoa passa de ativa para desligada, cancela as coberturas dela (pedidas e
 * aprovadas) de hoje em diante, tira os dias da jornada e registra nas duas lojas (achado 2.4). Cobertura
 * aprovada cujo turno já começou fica: as horas trabalhadas ficam registradas. Devolve as que cancelou.
 */
export async function aoDesligarColaborador(db: Firestore, org: string, loja: string, colaboradorId: string,
  antes: { ativo?: unknown } | undefined, depois: { ativo?: unknown } | undefined, agora: Date): Promise<string[]> {
  if (antes?.ativo !== true || depois?.ativo !== false) return [];
  // Só igualdades: o Firestore junta os índices simples, sem índice composto novo.
  const snap = await db.collection(`orgs/${org}/coberturas`).where('lojaBase', '==', loja).where('colaboradorId', '==', colaboradorId).get();
  const canceladas: string[] = [];
  for (const d of snap.docs) {
    const cancelou = await db.runTransaction(async tx => {
      const c = (await tx.get(d.ref)).data() as Cobertura | undefined;
      if (!c || (c.status !== 'pedida' && c.status !== 'aprovada')) return false;
      const destino = (await tx.get(db.doc(`orgs/${org}/lojas/${c.lojaDestino}`))).data() as { fuso?: string } | undefined;
      const hoje = hojeNoFuso(agora, destino?.fuso);
      if (c.dia < hoje) return false;
      if (c.status === 'aprovada' && c.dia === hoje && !!c.turno && c.turno.inicio <= horaNoFuso(agora, destino?.fuso)) return false;
      await desfazerCobertura(db, tx, org, d.id, c, MOTIVO_DESLIGADA, 'sistema');
      return true;
    });
    if (cancelou) canceladas.push(d.id);
  }
  return canceladas;
}

/**
 * Para a tela validar a escala igual ao servidor no modo compartilhada: devolve, para as
 * pessoas desta loja, só o total de minutos por dia trabalhado em outras lojas, nas semanas
 * que o motor olha. Sem loja, horário, turno ou nome: quem vê a loja A não lê nada da B.
 * O descanso entre jornadas (que precisa do horário) só o servidor confere, ao publicar.
 */
export async function horasEmOutrasLojas(ctx: Contexto, dados: { org?: unknown; loja?: unknown; semana?: unknown }): Promise<{ semanas: HorasEmOutrasLojas }> {
  const org = exigirTexto(dados.org, 'a empresa', 60);
  const loja = exigirTexto(dados.loja, 'a loja', 60);
  const semana = exigirSemana(dados.semana);
  await exigirPapel(ctx, org, ['dono', 'supervisor', 'gerente', 'leitura'], loja);
  const empresa = (await ctx.db.doc(`orgs/${org}`).get()).data() as Empresa | undefined;
  if (empresa?.modoEquipe !== 'compartilhada') return { semanas: {} };
  const datas = semanasParaLer(semana);
  const snap = await ctx.db.collection(`orgs/${org}/jornadas`).where('lojaBase', '==', loja).where('semana', 'in', datas).get();
  const semanas: HorasEmOutrasLojas = {};
  for (const j of snap.docs.map(d => d.data() as Jornada)) {
    const porDia = new Map<string, number>();
    j.dias.filter(x => x.lojaId !== loja).forEach(x => porDia.set(x.data, (porDia.get(x.data) ?? 0) + minutosLiquidos(x)));
    if (!porDia.size) continue;
    const dias = [...porDia].sort(([a], [b]) => a.localeCompare(b)).map(([data, minutos]) => ({ data, minutos }));
    (semanas[j.semana] ??= {})[j.colaboradorId] = { minutos: dias.reduce((s, x) => s + x.minutos, 0), dias };
  }
  return { semanas };
}
