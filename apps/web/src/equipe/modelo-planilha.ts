// Planilha modelo da loja: UMA planilha com as abas "Loja" (horário, turnos e setores), "Equipe" (uma
// pessoa por linha) e "Como preencher". Na tela Equipe, "Baixar modelo" gera esta planilha já com a
// configuração atual da loja; docs/piloto/modelo-importacao.xlsx é a versão em branco
// (npm run modelo:importacao -w apps/web).
// - A importação da equipe lê a aba "Equipe" (lerXlsx); a importação da configuração lê a aba "Loja"
//   (tela Loja > Importar configuração; ver loja/importar-config.ts).
// - Na aba Equipe, Setor e Turno são listas que vêm da aba Loja (setor pelo nome, turno pelo código) e
//   Sexo é a lista M/F. A biblioteca de planilhas não grava listas: comListas() as põe no arquivo.
import type * as Xlsx from 'xlsx';
import type { ConfigLoja } from '@escalafacil/tipos';
import { abaLoja, CABECALHOS, LINHA_TODOS, MAX_TURNOS, POSICOES } from '../loja/importar-config.js';

export const TITULOS = ['Nome', 'Função', 'Setor', 'Turno', 'Sexo', 'Celular', 'CPF', 'Tipo'] as const;
export const ABAS = ['Loja', 'Equipe', 'Como preencher'] as const;
/** Quantas linhas da aba Equipe levam as listas (da linha 2 em diante). */
export const LINHAS_COM_LISTA = 600;

/**
 * Exemplo: pessoas inventadas, celular que não existe e CPF que não é de ninguém (000.000.000-00).
 * Os nomes começam com "EXEMPLO": se alguém copiar estas linhas para a aba "Equipe", a importação
 * recusa cada uma com "Linha de exemplo do modelo: apague esta linha antes de importar."
 */
export const EXEMPLO: string[][] = [
  ['EXEMPLO – Ana Souza Lima', 'Operadora de caixa', 'Frente de caixa', 'T1', 'F', '(81) 90000-0001', '000.000.000-00', 'Fixa'],
  ['EXEMPLO – Bruno Ferreira Alves', 'Açougueiro', 'Açougue', 'T2', 'M', '', '', ''],
  ['EXEMPLO – Carla Dias', 'Repositora', 'Reposição', '', '', '', '', 'Folguista'],
];

const COMO_PREENCHER: string[][] = [
  ['Modelo da loja no EscalaFácil: configuração (aba Loja) e equipe (aba Equipe)'],
  [],
  ['Ordem'],
  ['1. Aba "Loja": horário de funcionamento, turnos e setores. Importe em: tela Loja > Importar configuração.'],
  ['2. Aba "Equipe": uma pessoa por linha. Importe depois da Loja, em: tela Equipe > Importar planilha.'],
  ['3. O sistema mostra tudo antes de gravar. Se algo estiver errado, ele diz a linha: corrija aqui e importe de novo.'],
  ['4. Importar de novo não duplica nada: quem já está cadastrado é reconhecido, e turno ou setor com pessoas nunca é apagado.'],
  [],
  ['Aba Loja – horário de funcionamento'],
  ['Coluna', 'Precisa?', 'Como preencher'],
  [CABECALHOS.horario[0], 'Sim', `Segunda a Domingo, uma linha por dia. A linha "${LINHA_TODOS}" é o mesmo horário para todos os dias abertos.`],
  [CABECALHOS.horario[1], 'Sim*', 'Hora que a loja abre (ex.: 07:00). *Em branco no dia: vale a linha "Todos os dias".'],
  [CABECALHOS.horario[2], 'Sim*', 'Hora que a loja fecha (ex.: 20:00). *Em branco no dia: vale a linha "Todos os dias".'],
  [CABECALHOS.horario[3], 'Não', 'Sim = a loja não abre nesse dia (ex.: Domingo). Não ou em branco = abre.'],
  [],
  ['Aba Loja – turnos (de 1 a 4; com um turno só, preencha uma linha)'],
  ['Coluna', 'Precisa?', 'Como preencher'],
  [CABECALHOS.turnos[0], 'Sim', 'Até 3 letras ou números, diferente em cada turno (ex.: T1). Aparece na escala e na aba Equipe.'],
  [CABECALHOS.turnos[1], 'Sim', 'Nome do turno (ex.: Abertura).'],
  [CABECALHOS.turnos[2], 'Sim', 'Hora de entrada (ex.: 07:00).'],
  [CABECALHOS.turnos[3], 'Sim', 'Hora de saída (ex.: 17:24).'],
  [CABECALHOS.turnos[4], 'Sim', 'Minutos de pausa (ex.: 120). De 0 a 180. O sistema confere a pausa da CLT e o limite de horas por dia da lei.'],
  [CABECALHOS.turnos[5], 'Não', 'Hora em que a pessoa sai para a pausa (ex.: 13:00). A volta é a saída + a Pausa (min), e a pausa tem de ficar dentro do turno. Em branco = sem a hora da pausa. Sem esta coluna, a hora de cada turno fica como está.'],
  [CABECALHOS.turnos[6], 'Não', 'Setores que trabalham neste turno, separados por vírgula (ex.: Caixa, Açougue), com os nomes da parte SETORES. Em branco = todos. O mínimo "por turno" de um setor só é cobrado nos turnos dele. Sem esta coluna, os setores de cada turno ficam como estão.'],
  ['', '', 'Turno que já existe é reconhecido pelo código ou pelo nome. Turno que sair da planilha vai para os arquivados (as escalas antigas continuam com ele).'],
  [],
  ['Aba Loja – setores'],
  ['Coluna', 'Precisa?', 'Como preencher'],
  [CABECALHOS.setores[0], 'Sim', 'Nome do setor (ex.: Frente de caixa). É reconhecido pelo nome.'],
  [CABECALHOS.setores[1], 'Sim', 'Quantas pessoas o setor precisa, no mínimo (0 a 50).'],
  [CABECALHOS.setores[2], 'Não', '"por dia" (conta quem trabalha no dia) ou "por turno" (cada turno precisa de gente; só com 2 turnos ou mais). Em branco = por dia.'],
  [CABECALHOS.diasDoSetor.join(', '), 'Não', 'Mínimo do setor naquele dia da semana (0 a 50), quando é diferente do Mínimo (ex.: Sáb 3, Ter 0). Em branco = vale o Mínimo. Sem essas colunas, o mínimo por dia da semana fica como está.'],
  ['', '', 'Setor que sair da planilha: sem ninguém, sai; com pessoas, fica como está (mude as pessoas de setor antes).'],
  [],
  ['Aba Loja – datas especiais (opcional; ex.: véspera de Natal)'],
  ['Coluna', 'Precisa?', 'Como preencher'],
  [CABECALHOS.datas[0], 'Sim', 'O dia (ex.: 24/12/2026). Repita a data numa linha para cada setor.'],
  [CABECALHOS.datas[1], 'Sim', 'Nome da data (ex.: Véspera de Natal). Basta numa das linhas da data.'],
  [CABECALHOS.datas[2], 'Sim*', 'Setor da aba Loja (pelo nome). *Setor que não estiver nas linhas da data segue a regra normal.'],
  [CABECALHOS.datas[3], 'Sim*', 'Quantas pessoas o setor precisa nesse dia (0 a 50). Vale mais que o mínimo do dia da semana e que o Mínimo.'],
  ['', '', 'A data especial não muda feriado nem horário de funcionamento. Com esta parte na planilha, ela é a lista inteira: a data que não estiver aqui sai. Sem a parte (títulos apagados), as datas ficam como estão.'],
  [],
  ['Aba Equipe'],
  ['Coluna', 'Precisa?', 'Como preencher'],
  ['Nome', 'Sim', 'Nome completo da pessoa.'],
  ['Função', 'Sim', 'O cargo (ex.: Operador de caixa). Ajuda a reconhecer a pessoa quando não há CPF.'],
  ['Setor', 'Sim*', 'Escolha na lista: vem dos setores da aba Loja. *Pode ficar em branco: para quem já está cadastrado (fica com o setor que tem), se a loja tiver um setor só, e para o folguista (é o setor preferido).'],
  ['Turno', 'Não', 'Escolha o código na lista: vem dos turnos da aba Loja. Em branco: quem já está cadastrado fica com o turno que tem; pessoa nova só entra quando um turno só atende o setor dela (com mais de um, a linha é recusada).'],
  ['Sexo', 'Não', 'M ou F. Serve para a regra do domingo das mulheres (folga a cada 15 dias). Em branco, o sistema usa a regra que mais protege.'],
  ['Celular', 'Não', 'Com DDD. Serve para mandar a escala pelo WhatsApp. Só o dono e o gerente da loja veem.'],
  ['CPF', 'Não', 'Ajuda a reconhecer a pessoa. Só o dono e o gerente da loja veem. Não vai no PDF da escala.'],
  ['Tipo', 'Não', 'Escolha na lista: Fixa ou Folguista. Em branco: pessoa nova entra como fixa; quem já existe fica como está. Folguista é autônomo, contrato por dia: não entra na montagem automática, só quando o gestor escala para cobrir uma falta, e para ele vale só o limite de horas por dia. Para o folguista, Setor e Turno são os preferidos e podem ficar em branco.'],
  [],
  ['EXEMPLO da aba Equipe – pessoas inventadas: não copie estas linhas (linhas com o nome começando por "EXEMPLO" não são importadas).'],
  [...TITULOS],
  ...EXEMPLO,
  [],
  ['Cuidados'],
  ['• Não mude os títulos das colunas nem o nome das abas.'],
  ['• Celular e CPF são opcionais. Preencha só o que a loja já tem e pode usar.'],
  ['• A autorização para receber a escala pelo WhatsApp é marcada no sistema, pessoa por pessoa.'],
  ['• Não mande esta planilha por grupos abertos: ela tem dados pessoais da equipe.'],
];

export type DadosDoModelo = { nomeLoja?: string; config?: Pick<ConfigLoja, 'dias' | 'turnos' | 'setores' | 'modo' | 'datasEspeciais'> | null };

/** Monta a planilha (recebe a biblioteca para não carregá-la no app sem precisar). Sem loja: a versão em branco. */
export function planilhaModelo(XLSX: typeof Xlsx, dados: DadosDoModelo = {}): Xlsx.WorkBook {
  const wb = XLSX.utils.book_new();
  const loja = XLSX.utils.aoa_to_sheet(abaLoja(dados.nomeLoja ?? '', dados.config ?? null));
  loja['!cols'] = [{ wch: 22 }, { wch: 22 }, { wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 6 }, { wch: 6 }, { wch: 6 }, { wch: 6 }, { wch: 6 }];
  XLSX.utils.book_append_sheet(wb, loja, ABAS[0]);
  const equipe = XLSX.utils.aoa_to_sheet([[...TITULOS]]);
  equipe['!cols'] = [{ wch: 34 }, { wch: 24 }, { wch: 20 }, { wch: 10 }, { wch: 8 }, { wch: 18 }, { wch: 16 }, { wch: 12 }];
  XLSX.utils.book_append_sheet(wb, equipe, ABAS[1]);
  const como = XLSX.utils.aoa_to_sheet(COMO_PREENCHER);
  como['!cols'] = [{ wch: 24 }, { wch: 22 }, { wch: 100 }, { wch: 12 }, { wch: 8 }, { wch: 18 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(wb, como, ABAS[2]);
  return wb;
}

/** Listas da aba Equipe: coluna, fórmula da lista e a mensagem quando o valor não está nela. */
export function listasDaEquipe(): { coluna: string; formula: string; mensagem: string }[] {
  const [t1, t2] = POSICOES.turnos;
  const [s1, s2] = POSICOES.setores;
  return [
    { coluna: 'C', formula: `Loja!$A$${s1}:$A$${s2}`, mensagem: 'Escolha um setor da aba Loja (coluna Setor).' },
    { coluna: 'D', formula: `Loja!$A$${t1}:$A$${t2}`, mensagem: `Escolha o código de um turno da aba Loja (até ${MAX_TURNOS} turnos).` },
    { coluna: 'E', formula: '"M,F"', mensagem: 'Use M, F ou deixe em branco.' },
    { coluna: 'H', formula: '"Fixa,Folguista"', mensagem: 'Use Fixa ou Folguista, ou deixe em branco (pessoa nova = fixa).' },
  ];
}

const escXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Arquivo .xlsx do modelo, com as listas da aba Equipe (validação de dados do Excel). A biblioteca não
 * grava listas: o arquivo é aberto (é um zip), a lista entra no XML da aba Equipe e o zip é fechado de novo.
 * A lista avisa (não impede): a importação confere tudo de novo.
 */
export function arquivoDoModelo(XLSX: typeof Xlsx, wb: Xlsx.WorkBook): Uint8Array {
  const bytes = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx', compression: true }) as ArrayBuffer);
  const indice = wb.SheetNames.indexOf(ABAS[1]);
  if (indice < 0) return bytes;
  const cfb = XLSX.CFB.read(bytes, { type: 'array' });
  const caminho = `Root Entry/xl/worksheets/sheet${indice + 1}.xml`;
  const arquivo = cfb.FileIndex[cfb.FullPaths.indexOf(caminho)];
  if (!arquivo?.content) return bytes;
  const xml = new TextDecoder().decode(arquivo.content as Uint8Array);
  const listas = listasDaEquipe();
  const validacoes = `<dataValidations count="${listas.length}">${listas.map(l =>
    `<dataValidation type="list" errorStyle="warning" allowBlank="1" showInputMessage="1" showErrorMessage="1" errorTitle="Valor fora da lista" error="${escXml(l.mensagem)}" sqref="${l.coluna}2:${l.coluna}${LINHAS_COM_LISTA}"><formula1>${escXml(l.formula)}</formula1></dataValidation>`).join('')}</dataValidations>`;
  // Ordem do XML da aba: depois de sheetData (e de mergeCells, se houver), antes de hyperlinks, pageMargins etc.
  const depois = xml.includes('</mergeCells>') ? '</mergeCells>' : '</sheetData>';
  const novo = xml.replace(depois, `${depois}${validacoes}`);
  arquivo.content = new TextEncoder().encode(novo);
  arquivo.size = (arquivo.content as Uint8Array).length;
  return new Uint8Array(XLSX.CFB.write(cfb, { fileType: 'zip', type: 'array', compression: true }) as ArrayBuffer);
}
