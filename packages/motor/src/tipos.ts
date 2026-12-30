// Tipos de entrada e saída do motor de regras. Tudo que o motor precisa chega por aqui:
// ele não lê banco, tela nem relógio.
import type { PacoteRegras } from './pacote.js';

export type TipoCelula = 'TURNO' | 'FOLGA' | 'AUSENCIA';

/** Um dia da escala de uma pessoa. */
export type Celula = {
  tipo: TipoCelula;
  /** Turno do dia (vazio em folga e ausência). */
  turnoId: string;
  /** Mudança feita à mão pelo gestor: a montagem automática mantém quando pedido. */
  manual?: boolean;
  /** Ausência por férias marcadas por período: a montagem e a correção nunca mexem. */
  ferias?: boolean;
  /** Setor em que o folguista trabalha no dia (escalado para cobrir uma falta). Sem ele, vale o setor do cadastro. */
  setorId?: string;
};

/** Férias de uma pessoa, do primeiro ao último dia (os dois contam). */
export type PeriodoDeFerias = { inicio: string; fim: string };

/** Escala de uma semana: colaboradorId → 7 dias, do primeiro ao último da semana (domingo a sábado; nas de antes de 27/12/2026, segunda a domingo). */
export type Linhas = Record<string, Celula[]>;

export type Turno = {
  id: string;
  nome: string;
  codigo: string;
  inicio: string; // "HH:MM"
  fim: string; // "HH:MM"; menor ou igual ao início = termina no dia seguinte
  pausaMin: number;
  /**
   * Hora da saída para a pausa ("HH:MM"), opcional: a volta é a saída + `pausaMin`. Só para mostrar
   * (PDF, legendas, Equipe); as contas da lei usam só `pausaMin`.
   */
  pausaInicio?: string;
  /**
   * Setores que trabalham neste turno (ids). Sem o campo, todos. Só muda o mínimo contado "por turno":
   * o setor é cobrado só nos turnos liberados para ele. O mínimo por dia não olha isto.
   */
  setores?: string[];
  /** Turno de origem, quando este é uma versão nova de um turno já usado. */
  base?: string;
};

export type DiaFuncionamento = {
  /** 0 = segunda ... 6 = domingo. */
  dia: number;
  aberto: boolean;
  inicio: string;
  fim: string;
};

export type ModoLoja = 'unico' | 'turnos';
export type Segmento = 'comercio' | 'servicos';

/** Como a loja era até a data `ate` (exclusiva): para semanas passadas ficarem como foram trabalhadas. */
export type VersaoLoja = {
  ate: string;
  dias: DiaFuncionamento[];
  turnos: Turno[];
  modo: ModoLoja;
};

/** Dia da semana pela sigla, de segunda (`seg`, dia 0) a domingo (`dom`, dia 6). */
export type DiaSigla = 'seg' | 'ter' | 'qua' | 'qui' | 'sex' | 'sab' | 'dom';
export const SIGLAS_DOS_DIAS: readonly DiaSigla[] = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'];

export type Setor = {
  id: string;
  nome: string;
  /** Mínimo de pessoas (por dia ou por turno). Na montagem, zero vale 1. */
  minimo: number;
  modoMinimo: 'dia' | 'turno';
  /** Mínimo diferente em alguns dias da semana (ex.: { sab: 3, ter: 0 }). Dia sem valor usa `minimo`. */
  minimoPorDia?: Partial<Record<DiaSigla, number>>;
};

/** Data com mínimo próprio por setor (setor sem valor segue a regra normal). Não muda feriado nem horário. */
export type DataEspecial = { data: string; nome: string; minimos: Record<string, number> };

export type ConfigLoja = {
  id: string;
  cidadeId: string;
  segmento: Segmento;
  dias: DiaFuncionamento[];
  turnos: Turno[];
  modo: ModoLoja;
  setores: Setor[];
  /** Turnos excluídos que ainda aparecem em semanas registradas. */
  turnosArquivados?: Turno[];
  /** Versões anteriores do horário e dos turnos, em ordem. */
  versoes?: VersaoLoja[];
  /** Adiantar a fase seguinte da lei (ex.: 40h antes de 16/12/2027). Padrão: desligado. */
  anteciparFase40h?: boolean;
  /** Datas com mínimos próprios por setor. */
  datasEspeciais?: DataEspecial[];
};

export type RegraFeriado = 'CLOSED' | 'OPEN_COMP' | 'OPEN_NORMAL';

export type Feriado = {
  id: string;
  data: string;
  nome: string;
  abrangencia: 'NACIONAL' | 'ESTADUAL' | 'MUNICIPAL';
  /** Cidade do feriado municipal (vazio = vale para todas). */
  cidadeId?: string;
  /** CLOSED = loja fechada; OPEN_COMP = aberta, conta como feriado; OPEN_NORMAL = dia normal. */
  regra: RegraFeriado;
};

export type Sexo = 'M' | 'F' | '';

export type Colaborador = {
  id: string;
  nome: string;
  setorId: string;
  turnoPadraoId: string;
  /** Vazio = não informado: vale a regra mais protetora. */
  sexo: Sexo;
  /** Dias seguidos trabalhados antes do primeiro registro (informados à mão). */
  diasSeguidosAntes?: number;
  /** Domingos seguidos trabalhados antes do primeiro registro (informados à mão). */
  domingosSeguidosAntes?: number;
  /** Semana (segunda) a que os dois campos acima se referem. */
  semanaDoHistorico?: string;
  /**
   * Folguista: autônomo, contrato por dia. A montagem não o escala; vale para ele só o limite de horas
   * por dia (sem 5x2, limite semanal, folgas, domingo, dias seguidos nem descanso entre jornadas).
   */
  folguista?: boolean;
};

/** Jornada da pessoa em outra loja do grupo (modo `compartilhada`). */
export type JornadaExterna = {
  data: string;
  /** Vazio quando só o total é conhecido (no app, que não vê o horário das outras lojas). */
  inicio: string;
  fim: string;
  pausaMin: number;
  lojaId: string;
  /**
   * Minutos trabalhados no dia, quando o horário não vem (app). Conta para o limite semanal,
   * os dias seguidos e o domingo; o descanso entre jornadas só o servidor confere, com o horário.
   */
  minutos?: number;
};

/** colaboradorId → jornadas em outras lojas. Vazio no modo `independentes`. */
export type HorasExternas = Record<string, JornadaExterna[]>;

/** Uma pessoa de outra loja num dia da semana (0 a 6), no turno e no setor desta loja. */
export type QuemVem = { dia: number; turnoId: string; setorId: string };

export type EntradaMotor = {
  /** Primeiro dia da semana (ISO): o domingo; até 21/12/2026, a segunda-feira. */
  segunda: string;
  loja: ConfigLoja;
  /** Pacotes de regras: o motor escolhe o vigente em cada semana. */
  pacotes: PacoteRegras[];
  feriados: Feriado[];
  colaboradores: Colaborador[];
  semanaAnterior: Linhas;
  semana: Linhas;
  semanaSeguinte: Linhas;
  /** Semanas antes da anterior, da mais recente para a mais antiga (para domingos e dias seguidos). */
  maisSemanasAnteriores?: Linhas[];
  /** Semanas depois da seguinte, em ordem (para domingos seguidos). */
  maisSemanasSeguintes?: Linhas[];
  horasExternas: HorasExternas;
  /** Quem vem de outra loja cobrir nesta semana (aprovadas): conta no mínimo do setor. */
  quemVem?: QuemVem[];
  /** colaboradorId → períodos de férias, para a montagem. As linhas já vêm com os dias marcados. */
  ferias?: Record<string, PeriodoDeFerias[]>;
  /** Semanas publicadas (segunda → turnos que valiam ao publicar): o horário delas não muda mais. */
  turnosCongelados?: Record<string, Turno[]>;
  /** Data de hoje (ISO): dias antes dela não mudam. */
  hoje: string;
};

export type Gravidade = 'bloqueia' | 'alerta';

export type Problema = {
  regra: string;
  gravidade: Gravidade;
  colaboradorId: string;
  /** 0 a 6, ou null quando vale para a semana toda. */
  dia: number | null;
  mensagem: string;
  explicacao: string;
  baseLegal: string;
  sugestoes: string[];
  /** Identificador da ocorrência (regra + dia) e medida da gravidade, para comparar antes e depois. */
  chave: string;
  tamanho: number;
  /** O problema vem do horário cadastrado no turno: o conserto é em Loja, não na semana da pessoa. */
  doTurno: boolean;
};

export type ResumoColaborador = {
  minutosTrabalhados: number;
  diasTrabalhados: number;
  folgas: number;
  maxDiasSeguidos: number;
  /** Sem nenhum problema. */
  valido: boolean;
  /** Dentro da 5x2 (pode ter alerta do turno configurado). */
  valido5x2: boolean;
  avisos: string[];
};

export type ResumoSemana = {
  segunda: string;
  pacote: string;
  porColaborador: Record<string, ResumoColaborador>;
  bloqueios: number;
  alertas: number;
};

export type SaidaValidacao = { problemas: Problema[]; resumo: ResumoSemana };
