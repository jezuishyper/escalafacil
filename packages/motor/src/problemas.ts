// Transforma as ocorrências das regras em problemas para a tela e para o Escaleto.
import type { PacoteRegras } from './pacote.js';
import type { Ocorrencia } from './regras.js';
import { formatarHoras } from './tempo.js';
import type { Problema } from './tipos.js';

/** A explicação que tem número sai do pacote de regras da semana, como o título (achado 4.4). */
type Ficha = { regra: string; explicacao: string | ((p: PacoteRegras) => string); baseLegal: string };

const FICHAS: Record<string, Ficha> = {
  closed: {
    regra: 'loja-fechada',
    explicacao: 'A pessoa está escalada num dia em que a loja não abre.',
    baseLegal: 'Horário de funcionamento da loja',
  },
  holiday: {
    regra: 'feriado-loja-fechada',
    explicacao: 'A loja fecha neste feriado, então ninguém pode ser escalado.',
    baseLegal: 'Feriados cadastrados para a cidade da loja',
  },
  sunday: {
    regra: 'domingo',
    explicacao: p => `No comércio, o descanso precisa cair no domingo de tempos em tempos. ${p.domingosSeguidos.mulher === 1
      ? 'Para mulheres, a folga no domingo é quinzenal.' : `Para mulheres, são no máximo ${p.domingosSeguidos.mulher} domingos seguidos de trabalho.`} Sem o sexo informado, vale a regra mais protetora.`,
    baseLegal: 'Lei 10.101/2000, art. 6º; CLT, art. 386',
  },
  regime: {
    regra: 'regime-5x2',
    explicacao: p => `Na escala 5x2, cada semana tem ${p.folgasPorSemana} ${p.folgasPorSemana === 1 ? 'folga' : 'folgas'}. O feriado é um direito à parte e não conta como folga.`,
    baseLegal: 'EC 141/2026; Portaria MTE 2.041/2026, art. 4º',
  },
  idle: {
    regra: 'folgas-demais',
    explicacao: 'A pessoa ficou com menos dias de trabalho do que a escala 5x2 pede.',
    baseLegal: 'EC 141/2026; Portaria MTE 2.041/2026, art. 4º',
  },
  'shift-daily': {
    regra: 'turno-limite-diario',
    explicacao: 'O turno cadastrado passa do limite de trabalho por dia. Ajuste o horário do turno.',
    baseLegal: 'EC 141/2026',
  },
  'shift-break-min': {
    regra: 'turno-pausa-minima',
    explicacao: 'O turno cadastrado tem pausa menor que a mínima para as horas de trabalho dele.',
    baseLegal: 'CLT, art. 71',
  },
  'shift-break-max': {
    regra: 'turno-pausa-maxima',
    explicacao: p => `O turno cadastrado tem pausa maior que ${formatarHoras(p.pausa.pausaMaximaMin)}, o que só vale com acordo coletivo.`,
    baseLegal: 'CLT, art. 71',
  },
  daily: {
    regra: 'limite-diario',
    explicacao: 'As horas do dia passam do limite por dia: o turno escalado do folguista, ou a soma de duas lojas no mesmo dia.',
    baseLegal: 'EC 141/2026',
  },
  weekly: {
    regra: 'limite-semanal',
    explicacao: 'A soma das horas da semana passa do limite. No modo de equipe compartilhada, as horas em outras lojas também contam.',
    baseLegal: 'EC 141/2026',
  },
  consec: {
    regra: 'dias-seguidos',
    explicacao: 'A pessoa trabalharia mais dias seguidos do que o permitido, contando a semana anterior e a seguinte.',
    baseLegal: 'EC 141/2026; CLT, art. 67',
  },
  rest: {
    regra: 'descanso-entre-jornadas',
    explicacao: p => `Entre o fim de uma jornada e o começo da outra precisa haver o descanso mínimo: ${formatarHoras(p.descansoMin.semFolga)}, ou ${formatarHoras(p.descansoMin.umaFolga)} com 1 folga no meio, ou ${formatarHoras(p.descansoMin.duasFolgas)} com 2 folgas.`,
    baseLegal: 'CLT, arts. 66 e 67',
  },
};

/** Passar das horas ou encurtar o intervalo da lei sempre impede publicar, mesmo quando vem do horário do turno. */
const LIMITES_DA_LEI = new Set(['shift-daily', 'weekly', 'shift-break-min']);

export function paraProblema(o: Ocorrencia, colaboradorId: string, pacote: PacoteRegras): Problema {
  const [tipo = '', sufixo] = o.chave.split(':');
  const ficha = FICHAS[tipo] ?? { regra: tipo, explicacao: '', baseLegal: '' };
  const explicacao = typeof ficha.explicacao === 'function' ? ficha.explicacao(pacote) : ficha.explicacao;
  const diaNumero = sufixo !== undefined && /^-?\d+$/.test(sufixo) ? Number(sufixo) : null;
  const dia = tipo === 'sunday' ? 6 : diaNumero !== null && diaNumero >= 0 && diaNumero <= 6 ? diaNumero : null;
  return {
    regra: ficha.regra,
    gravidade: o.doTurno && !LIMITES_DA_LEI.has(tipo) ? 'alerta' : 'bloqueia',
    colaboradorId,
    dia,
    mensagem: o.texto,
    explicacao,
    baseLegal: ficha.baseLegal,
    sugestoes: [],
    chave: o.chave,
    tamanho: o.tamanho,
    doTurno: o.doTurno,
  };
}
