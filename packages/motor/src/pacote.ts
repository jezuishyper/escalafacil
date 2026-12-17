// Pacote de regras: os parâmetros da lei, com vigência. Os valores vêm da caixa Regras
// (scripts/sementes/regras.ts); aqui ficam só o formato e a escolha pela vigência.
import { somarDias } from './datas.js';

export type PacoteRegras = {
  id: string;
  versao: number;
  /** Primeiro dia em que vale (ISO). */
  inicio: string;
  /** Último dia em que vale (ISO), se houver. */
  fim?: string;
  limiteSemanalMin: number;
  limiteDiarioMin: number;
  divisorSalarioHora: number;
  folgasPorSemana: number;
  maxDiasSeguidos: number;
  /** Descanso mínimo entre jornadas, em minutos: sem folga, com 1 folga e com 2 folgas no meio. */
  descansoMin: { semFolga: number; umaFolga: number; duasFolgas: number };
  /** Domingos seguidos que a pessoa pode trabalhar. */
  domingosSeguidos: { homemComercio: number; homemServicos: number; mulher: number; naoInformado: number };
  /** Pausa (CLT, art. 71). */
  pausa: {
    /** Acima disto de trabalho, pausa mínima curta. */
    acimaDeMinCurta: number;
    pausaCurtaMin: number;
    /** Acima disto de trabalho, pausa mínima longa. */
    acimaDeMinLonga: number;
    pausaLongaMin: number;
    /** Pausa máxima sem acordo coletivo. */
    pausaMaximaMin: number;
  };
};

/** Mais restritivo primeiro: menor limite semanal, depois menor limite diário, depois a versão mais nova. */
const maisRestritivo = (a: PacoteRegras, b: PacoteRegras) =>
  a.limiteSemanalMin - b.limiteSemanalMin || a.limiteDiarioMin - b.limiteDiarioMin || b.versao - a.versao;

export type OpcoesPacote = {
  /** A loja escolheu adiantar a fase seguinte (ex.: 40h antes de 16/12/2027). */
  antecipar?: boolean;
};

/** Há pacote de regras para a semana? Semanas anteriores à 5x2 (antes de 16/12/2026) não têm: ficam só para consulta. */
export const temPacote = (pacotes: readonly PacoteRegras[], segundaIso: string): boolean =>
  pacotes.some(p => p.inicio <= somarDias(segundaIso, 6) && (!p.fim || p.fim >= segundaIso));

/**
 * Pacote que vale para a semana (segunda a domingo).
 * - Semana inteira numa fase: o pacote dessa fase.
 * - Semana com dias em duas fases (ex.: 13 a 19/12/2027): o mais restritivo, na semana inteira,
 *   até o advogado confirmar outra leitura (ver docs/revisao-advogado.md).
 * - Loja que adiantou a fase: o mais restritivo entre o vigente e os que ainda vão começar.
 */
export function escolherPacote(pacotes: readonly PacoteRegras[], segundaIso: string, opcoes: OpcoesPacote = {}): PacoteRegras {
  const domingoIso = somarDias(segundaIso, 6);
  const tocaASemana = (p: PacoteRegras) => p.inicio <= domingoIso && (!p.fim || p.fim >= segundaIso);
  const vigentes = pacotes.filter(tocaASemana);
  if (!vigentes.length) throw new Error(`Nenhum pacote de regras vale para a semana de ${segundaIso}.`);
  const candidatos = opcoes.antecipar ? [...vigentes, ...pacotes.filter(p => p.inicio > domingoIso)] : vigentes;
  return [...candidatos].sort(maisRestritivo)[0] as PacoteRegras;
}
