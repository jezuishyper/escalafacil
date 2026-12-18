// Caixa Feriados: feriados nacionais de 2026 e 2027 (Leis 662/1949, 6.802/1980, 10.607/2002 e 14.759/2023),
// de Pernambuco e de Gravatá (PE) em 2027.
// Sexta-feira da Paixão, Carnaval e Corpus Christi não são feriados nacionais por lei federal:
// entram como feriados municipais ou estaduais de cada cidade (Etapa 6).
// A loja copia, só ao ser criada, `nacional_{ano}`, `{uf}_{ano}` e `{cidadeId}_{ano}` deste ano e do próximo
// (functions/src/lojas.ts). O `cidadeId` vem da tela em minúsculas e COM acento: `gravatá_2027`, nunca `gravata_2027`.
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

const lista = (itens: [data: string, nome: string][]): DocFeriados['lista'] =>
  itens.map(([data, nome]) => ({ data, nome, regraPadrao }));

// Pernambuco, 2027. Conferido em 18/12/2026.
const pe2027: DocFeriados = {
  abrangencia: 'ESTADUAL',
  ano: 2027,
  uf: 'PE',
  lista: lista([
    // Data Magna de Pernambuco (Revolução Pernambucana de 1817), feriado civil estadual.
    // Fonte: Lei estadual 16.241/2017, art. 49, que revogou e substituiu a Lei 16.059/2017 (a que criou o feriado);
    // o texto da 16.059 na Alepe aponta para o art. 49: https://legis.alepe.pe.gov.br/texto.aspx?id=28224.
    // A tabela da Prefeitura de Gravatá ainda cita a 16.059/2017. Em 2027 cai num sábado.
    ['2027-03-06', 'Data Magna de Pernambuco'],
  ]),
};

// Gravatá (PE), 2027. Conferido em 18/12/2026, à espera da conferência do contador.
// Fontes: tabela "Feriados e pontos facultativos 2026" da Prefeitura de Gravatá (assinada em 17/12/2025),
// https://gravata.pe.gov.br/feriados-municipais, que cita a Lei municipal 3.815/2019 para Reis, Emancipação,
// São João e Sant'Ana e a Lei federal 9.093/1995 (feriado religioso) para a Paixão; e a lista do TJPE para a
// comarca de Gravatá (atualizada em 14/01/2026), https://portal.tjpe.jus.br/web/portal/servicos/consulta/feriados/feriados-oficiais-nas-comarca-de-pernambuco.
// Corpus Christi e Carnaval são só ponto facultativo em Gravatá: não entram.
const gravata2027: DocFeriados = {
  abrangencia: 'MUNICIPAL',
  ano: 2027,
  uf: 'PE',
  cidadeId: 'gravatá',
  lista: lista([
    // Festa de Reis / Festa do Comércio (Lei municipal 3.815/2019): AGUARDANDO O CONTADOR: 11/01 OU 15/01.
    // A tabela da prefeitura de 2026 pôs em 12/01 (a segunda depois do 2º domingo de janeiro, que em 2027 é 11/01);
    // o TJPE lista 15 de janeiro. Fica fora até a resposta; a loja criada antes disso recebe o dia à mão, na tela Loja.
    // ['2027-01-11', 'Festa de Reis'],
    // ['2027-01-15', 'Festa de Reis'],
    // Emancipação Política (Lei municipal 3.815/2019; tabela da prefeitura e TJPE: 15 de março).
    ['2027-03-15', 'Emancipação Política de Gravatá'],
    // Paixão de Cristo (Lei federal 9.093/1995, feriado religioso declarado pelo município; tabela da prefeitura).
    // Páscoa de 2027 em 28/03, então a sexta-feira é 26/03.
    ['2027-03-26', 'Sexta-feira da Paixão'],
    // São João (Lei municipal 3.815/2019; tabela da prefeitura: 24 de junho).
    ['2027-06-24', 'São João'],
    // Padroeira Senhora Sant'Ana (Lei municipal 3.815/2019; tabela da prefeitura e TJPE: 26 de julho).
    ['2027-07-26', "Padroeira Senhora Sant'Ana"],
  ]),
};

/** id do documento → conteúdo. */
export const FERIADOS: Record<string, DocFeriados> = {
  nacional_2026: nacionais(2026),
  nacional_2027: nacionais(2027),
  pe_2027: pe2027,
  'gravatá_2027': gravata2027,
};
