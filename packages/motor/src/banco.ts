// Ponte entre as caixas do banco (@escalafacil/tipos) e a entrada do motor.
// Usada pelo servidor (publicar, coberturas, resumo) e pelo app (Escaleto), para os dois
// verem exatamente os mesmos problemas. Pura: recebe os dados já lidos.
import type { Cobertura, Colaborador as ColaboradorDoBanco, ConfigLoja as ConfigDoBanco, DocRegras, Ferias, Loja, RetratoDaConfig } from '@escalafacil/tipos';
import { inicioDaSemana, semanaVizinha, somarDias } from './datas.js';
import { comFerias, diasDeFerias } from './ferias.js';
import { datasEspeciaisValidas } from './montagem.js';
import type { PacoteRegras } from './pacote.js';
import type { Celula, EntradaMotor, HorasExternas, Linhas, PeriodoDeFerias, Turno } from './tipos.js';

/** Semanas lidas para trás (domingos e dias seguidos) e para frente (sequência que continua). */
export const SEMANAS_ANTES = 8;
export const SEMANAS_DEPOIS = 3;

export type DadosDaLoja = {
  loja: Loja;
  config: ConfigDoBanco;
  colaboradores: Record<string, ColaboradorDoBanco>;
  pacotes: PacoteRegras[];
  ferias?: Pick<Ferias, 'colaboradorId' | 'inicio' | 'fim'>[];
  /** Coberturas que trazem gente de outra loja: só as aprovadas, com setor, contam no mínimo. */
  coberturas?: Pick<Cobertura, 'lojaDestino' | 'dia' | 'turnoId' | 'setor' | 'status'>[];
  /**
   * Primeira semana publicada da loja (a reaberta continua valendo): a contagem começa nela.
   * null = nenhuma foi publicada ainda. Sem o campo = não se sabe (sem internet): contam todas as semanas lidas.
   */
  primeiraPublicada?: string | null;
  /** Semanas lidas que já foram publicadas um dia, inclusive as reabertas (a equipe tem a versão publicada na mão). */
  jaPublicadas?: string[];
};

/**
 * A semana entra na conta das vizinhas (domingos, dias seguidos, descanso)? Só da primeira publicada em diante:
 * rascunho de antes dela é ensaio, e ninguém trabalhou nem folgou nele (Jezuis, 29/12/2026). Publicação feita quando a
 * semana começava na segunda (28/12/2026) vale para a semana de agora que tem essa data (27/12/2026).
 */
export const contaParaAsVizinhas = (semana: string, primeiraPublicada: string | null | undefined): boolean =>
  primeiraPublicada === undefined || (primeiraPublicada !== null && semana >= inicioDaSemana(primeiraPublicada));

/** As semanas (o primeiro dia de cada uma) que o motor precisa ler em volta desta, da mais antiga à mais nova. */
export function semanasParaLer(semana: string): string[] {
  return Array.from({ length: SEMANAS_ANTES + 1 + SEMANAS_DEPOIS }, (_, i) => semanaVizinha(semana, i - SEMANAS_ANTES));
}

/** Documento da caixa Regras → pacote do motor. */
export function paraPacote(r: DocRegras): PacoteRegras {
  const { conjunto: _conjunto, validadoPor: _validadoPor, ...pacote } = r;
  return pacote;
}

/**
 * O que guardar ao publicar a semana, para ela nunca mais depender da loja de hoje: a configuração
 * e os dias de férias (linhas já com as férias marcadas, como saem de paraEntrada).
 */
/**
 * A configuração que vale numa semana com retrato (publicada ou reaberta): a de hoje com o retrato por cima.
 * As datas especiais também ficam como foram guardadas: retrato sem o campo (publicado antes de a loja ter
 * datas especiais, ou antes da etapa 7.5) quer dizer nenhuma, e não as de hoje. Sem retrato, a de hoje.
 */
export function configComRetrato(config: ConfigDoBanco, retrato: RetratoDaConfig | undefined): ConfigDoBanco {
  if (!retrato) return config;
  const semDatas: ConfigDoBanco = { ...config };
  delete semDatas.datasEspeciais;
  return { ...semDatas, ...retrato };
}

export function retratoDaConfig(config: ConfigDoBanco, semana: string, linhas: Linhas): RetratoDaConfig {
  const usados = new Set(Object.values(linhas).flatMap(dias => dias.map(c => c.turnoId)));
  const ferias = Object.fromEntries(Object.entries(linhas)
    .map(([id, dias]) => [id, dias.flatMap((c, d) => (c.ferias ? [d] : []))] as const).filter(([, dias]) => dias.length));
  return {
    dias: config.dias,
    turnos: config.turnos,
    modo: config.modo,
    setores: config.setores,
    feriados: config.feriados ?? [],
    turnosArquivados: (config.turnosArquivados ?? []).filter(t => usados.has(t.id)),
    anteciparFase40h: !!config.anteciparFase40h,
    historico: (config.historico ?? []).filter(v => v.ate > semana),
    // Só as datas especiais da semana, em bom estado, e só se a loja tiver o campo como lista (sem ele, o retrato fica como antes).
    ...(Array.isArray(config.datasEspeciais) ? { datasEspeciais: datasEspeciaisValidas(config.datasEspeciais).filter(x => x.data >= semana && x.data <= somarDias(semana, 6)) } : {}),
    ferias,
  };
}

/**
 * Converte os dados do banco na entrada do motor. `retratos`: a configuração guardada em cada
 * semana publicada ou reaberta. Na semana com retrato vale o retrato; nas vizinhas, os turnos delas.
 * As férias só vêm do retrato na semana publicada (a reaberta usa as de agora).
 */
export function paraEntrada(
  dados: DadosDaLoja, lojaId: string, semana: string, hoje: string, semanas: Map<string, Linhas>, externas: HorasExternas,
  retratos: Map<string, RetratoDaConfig> = new Map(),
): EntradaMotor {
  const { loja, colaboradores, pacotes } = dados;
  const retrato = retratos.get(semana);
  const config = configComRetrato(dados.config, retrato);
  const ferias: Record<string, PeriodoDeFerias[]> = {};
  (dados.ferias ?? []).forEach(f => (ferias[f.colaboradorId] ??= []).push({ inicio: f.inicio, fim: f.fim }));
  // Na semana publicada valem as férias guardadas ao publicar; nas outras, as de agora.
  // Só a publicada guarda as férias no retrato (reabrir tira).
  const publicada = (s: string) => !!retratos.get(s)?.ferias;
  const doBanco = (n: number): Linhas => {
    const s = semanaVizinha(semana, n);
    if (n !== 0 && !contaParaAsVizinhas(s, dados.primeiraPublicada)) return {};
    // Rascunho que vem depois e nunca foi publicado não conta para esta semana: é ele que segue as de antes, e a
    // conferência dele olha para trás (áudio do cliente, 30/12/2026: rascunhos da frente travavam a semana em que se
    // mexia). A publicada e a reaberta mandam para trás: a equipe já recebeu. Só a semana já publicada não ganha
    // problema por causa da reaberta que vem depois, que ainda vai ser conferida ao publicar de novo.
    if (n > 0 && !publicada(s) && (publicada(semana) || !(retratos.has(s) || dados.jaPublicadas?.includes(s)))) return {};
    const guardadas = retratos.get(s)?.ferias;
    return Object.fromEntries(Object.entries(semanas.get(s) ?? {}).map(([id, dias]) =>
      [id, comFerias(dias, guardadas ? guardadas[id] ?? [] : diasDeFerias(ferias[id], s))]));
  };
  // O motor conta de 7 em 7 dias a partir da semana em foco. Em volta de 27/12/2026, quando a semana passou a começar no
  // domingo, as do banco não batem com essa conta: a vizinha é montada dia a dia, com o que estiver gravado em cada data.
  const inicioEm = (n: number) => somarDias(semana, 7 * n);
  const desencontrada = (n: number) => semanaVizinha(semana, n) !== inicioEm(n);
  const queTocam = (n: number) => [n + 1, n, n - 1].filter(i => i !== 0 && i >= -SEMANAS_ANTES && i <= SEMANAS_DEPOIS)
    .map(i => ({ i, s: semanaVizinha(semana, i) })).filter(({ s }) => s <= somarDias(inicioEm(n), 6) && somarDias(s, 6) >= inicioEm(n));
  const em = (n: number): Linhas => {
    if (!desencontrada(n)) return doBanco(n);
    const partes = queTocam(n).map(({ i, s }) => ({ s, linhas: doBanco(i) }));
    const cel = (id: string, data: string): Celula | null => {
      for (const { s, linhas } of partes) {
        const d = Array.from({ length: 7 }, (_, x) => somarDias(s, x)).indexOf(data);
        const achada = d >= 0 ? linhas[id]?.[d] : undefined;
        if (achada) return achada;
      }
      return null;
    };
    // Dia que nenhuma semana gravada cobre fica nulo: não é folga nem trabalho.
    return Object.fromEntries([...new Set(partes.flatMap(p => Object.keys(p.linhas)))]
      .map(id => [id, Array.from({ length: 7 }, (_, d) => cel(id, somarDias(inicioEm(n), d))) as Celula[]]));
  };
  // Vizinha montada dia a dia nunca é mexida pela correção: ela não é uma semana do banco. Por isso entra como congelada.
  const congeladas = Array.from({ length: SEMANAS_ANTES + 1 + SEMANAS_DEPOIS }, (_, i) => i - SEMANAS_ANTES).filter(desencontrada)
    .map(n => [inicioEm(n), queTocam(n).flatMap(({ s }) => { const r = retratos.get(s); return r ? [...r.turnos, ...r.turnosArquivados] : []; })] as [string, Turno[]]);
  return {
    segunda: semana,
    hoje,
    pacotes,
    loja: {
      id: lojaId,
      cidadeId: loja.cidadeId,
      segmento: loja.segmento,
      dias: config.dias,
      turnos: config.turnos,
      modo: config.modo,
      setores: config.setores,
      turnosArquivados: config.turnosArquivados ?? [],
      versoes: (config.historico ?? []).map(v => ({ ate: v.ate, dias: v.dias, turnos: v.turnos, modo: v.modo })),
      anteciparFase40h: !!config.anteciparFase40h,
      // Só as datas em bom estado (as regras do banco não conferem item por item).
      ...(datasEspeciaisValidas(config.datasEspeciais).length ? { datasEspeciais: datasEspeciaisValidas(config.datasEspeciais) } : {}),
    },
    // Os feriados da configuração já são os da loja, com a regra escolhida para cada um.
    feriados: (config.feriados ?? []).map(f => ({ id: f.id, data: f.data, nome: f.nome, abrangencia: f.abrangencia, regra: f.regra })),
    colaboradores: Object.entries(colaboradores).filter(([id, c]) => c.ativo || (retrato?.ferias && em(0)[id])).map(([id, c]) => ({
      id, nome: c.nome, setorId: c.setor, turnoPadraoId: c.turnoPadrao, sexo: c.sexo,
      ...(c.tipo === 'folguista' ? { folguista: true } : {}),
      ...(c.diasSeguidosAntes !== undefined ? { diasSeguidosAntes: c.diasSeguidosAntes } : {}),
      ...(c.domingosSeguidosAntes !== undefined ? { domingosSeguidosAntes: c.domingosSeguidosAntes } : {}),
      ...(c.semanaDoHistorico ? { semanaDoHistorico: c.semanaDoHistorico } : {}),
    })),
    semanaAnterior: em(-1),
    semana: em(0),
    semanaSeguinte: em(1),
    maisSemanasAnteriores: Array.from({ length: SEMANAS_ANTES - 1 }, (_, i) => em(-2 - i)),
    maisSemanasSeguintes: Array.from({ length: SEMANAS_DEPOIS - 1 }, (_, i) => em(2 + i)),
    horasExternas: externas,
    quemVem: (dados.coberturas ?? []).flatMap(c => {
      const dia = Array.from({ length: 7 }, (_, d) => somarDias(semana, d)).indexOf(c.dia);
      return c.status === 'aprovada' && c.lojaDestino === lojaId && c.setor && dia >= 0 ? [{ dia, turnoId: c.turnoId, setorId: c.setor }] : [];
    }),
    ferias,
    turnosCongelados: Object.fromEntries([...[...retratos].map(([s, r]) => [s, [...r.turnos, ...r.turnosArquivados]] as [string, Turno[]]), ...congeladas]),
  };
}
