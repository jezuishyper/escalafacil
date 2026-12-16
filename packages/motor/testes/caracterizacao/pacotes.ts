// Pacotes de regras usados nos testes: os mesmos números da tabela do CLAUDE.md
// (e do legado). Os pacotes de verdade vêm da caixa Regras (scripts/sementes/regras.ts).
import type { PacoteRegras } from '../../src/pacote.js';

const comum = {
  folgasPorSemana: 2,
  maxDiasSeguidos: 6,
  descansoMin: { semFolga: 660, umaFolga: 2100, duasFolgas: 3540 },
  domingosSeguidos: { homemComercio: 2, homemServicos: 3, mulher: 1, naoInformado: 1 },
  pausa: { acimaDeMinCurta: 240, pausaCurtaMin: 15, acimaDeMinLonga: 360, pausaLongaMin: 60, pausaMaximaMin: 120 },
};

/** Fase de 42h. Nos testes começa em 2000 porque o legado usava a fase 1 para qualquer semana anterior. */
export const PACOTE_FASE1: PacoteRegras = {
  id: 'phase1', versao: 1, inicio: '2000-01-01', fim: '2027-12-15',
  limiteSemanalMin: 2520, limiteDiarioMin: 504, divisorSalarioHora: 210, ...comum,
};

/** Fase de 40h: vale para a semana que contém 16/12/2027 em diante. */
export const PACOTE_FASE2: PacoteRegras = {
  id: 'phase2', versao: 1, inicio: '2027-12-16',
  limiteSemanalMin: 2400, limiteDiarioMin: 480, divisorSalarioHora: 200, ...comum,
};
