// Estado interno de uma execução do motor: cópia das entradas, com as semanas num mapa por data.
// As funções de montagem mexem nesta cópia; quem chama recebe só o resultado.
import { escolherPacote, type PacoteRegras } from './pacote.js';
import { diaDaSemana, inicioDaSemana, somarDias } from './datas.js';
import { intervalo, minutosLiquidos } from './tempo.js';
import type {
  Celula, Colaborador, ConfigLoja, DiaFuncionamento, EntradaMotor, Feriado, HorasExternas, Linhas, ModoLoja, PeriodoDeFerias, QuemVem, Turno,
} from './tipos.js';

export type Contexto = {
  /**
   * Primeiro dia da semana em foco (o da entrada): domingo, ou segunda nas semanas antigas. No motor inteiro, `segunda` é
   * esse primeiro dia, e o dia da semana de cada posição sai da data (`diaDaSemana`), nunca da posição.
   */
  segunda: string;
  loja: ConfigLoja;
  colaboradores: Colaborador[];
  feriados: Feriado[];
  pacotes: PacoteRegras[];
  hoje: string;
  semanas: Map<string, Linhas>;
  externas: HorasExternas;
  quemVem: QuemVem[];
  congelados: Record<string, Turno[]>;
  ferias: Record<string, PeriodoDeFerias[]>;
};

// Os dados do motor são JSON puro: a cópia por JSON basta e roda em qualquer ambiente.
const copiar = <X>(x: X): X => JSON.parse(JSON.stringify(x)) as X;

export function criarContexto(e: EntradaMotor): Contexto {
  const semanas = new Map<string, Linhas>();
  const por = (offset: number, linhas: Linhas | undefined) => {
    if (linhas) semanas.set(somarDias(e.segunda, 7 * offset), copiar(linhas));
  };
  (e.maisSemanasAnteriores ?? []).forEach((l, i) => por(-2 - i, l));
  por(-1, e.semanaAnterior);
  por(0, e.semana);
  por(1, e.semanaSeguinte);
  (e.maisSemanasSeguintes ?? []).forEach((l, i) => por(2 + i, l));
  return {
    segunda: e.segunda,
    loja: copiar(e.loja),
    colaboradores: copiar(e.colaboradores),
    feriados: copiar(e.feriados),
    pacotes: copiar(e.pacotes),
    hoje: e.hoje,
    semanas,
    externas: copiar(e.horasExternas ?? {}),
    quemVem: copiar(e.quemVem ?? []),
    congelados: copiar(e.turnosCongelados ?? {}),
    ferias: copiar(e.ferias ?? {}),
  };
}

export const linhaDe = (ctx: Contexto, semana: string, colaboradorId: string): Celula[] | undefined =>
  ctx.semanas.get(semana)?.[colaboradorId];

/** Setor em que a pessoa conta no dia: o do dia, se é folguista escalado para um setor; senão, o do cadastro. */
export const setorNoDia = (c: Colaborador, cel: Celula | undefined): string => (c.folguista && cel?.setorId) || c.setorId;

export const semanaVazia = (): Celula[] => Array.from({ length: 7 }, () => ({ tipo: 'FOLGA', turnoId: '' }));

/** Pacote da semana (ver escolherPacote: semana da virada e antecipação). */
export const pacoteDaSemana = (ctx: Contexto, segunda: string): PacoteRegras =>
  escolherPacote(ctx.pacotes, segunda, { antecipar: !!ctx.loja.anteciparFase40h });
/** Pacote de hoje: para conferir turnos fora de uma semana (como são editados hoje). */
export const pacoteDeHoje = (ctx: Contexto): PacoteRegras => pacoteDaSemana(ctx, inicioDaSemana(ctx.hoje));

export type LojaNaData = { dias: DiaFuncionamento[]; turnos: Turno[]; modo: ModoLoja; cidadeId: string };

/** Como a loja era na data (horário, turnos e modo têm versões). */
export function lojaEm(ctx: Contexto, dataIso: string): LojaNaData {
  const antiga = ctx.loja.versoes?.find(v => dataIso < v.ate);
  const { dias, turnos, modo, cidadeId } = ctx.loja;
  return antiga ? { dias: antiga.dias, turnos: antiga.turnos, modo: antiga.modo, cidadeId } : { dias, turnos, modo, cidadeId };
}

export const lojaNoDia = (ctx: Contexto, segunda: string, d: number): LojaNaData => lojaEm(ctx, somarDias(segunda, d));
export const abreNo = (ctx: Contexto, segunda: string, d: number): boolean =>
  (lojaNoDia(ctx, segunda, d).dias[diaDaSemana(somarDias(segunda, d))] ?? { aberto: true }).aberto;

/** Turno pelo id: na versão da loja, na loja atual, nos arquivados; senão o primeiro da versão. */
export function turnoPorId(ctx: Contexto, loja: LojaNaData, turnoId: string): Turno | null {
  const igual = (t: Turno) => t.id === turnoId;
  return loja.turnos.find(igual)
    ?? ctx.loja.turnos.find(igual)
    ?? (ctx.loja.turnosArquivados ?? []).find(igual)
    ?? loja.turnos[0]
    ?? null;
}

/** Turno de uma semana: se ela está publicada, com o horário que valia ao publicar. */
export const turnoDaSemana = (ctx: Contexto, loja: LojaNaData, segunda: string, turnoId: string): Turno | null =>
  ctx.congelados[segunda]?.find(t => t.id === turnoId) ?? turnoPorId(ctx, loja, turnoId);

/** Feriado que vale para a loja na data. Mais de um: vale o mais forte (fechada > aberta contando > aberta normal). */
export function feriadoNaData(ctx: Contexto, loja: Pick<LojaNaData, 'cidadeId'>, dataIso: string): Feriado | null {
  const achados = ctx.feriados.filter(f => f.data === dataIso
    && (f.abrangencia === 'NACIONAL' || !f.cidadeId || f.cidadeId === loja.cidadeId));
  return (['CLOSED', 'OPEN_COMP', 'OPEN_NORMAL'] as const).map(r => achados.find(f => f.regra === r)).find(Boolean)
    ?? achados[0] ?? null;
}

/** Feriado que mexe na escala: loja fechada ou aberta contando como feriado. "Dia normal" não conta. */
export const contaComoFeriado = (f: Feriado | null): boolean => !!f && (f.regra === 'CLOSED' || f.regra === 'OPEN_COMP');

export function diaFechado(ctx: Contexto, segunda: string, d: number): boolean {
  return !abreNo(ctx, segunda, d) || feriadoNaData(ctx, ctx.loja, somarDias(segunda, d))?.regra === 'CLOSED';
}

/** Turnos dentro do horário da loja naquele dia (ex.: domingo mais curto não pede o turno da tarde). */
export function turnosNoDia(loja: LojaNaData, data: string): Turno[] {
  const dia = loja.dias[diaDaSemana(data)];
  if (!dia) return loja.turnos.slice(0, 1);
  const [abre, fecha] = intervalo(dia.inicio, dia.fim);
  const dentro = loja.turnos.filter(t => {
    const [a, b] = intervalo(t.inicio, t.fim);
    return a < fecha && b > abre;
  });
  return dentro.length ? dentro : loja.turnos.slice(0, 1);
}

/** Pessoas de outra loja que cobrem o setor no dia da semana em foco (num turno, se informado). */
export const vindosDeFora = (ctx: Contexto, setorId: string, d: number, turnoId = ''): number =>
  ctx.quemVem.filter(v => v.setorId === setorId && v.dia === d && (!turnoId || v.turnoId === turnoId)).length;

/** Jornadas da pessoa em outras lojas na data (modo compartilhada). */
export const externasNoDia = (ctx: Contexto, colaboradorId: string, dataIso: string) =>
  (ctx.externas[colaboradorId] ?? []).filter(j => j.data === dataIso);

export const minutosExternos = (ctx: Contexto, colaboradorId: string, dataIso: string): number =>
  externasNoDia(ctx, colaboradorId, dataIso).reduce((s, j) => s + (j.minutos ?? minutosLiquidos(j)), 0);

/** A pessoa tem jornada em outra loja no dia (modo compartilhada). */
export const temExterna = (ctx: Contexto, colaboradorId: string, segunda: string, d: number): boolean =>
  externasNoDia(ctx, colaboradorId, somarDias(segunda, d)).length > 0;

/** A pessoa trabalhou no dia: turno nesta loja ou jornada em outra. */
export function trabalhou(ctx: Contexto, colaboradorId: string, segunda: string, d: number, cel: Celula | undefined): boolean {
  return cel?.tipo === 'TURNO' || externasNoDia(ctx, colaboradorId, somarDias(segunda, d)).length > 0;
}

/** Intervalos (em minutos desde o primeiro dia da semana) das jornadas em outras lojas, de `de` a `ate` dias. */
export function intervalosExternos(ctx: Contexto, colaboradorId: string, segunda: string, de: number, ate: number) {
  const lista: { dia: number; inicio: number; fim: number }[] = [];
  for (let d = de; d <= ate; d++) {
    externasNoDia(ctx, colaboradorId, somarDias(segunda, d)).filter(j => j.inicio && j.fim).forEach(j => {
      const [a, b] = intervalo(j.inicio, j.fim);
      lista.push({ dia: d, inicio: d * 1440 + a, fim: d * 1440 + b });
    });
  }
  return lista;
}
