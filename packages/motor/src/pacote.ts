// Pacote de regras: os parâmetros da lei, com vigência. Os valores vêm da caixa Regras
// (scripts/sementes/regras.ts); aqui ficam só o formato e a escolha pela vigência.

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

/**
 * Pacote que vale para a semana: o de início mais recente que já começou até o domingo dela
 * (a semana que contém a data de início já usa o pacote novo).
 */
export function escolherPacote(pacotes: readonly PacoteRegras[], domingoIso: string): PacoteRegras {
  const validos = pacotes.filter(p => p.inicio <= domingoIso && (!p.fim || p.fim >= domingoIso));
  const escolhido = [...validos].sort((a, b) => (a.inicio < b.inicio ? 1 : a.inicio > b.inicio ? -1 : b.versao - a.versao))[0];
  if (!escolhido) throw new Error(`Nenhum pacote de regras vale para a semana que termina em ${domingoIso}.`);
  return escolhido;
}
