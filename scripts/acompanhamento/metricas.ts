// Contas do acompanhamento semanal do piloto (sem banco: recebe os dados já lidos).
// Por loja: publicou? no prazo? quanto tempo do rascunho até publicar? quantas reaberturas,
// bloqueios por lei, alertas, coberturas e envios pelo WhatsApp. E a conferência independente da
// lei sobre a semana publicada (lei.ts), que não depende do resumo calculado pelo servidor.

export type DadosDaLoja = {
  id: string;
  nome: string;
  semana?: { status: 'rascunho' | 'publicada'; versao: number; criadaEm?: Date | undefined } | undefined;
  /** Hora da primeira publicação (versão 1) desta semana. */
  primeiraPublicacao?: Date | undefined;
  resumo?: { bloqueios: number; alertas: number; coberturas: number } | undefined;
  envios: number;
  /** Conferência independente da lei na última publicação da semana (só existe se publicou). */
  lei?: { versao: number; bloqueios: number; semCadastro: number; problemas: string[] } | undefined;
};

export type LinhaDoAcompanhamento = {
  loja: string;
  situacao: string;
  noPrazo: boolean | undefined;
  /** Minutos do rascunho criado até a primeira publicação. */
  minutosParaMontar: number | undefined;
  reaberturas: number;
  bloqueios: number;
  alertas: number;
  coberturas: number;
  envios: number;
  /** Bloqueios achados pela conferência independente na semana publicada; sem publicação, undefined. */
  leiConferida: number | undefined;
  problemasDaLei: string[];
};

/** Prazo: publicada antes da segunda-feira da semana começar (00:00 no horário de Pernambuco, UTC-3). */
export const prazoDaSemana = (segunda: string): Date => new Date(`${segunda}T00:00:00-03:00`);

export function linhaDaLoja(segunda: string, l: DadosDaLoja): LinhaDoAcompanhamento {
  const s = l.semana;
  const publicada = s?.status === 'publicada';
  const situacao = !s ? 'não montada' : publicada ? `publicada (versão ${s.versao})` : s.versao > 1 ? `reaberta (versão ${s.versao})` : 'rascunho';
  const montar = s?.criadaEm && l.primeiraPublicacao ? Math.round((l.primeiraPublicacao.getTime() - s.criadaEm.getTime()) / 60_000) : undefined;
  return {
    loja: l.nome,
    situacao,
    noPrazo: l.primeiraPublicacao ? l.primeiraPublicacao < prazoDaSemana(segunda) : undefined,
    minutosParaMontar: montar !== undefined && montar >= 0 ? montar : undefined,
    reaberturas: s ? s.versao - 1 : 0,
    bloqueios: l.resumo?.bloqueios ?? 0,
    alertas: l.resumo?.alertas ?? 0,
    coberturas: l.resumo?.coberturas ?? 0,
    envios: l.envios,
    leiConferida: l.lei?.bloqueios,
    problemasDaLei: l.lei ? [
      ...l.lei.problemas,
      ...(l.lei.semCadastro ? [`${l.lei.semCadastro} linha(s) publicada(s) de pessoa sem cadastro`] : []),
    ] : [],
  };
}

export type Totais = { lojas: number; publicadas: number; noPrazo: number; comBloqueio: number; foraDaLei: number; reaberturas: number; envios: number; mediaMinutos: number | undefined };

export function totais(linhas: LinhaDoAcompanhamento[]): Totais {
  const tempos = linhas.flatMap(l => (l.minutosParaMontar === undefined ? [] : [l.minutosParaMontar]));
  return {
    lojas: linhas.length,
    publicadas: linhas.filter(l => l.situacao.startsWith('publicada')).length,
    noPrazo: linhas.filter(l => l.noPrazo).length,
    comBloqueio: linhas.filter(l => l.bloqueios > 0).length,
    foraDaLei: linhas.filter(l => (l.leiConferida ?? 0) > 0).length,
    reaberturas: linhas.reduce((n, l) => n + l.reaberturas, 0),
    envios: linhas.reduce((n, l) => n + l.envios, 0),
    mediaMinutos: tempos.length ? Math.round(tempos.reduce((a, b) => a + b, 0) / tempos.length) : undefined,
  };
}

/** "1h05", "2 dias e 3h" */
export function duracao(min: number | undefined): string {
  if (min === undefined) return 'sem dado';
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  if (d) return `${d} ${d === 1 ? 'dia' : 'dias'} e ${h}h`;
  return `${h}h${String(m).padStart(2, '0')}`;
}

/** Texto para ler no terminal ou colar numa mensagem. */
export function relatorio(segunda: string, linhas: LinhaDoAcompanhamento[]): string {
  const t = totais(linhas);
  const sim = (b: boolean | undefined) => (b === undefined ? '—' : b ? 'sim' : 'não');
  const lei = (l: LinhaDoAcompanhamento) => (l.leiConferida === undefined ? 'sem publicação' : l.leiConferida ? `${l.leiConferida} bloqueio(s) NA ESCALA PUBLICADA` : 'ok');
  return [
    `Semana de ${segunda.split('-').reverse().join('/')}`,
    ...(t.foraDaLei ? [`ATENÇÃO: ${t.foraDaLei} ${t.foraDaLei === 1 ? 'loja publicou' : 'lojas publicaram'} escala fora da lei pela conferência independente. Bug grave: corrigir no mesmo dia.`] : []),
    `${t.publicadas} de ${t.lojas} lojas publicaram · ${t.noPrazo} no prazo · ${t.comBloqueio} com bloqueio por lei · ${t.reaberturas} reaberturas · ${t.envios} envios pelo WhatsApp`,
    `Tempo médio do rascunho até publicar: ${duracao(t.mediaMinutos)}`,
    '',
    ...linhas.flatMap(l => [
      `- ${l.loja}: ${l.situacao}; no prazo: ${sim(l.noPrazo)}; montar: ${duracao(l.minutosParaMontar)}; reaberturas: ${l.reaberturas}; bloqueios: ${l.bloqueios}; alertas: ${l.alertas}; coberturas: ${l.coberturas}; envios: ${l.envios}; lei (conferência): ${lei(l)}`,
      ...l.problemasDaLei.map(p => `    ! ${p}`),
    ]),
  ].join('\n');
}
