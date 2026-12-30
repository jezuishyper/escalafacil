// Motor de regras do EscalaFácil: funções puras. Mesmas entradas, mesma saída.
// Recebe os dados de uma loja por vez e a data de hoje como parâmetro.
import { criarContexto, linhaDe, pacoteDaSemana, semanaVazia } from './contexto.js';
import { somarDias } from './datas.js';
import { corrigir, montar, turnoDoCadastro } from './montagem.js';
import type { PacoteRegras } from './pacote.js';
import { paraProblema } from './problemas.js';
import { ajustarTurnoNoContexto, alertasDoTurno, novasOcorrencias, validar } from './regras.js';
import type { Celula, EntradaMotor, Linhas, Problema, ResumoSemana, SaidaValidacao, Turno } from './tipos.js';

export * from './tipos.js';
export type { PacoteRegras } from './pacote.js';
export { escolherPacote, temPacote } from './pacote.js';
export { diaDaSemana, ehInicioDeSemana, inicioDaSemana, posicaoDoDomingo, PRIMEIRA_SEMANA_NO_DOMINGO, semanaVizinha, somarDias } from './datas.js';
export { cpfValido, digitosVerificadoresCpf, MENSAGEM_CPF_INVALIDO, normalizarCpf } from './cpf.js';
export { formatarHoras, horaDaPausa, minutosLiquidos, noDiaDaSemana, nomeCurtoDoDia, nomeDoDia, NOMES_DIAS, NOMES_DIAS_COMPLETOS, paraHorario, paraMinutos, trechosDoTurno } from './tempo.js';

function colaborador(entrada: EntradaMotor, id: string) {
  const c = entrada.colaboradores.find(x => x.id === id);
  if (!c) throw new Error(`Colaborador ${id} não está na loja.`);
  return c;
}

/** Confere a semana de todas as pessoas com escala nela. */
export function validarSemana(entrada: EntradaMotor): SaidaValidacao {
  const ctx = criarContexto(entrada);
  const pacote = pacoteDaSemana(ctx, entrada.segunda);
  const problemas: Problema[] = [];
  const resumo: ResumoSemana = { segunda: entrada.segunda, pacote: pacote.id, porColaborador: {}, bloqueios: 0, alertas: 0 };
  for (const c of ctx.colaboradores) {
    const linha = linhaDe(ctx, entrada.segunda, c.id);
    if (!linha) continue;
    const v = validar(ctx, c, linha, entrada.segunda);
    v.ocorrencias.forEach(o => problemas.push(paraProblema(o, c.id, pacote)));
    resumo.porColaborador[c.id] = {
      minutosTrabalhados: v.minutos,
      diasTrabalhados: v.diasTrabalhados,
      folgas: v.folgas,
      maxDiasSeguidos: v.maxSeguidos,
      valido: v.valido,
      valido5x2: v.valido5x2,
      avisos: v.avisos,
    };
  }
  resumo.bloqueios = problemas.filter(p => p.gravidade === 'bloqueia').length;
  resumo.alertas = problemas.filter(p => p.gravidade === 'alerta').length;
  return { problemas, resumo };
}

export type OpcoesMontagem = {
  /** Manter mudanças feitas à mão e ausências. Padrão: não. */
  manterManual?: boolean;
  /** Montar só estas pessoas. Padrão: todas. */
  colaboradores?: string[];
};

/** Monta a semana automaticamente. Dias que já passaram ficam como estão. */
export function montarSemana(entrada: EntradaMotor, opcoes: OpcoesMontagem = {}): Linhas {
  const ctx = criarContexto(entrada);
  const pessoas = opcoes.colaboradores
    ? ctx.colaboradores.filter(c => opcoes.colaboradores?.includes(c.id))
    : ctx.colaboradores;
  montar(ctx, entrada.segunda, pessoas, opcoes.manterManual ?? false);
  return ctx.semanas.get(entrada.segunda) ?? {};
}

/**
 * Pessoas da equipe fixa cujo turno do cadastro não está entre os turnos da loja (na semana com retrato,
 * os da semana): a montagem e a correção não as escalam, e a tela avisa para escolher o turno na Equipe.
 */
export function semTurnoDoCadastro(entrada: EntradaMotor): string[] {
  return entrada.colaboradores.filter(c => !c.folguista && !turnoDoCadastro(entrada.loja, c)).map(c => c.id);
}

export type Correcao = {
  corrigiu: boolean;
  semana: Celula[];
  /** Presente quando a correção também mudou a semana seguinte. */
  semanaSeguinte?: Celula[];
};

/** Refaz a semana de uma pessoa até ficar dentro da regra, mexendo no mínimo possível. */
export function sugerirCorrecao(entrada: EntradaMotor, colaboradorId: string): Correcao {
  const ctx = criarContexto(entrada);
  const c = colaborador(entrada, colaboradorId);
  if (!linhaDe(ctx, entrada.segunda, c.id)) (ctx.semanas.get(entrada.segunda) ?? {})[c.id] = semanaVazia();
  const seguinteAntes = JSON.stringify(entrada.semanaSeguinte?.[c.id] ?? null);
  const corrigiu = corrigir(ctx, c, entrada.segunda);
  const semana = linhaDe(ctx, entrada.segunda, c.id) ?? semanaVazia();
  const seguinte = linhaDe(ctx, somarDias(entrada.segunda, 7), c.id);
  const mudouSeguinte = seguinte && JSON.stringify(seguinte) !== seguinteAntes;
  return { corrigiu, semana, ...(mudouSeguinte ? { semanaSeguinte: seguinte } : {}) };
}

/** Mostra o que uma mudança na semana de uma pessoa cria de problema novo, sem gravar nada. */
export function simular(entrada: EntradaMotor, colaboradorId: string, candidata: Celula[]): { problemasNovos: Problema[]; problemas: Problema[] } {
  const ctx = criarContexto(entrada);
  const c = colaborador(entrada, colaboradorId);
  const atual = linhaDe(ctx, entrada.segunda, c.id) ?? semanaVazia();
  const pacote = pacoteDaSemana(ctx, entrada.segunda);
  return {
    problemasNovos: novasOcorrencias(ctx, c, atual, candidata, entrada.segunda).map(o => paraProblema(o, c.id, pacote)),
    problemas: validar(ctx, c, candidata, entrada.segunda).ocorrencias.map(o => paraProblema(o, c.id, pacote)),
  };
}

/** Alertas do turno (limite diário e pausas) pelo pacote informado. */
export function conferirTurno(turno: Turno, pacote: PacoteRegras): Problema[] {
  return alertasDoTurno(turno, pacote).map(o => paraProblema(o, '', pacote));
}

/** Deixa o turno no limite da lei vigente hoje. Devolve uma cópia. */
export function ajustarTurno(turno: Turno, pacotes: PacoteRegras[], hoje: string): { turno: Turno; mudou: boolean } {
  const ctx = criarContexto({
    segunda: hoje, hoje, pacotes, loja: { id: '', cidadeId: '', segmento: 'comercio', dias: [], turnos: [], modo: 'unico', setores: [] },
    feriados: [], colaboradores: [], semanaAnterior: {}, semana: {}, semanaSeguinte: {}, horasExternas: {},
  });
  return ajustarTurnoNoContexto(ctx, turno);
}

export { configComRetrato, contaParaAsVizinhas, paraEntrada, paraPacote, retratoDaConfig, semanasParaLer, SEMANAS_ANTES, SEMANAS_DEPOIS, type DadosDaLoja } from './banco.js';
export { comFerias, diasDeFerias } from './ferias.js';
export { contasDoMes, type ContaDoMes } from './mes.js';
export { diasDaSemana, faltasDaSemana, type DiaDaLoja, type Falta } from './visao.js';
export { dataEspecialNoDia, datasEspeciaisValidas, minimoDoDia, minimoProprioDoDia, minimoValido, MINIMO_MAXIMO, setoresDoTurno, turnoAtendeSetor, turnoDoCadastro } from './montagem.js';
