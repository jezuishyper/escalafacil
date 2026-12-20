// Planilha modelo para cada loja preencher a equipe (docs/piloto/modelo-importacao.xlsx).
// Aba 1 "Instruções" (com um exemplo), aba 2 "Equipe" (só os títulos, para preencher).
// A importação lê a aba "Equipe" (ver lerXlsx). Gerada por: npm run modelo:importacao -w apps/web
import type * as Xlsx from 'xlsx';

export const TITULOS = ['Nome', 'Função', 'Setor', 'Turno', 'Sexo', 'Celular', 'CPF', 'Tipo'] as const;

/**
 * Exemplo: pessoas inventadas, celular que não existe e CPF que não é de ninguém (000.000.000-00).
 * Os nomes começam com "EXEMPLO": se alguém copiar estas linhas para a aba "Equipe", a importação
 * recusa cada uma com "Linha de exemplo do modelo: apague esta linha antes de importar."
 */
export const EXEMPLO: string[][] = [
  ['EXEMPLO – Ana Souza Lima', 'Operadora de caixa', 'Frente de caixa', 'Abertura', 'F', '(81) 90000-0001', '000.000.000-00', 'Fixa'],
  ['EXEMPLO – Bruno Ferreira Alves', 'Açougueiro', 'Açougue', 'Fechamento', 'M', '', '', ''],
  ['EXEMPLO – Carla Dias', 'Repositora', 'Reposição', '', '', '', '', 'Folguista'],
];

const INSTRUCOES: string[][] = [
  ['Modelo para cadastrar a equipe da loja no EscalaFácil'],
  [],
  ['Como preencher'],
  ['1. Use a aba "Equipe" (a segunda aba, aqui embaixo). Uma pessoa por linha.'],
  ['2. Não mude os títulos da primeira linha da aba "Equipe".'],
  ['3. Setor com o mesmo nome que está no sistema (tela Loja). Turno pelo código (ex.: T1) ou pelo nome, como estão na tela Loja. Na dúvida, pergunte ao supervisor.'],
  ['4. Salve o arquivo e importe no sistema: Equipe > Importar planilha. O sistema mostra tudo antes de gravar.'],
  ['5. Se algo estiver errado, o sistema diz a linha. Corrija aqui e importe de novo: quem já entrou não é cadastrado duas vezes.'],
  ['6. Linhas com o nome começando por "EXEMPLO" não são importadas. Apague-as e escreva a sua equipe.'],
  [],
  ['O que vai em cada coluna'],
  ['Coluna', 'Precisa?', 'Como preencher'],
  ['Nome', 'Sim', 'Nome completo da pessoa.'],
  ['Função', 'Sim', 'O cargo (ex.: Operador de caixa). Ajuda a reconhecer a pessoa quando não há CPF.'],
  ['Setor', 'Sim', 'O setor onde ela conta no mínimo de pessoas (ex.: Frente de caixa). Se a loja tiver um setor só, pode deixar em branco.'],
  ['Turno', 'Não', 'O turno de costume: o código (ex.: T1) ou o nome (ex.: Abertura), como estão na tela Loja. Em branco, entra o primeiro turno da loja.'],
  ['Sexo', 'Não', 'M ou F. Serve para a regra do domingo das mulheres (folga a cada 15 dias). Em branco, o sistema usa a regra que mais protege.'],
  ['Celular', 'Não', 'Com DDD. Serve para mandar a escala pelo WhatsApp. Só o dono e o gerente da loja veem.'],
  ['CPF', 'Não', 'Ajuda a reconhecer a pessoa. Só o dono e o gerente da loja veem. Não vai no PDF da escala.'],
  ['Tipo', 'Não', 'Fixa (em branco também é fixa) ou Folguista. Folguista é autônomo, contrato por dia: não entra na montagem automática, só quando o gestor escala para cobrir uma falta, e para ele vale só o limite de horas por dia. Para o folguista, Setor e Turno são os preferidos e podem ficar em branco.'],
  [],
  ['EXEMPLO – apague antes de importar. Pessoas inventadas: não copie estas linhas para a aba "Equipe".'],
  [...TITULOS],
  ...EXEMPLO,
  [],
  ['Cuidados'],
  ['• Celular e CPF são opcionais. Preencha só o que a loja já tem e pode usar.'],
  ['• A autorização para receber a escala pelo WhatsApp é marcada no sistema, pessoa por pessoa.'],
  ['• Não mande esta planilha por grupos abertos: ela tem dados pessoais da equipe.'],
];

/** Monta a planilha modelo (recebe a biblioteca para não carregá-la no app sem precisar). */
export function planilhaModelo(XLSX: typeof Xlsx): Xlsx.WorkBook {
  const wb = XLSX.utils.book_new();
  const instrucoes = XLSX.utils.aoa_to_sheet(INSTRUCOES);
  instrucoes['!cols'] = [{ wch: 24 }, { wch: 22 }, { wch: 90 }, { wch: 12 }, { wch: 8 }, { wch: 18 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(wb, instrucoes, 'Instruções');
  const equipe = XLSX.utils.aoa_to_sheet([[...TITULOS]]);
  equipe['!cols'] = [{ wch: 34 }, { wch: 24 }, { wch: 20 }, { wch: 14 }, { wch: 8 }, { wch: 18 }, { wch: 16 }, { wch: 12 }];
  XLSX.utils.book_append_sheet(wb, equipe, 'Equipe');
  return wb;
}
