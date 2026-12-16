// Caixa Feriados: feriados nacionais de 2026 e 2027 (Leis 662/1949, 6.802/1980, 10.607/2002 e 14.759/2023).
// Sexta-feira da Paixão, Carnaval e Corpus Christi não são feriados nacionais por lei federal:
// entram como feriados municipais ou estaduais de cada cidade (Etapa 6).
import type { DocFeriados, RegraFeriado } from '../../packages/tipos/src/index.ts';

const regraPadrao: RegraFeriado = 'CLOSED';

const nacionais = (ano: number): DocFeriados => ({
  abrangencia: 'NACIONAL',
  ano,
  lista: [
    ['01-01', 'Confraternização Universal'],
    ['04-21', 'Tiradentes'],
    ['05-01', 'Dia do Trabalho'],
    ['09-07', 'Independência do Brasil'],
    ['10-12', 'Nossa Senhora Aparecida'],
    ['11-02', 'Finados'],
    ['11-15', 'Proclamação da República'],
    ['11-20', 'Dia Nacional de Zumbi e da Consciência Negra'],
    ['12-25', 'Natal'],
  ].map(([dia, nome]) => ({ data: `${ano}-${dia}`, nome: nome ?? '', regraPadrao })),
});

/** id do documento → conteúdo. */
export const FERIADOS: Record<string, DocFeriados> = {
  nacional_2026: nacionais(2026),
  nacional_2027: nacionais(2027),
};
