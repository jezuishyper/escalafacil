// Configuração inicial de uma loja nova: o gestor ajusta depois na tela Loja.
import type { ConfigLoja, DocFeriados, FeriadoDaLoja } from '@escalafacil/tipos';

export const CONJUNTO_DE_REGRAS = '2026-12';

export function configInicial(feriados: FeriadoDaLoja[]): ConfigLoja {
  return {
    // Segunda a sábado das 8h às 20h; domingo fechado.
    dias: [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: dia < 6, inicio: '08:00', fim: '20:00' })),
    // 12h de loja aberta não cabem num turno de 8h24 + 1h de pausa: abertura e fechamento.
    turnos: [
      { id: 'manha', nome: 'Manhã', codigo: 'M', inicio: '08:00', fim: '17:24', pausaMin: 60 },
      { id: 'tarde', nome: 'Tarde', codigo: 'T', inicio: '10:36', fim: '20:00', pausaMin: 60 },
    ],
    modo: 'turnos',
    setores: [{ id: 'geral', nome: 'Geral', minimo: 1, modoMinimo: 'dia' }],
    feriados,
    turnosArquivados: [],
    pacoteRegras: CONJUNTO_DE_REGRAS,
    anteciparFase40h: false,
    historico: [],
  };
}

/** Feriados nacionais do ano e do seguinte, com a regra padrão (loja fechada). */
export function feriadosDaLoja(listas: (DocFeriados | undefined)[]): FeriadoDaLoja[] {
  return listas.flatMap(l => (l?.lista ?? []).map(f => ({
    id: `${l?.abrangencia.toLowerCase()}_${f.data}`,
    data: f.data,
    nome: f.nome,
    regra: f.regraPadrao,
    abrangencia: l?.abrangencia ?? 'NACIONAL',
  })));
}
