// Caixa Regras: pacote "2026-12", validado por advogado trabalhista em 16/12/2026 (ver CLAUDE.md).
// Duas fases com vigência. A semana que tem dias nas duas fases usa a mais restritiva
// (decisão provisória, ver docs/revisao-advogado.md, item 5.1).
import type { DocRegras } from '../../packages/tipos/src/index.ts';

const comum = {
  conjunto: '2026-12',
  versao: 1,
  folgasPorSemana: 2,
  maxDiasSeguidos: 6,
  descansoMin: { semFolga: 660, umaFolga: 2100, duasFolgas: 3540 },
  domingosSeguidos: { homemComercio: 2, homemServicos: 3, mulher: 1, naoInformado: 1 },
  pausa: { acimaDeMinCurta: 240, pausaCurtaMin: 15, acimaDeMinLonga: 360, pausaLongaMin: 60, pausaMaximaMin: 120 },
  validadoPor: 'Advogado trabalhista, 16/12/2026',
};

export const REGRAS: DocRegras[] = [
  {
    ...comum,
    id: '2026-12-42h',
    inicio: '2026-12-16',
    fim: '2027-12-15',
    limiteSemanalMin: 42 * 60,
    limiteDiarioMin: 8 * 60 + 24,
    divisorSalarioHora: 210,
  },
  {
    ...comum,
    id: '2026-12-40h',
    inicio: '2027-12-16',
    limiteSemanalMin: 40 * 60,
    limiteDiarioMin: 8 * 60,
    divisorSalarioHora: 200,
  },
];
