import type { ConfigLoja } from '@escalafacil/tipos';
import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import {
  cpfValido, gravacoesDaImportacao, interpretar, lerCsv, lerXlsx, planejar, type Existente, type GravacaoDePessoa,
} from './importacao.js';
import { EXEMPLO, TITULOS, planilhaModelo } from './modelo-planilha.js';
import { readFileSync } from 'node:fs';

const config: Pick<ConfigLoja, 'setores' | 'turnos'> = {
  setores: [{ id: 'cx', nome: 'Caixa', minimo: 2, modoMinimo: 'dia' }, { id: 'ac', nome: 'Açougue', minimo: 1, modoMinimo: 'dia' }],
  turnos: [{ id: 'm', nome: 'Manhã', codigo: 'M', inicio: '07:00', fim: '15:20', pausaMin: 60 }, { id: 't', nome: 'Tarde', codigo: 'T', inicio: '13:40', fim: '22:00', pausaMin: 60 }],
};

const CSV = [
  'Nome;Função;Setor;Turno;Sexo;Telefone;CPF',
  'Ana Souza;Operadora de caixa;Caixa;Manhã;F;(11) 98765-4321;529.982.247-25',
  'Bruno Lima;Açougueiro;açougue;T;M;;',
  'Carla Dias;Operadora de caixa;Caixa;;;;111.444.777-35',
  '"Dias, Elisa";Fiscal;Caixa;Tarde;feminino;;',
].join('\r\n');

/** Faz o que a tela faz: lê, confere, planeja e grava num "banco" de mentira. */
function importar(tabela: string[][], banco: Existente[], escolhas = {}): { gravacoes: GravacaoDePessoa[]; banco: Existente[] } {
  const { linhas, erros } = interpretar(tabela, config);
  expect(erros).toEqual([]);
  const { gravacoes, semResposta } = gravacoesDaImportacao(planejar(linhas, banco), banco, escolhas);
  expect(semResposta).toEqual([]);
  const novo = [...banco];
  gravacoes.forEach(g => {
    const id = g.id ?? `p${novo.length + 1}`;
    const i = novo.findIndex(e => e.id === id);
    // CPF e celular vão para Documentos, somando ao que já havia (como o app grava).
    const cpf = g.cpf ?? novo[i]?.cpf;
    const telefone = g.telefone ?? novo[i]?.telefone;
    const e: Existente = { id, dados: g.dados, ...(cpf ? { cpf } : {}), ...(telefone ? { telefone } : {}) };
    if (i >= 0) novo[i] = e; else novo.push(e);
  });
  return { gravacoes, banco: novo };
}

const xlsxDe = (linhas: unknown[][]) => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(linhas), 'Equipe');
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
};

describe('planilha com várias abas', () => {
  it('lê a aba "Equipe", mesmo com as instruções na primeira aba', async () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Como preencher'], ['Nome', 'Função'], ['Exemplo da Silva', 'Caixa']]), 'Instruções');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Nome', 'Função', 'Setor'], ['Ana Souza', 'Operadora de caixa', 'Caixa']]), 'Equipe');
    const tabela = await lerXlsx(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
    expect(tabela[1]?.[0]).toBe('Ana Souza');
  });

  it('sem aba "Equipe", lê a primeira que começa com a coluna Nome', async () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Leia antes'], ['texto']]), 'Leia');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Nome', 'Cargo'], ['Bruno Lima', 'Açougueiro']]), 'Planilha2');
    expect((await lerXlsx(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer))[1]?.[0]).toBe('Bruno Lima');
  });
});

describe('planilha modelo (docs/piloto/modelo-importacao.xlsx)', () => {
  const configDoExemplo: Pick<ConfigLoja, 'setores' | 'turnos'> = {
    setores: ['Frente de caixa', 'Açougue', 'Reposição'].map((nome, i) => ({ id: `s${i}`, nome, minimo: 1, modoMinimo: 'dia' as const })),
    turnos: [{ id: 'a', nome: 'Abertura', codigo: 'A', inicio: '07:00', fim: '16:24', pausaMin: 60 }, { id: 'f', nome: 'Fechamento', codigo: 'F', inicio: '11:36', fim: '21:00', pausaMin: 60 }],
  };
  const ler = (wb: XLSX.WorkBook) => lerXlsx(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);

  it('instruções na primeira aba; a importação lê a aba Equipe, que vem só com os títulos', async () => {
    const wb = planilhaModelo(XLSX);
    expect(wb.SheetNames).toEqual(['Instruções', 'Equipe']);
    const tabela = await ler(wb);
    expect(tabela).toEqual([[...TITULOS]]);
    expect(interpretar(tabela, configDoExemplo)).toEqual({ linhas: [], erros: [] });
  });

  it('as linhas do exemplo, copiadas para a aba Equipe, entram sem erro (com o celular e o CPF)', async () => {
    const wb = planilhaModelo(XLSX);
    XLSX.utils.sheet_add_aoa(wb.Sheets.Equipe as XLSX.WorkSheet, EXEMPLO, { origin: 'A2' });
    const { linhas, erros } = interpretar(await ler(wb), configDoExemplo);
    expect(erros).toEqual([]);
    expect(linhas.map(l => [l.nome, l.setor, l.turnoPadrao, l.telefone, l.cpf])).toEqual([
      ['Ana Souza Lima', 's0', 'a', '81900000001', '52998224725'], ['Bruno Ferreira Alves', 's1', 'f', undefined, ''], ['Carla Dias', 's2', 'a', undefined, ''],
    ]);
  });

  it('o arquivo em docs/piloto é o modelo atual', async () => {
    const arquivo = readFileSync(new URL('../../../../docs/piloto/modelo-importacao.xlsx', import.meta.url));
    const wb = XLSX.read(arquivo, { type: 'buffer' });
    expect(wb.SheetNames).toEqual(['Instruções', 'Equipe']);
    expect(XLSX.utils.sheet_to_json(wb.Sheets['Instruções'] as XLSX.WorkSheet, { header: 1 })).toEqual(XLSX.utils.sheet_to_json(planilhaModelo(XLSX).Sheets['Instruções'] as XLSX.WorkSheet, { header: 1 }));
    expect(await lerXlsx(arquivo.buffer.slice(arquivo.byteOffset, arquivo.byteOffset + arquivo.byteLength) as ArrayBuffer)).toEqual([[...TITULOS]]);
  });
});

describe('celular da planilha', () => {
  it('vai para Documentos (só dono e gerente leem), nunca para o cadastro', () => {
    const { gravacoes } = importar(lerCsv(CSV), []);
    const ana = gravacoes.find(g => g.dados.nome === 'Ana Souza');
    expect(ana?.telefone).toBe('11987654321');
    expect(JSON.stringify(gravacoes.map(g => g.dados))).not.toContain('11987654321');
    expect(gravacoes.find(g => g.dados.nome === 'Bruno Lima')?.telefone).toBeUndefined();
  });
});

describe('importar o mesmo arquivo duas vezes não duplica ninguém', () => {
  it('CSV: a segunda vez reconhece todos (por CPF ou por nome + função) e não grava nada', () => {
    const tabela = lerCsv(CSV);
    const primeira = importar(tabela, []);
    expect(primeira.banco).toHaveLength(4);
    expect(planejar(interpretar(tabela, config).linhas, primeira.banco).map(i => i.tipo)).toEqual(['igual', 'igual', 'igual', 'igual']);
    const segunda = importar(tabela, primeira.banco);
    expect(segunda.gravacoes).toEqual([]);
    expect(segunda.banco).toHaveLength(4);
  });

  it('XLSX: o mesmo vale para a planilha do Excel (CPF como número perde o zero da frente e é recuperado)', async () => {
    const tabela = await lerXlsx(xlsxDe([
      ['Nome', 'Função', 'Setor', 'CPF'],
      ['Ana Souza', 'Operadora de caixa', 'Caixa', 52998224725],
      ['Davi Rocha', 'Operador de caixa', 'Caixa', 1234567890], // 012.345.678-90
      ['Bruno Lima', 'Açougueiro', 'Açougue', ''],
    ]));
    expect(interpretar(tabela, config).linhas[1]?.cpf).toBe('01234567890');
    const primeira = importar(tabela, []);
    const segunda = importar(tabela, primeira.banco);
    expect(segunda.gravacoes).toEqual([]);
    expect(segunda.banco).toHaveLength(3);
  });

  it('CSV e depois XLSX com as mesmas pessoas também não duplica', async () => {
    const primeira = importar(lerCsv(CSV), []);
    const segunda = importar(await lerXlsx(xlsxDe(lerCsv(CSV))), primeira.banco);
    expect(segunda.gravacoes).toEqual([]);
    expect(segunda.banco).toHaveLength(4);
  });
});

describe('reconhecer a pessoa', () => {
  const pessoa = (nome: string, funcao: string, setor: string, ativo = true, consentimentoWhatsApp = false) =>
    ({ nome, funcao, setor, turnoPadrao: 'm', sexo: '' as const, consentimentoWhatsApp, ativo, historicoLojas: [] });
  const banco: Existente[] = [
    { id: 'a', dados: pessoa('Ana Souza', 'Operadora de caixa', 'cx', true, true), cpf: '52998224725' },
    { id: 'j1', dados: pessoa('João Silva', 'Repositor', 'cx') },
    { id: 'j2', dados: pessoa('JOÃO  SILVA', 'repositor', 'ac', false) },
  ];
  const plano = (linhas: string[], b = banco) => planejar(interpretar(lerCsv(['Nome;Função;Setor;CPF', ...linhas].join('\n')), config).linhas, b);

  it('pelo CPF, mesmo com o nome escrito de outro jeito (e mantém a autorização de WhatsApp)', () => {
    const p = plano(['Ana Souza Lima;Operadora de caixa;Caixa;52998224725']);
    expect(p[0]).toMatchObject({ tipo: 'atualizar', id: 'a', mudancas: ['nome'] });
    expect(gravacoesDaImportacao(p, banco, {}).gravacoes[0]?.dados.consentimentoWhatsApp).toBe(true);
  });

  it('nome + função iguais mas CPF diferente do cadastrado: é outra pessoa', () => {
    expect(plano(['Ana Souza;Operadora de caixa;Caixa;111.444.777-35'])[0]?.tipo).toBe('nova');
  });

  it('sem CPF e com duas pessoas possíveis: não junta sozinho, pergunta', () => {
    const p = plano(['João Silva;Repositor;Caixa;']);
    expect(p[0]?.tipo).toBe('duvida');
    expect(p[0]?.tipo === 'duvida' && p[0].candidatos.map(c => c.id)).toEqual(['j1', 'j2']);
    expect(gravacoesDaImportacao(p, banco, {})).toEqual({ gravacoes: [], semResposta: [2] });
    expect(gravacoesDaImportacao(p, banco, { 2: 'j2' }).gravacoes[0]).toMatchObject({ id: 'j2', dados: { ativo: true, setor: 'cx' } });
    expect(gravacoesDaImportacao(p, banco, { 2: 'nova' }).gravacoes[0]?.id).toBeUndefined();
  });

  it('com CPF na planilha e sem CPF no cadastro: reconhece por nome + função e guarda o CPF', () => {
    const b: Existente[] = [{ id: 'b', dados: pessoa('Bruno Lima', 'Açougueiro', 'ac') }];
    const p = plano(['Bruno Lima;Açougueiro;Açougue;111.444.777-35'], b);
    expect(p[0]).toMatchObject({ tipo: 'atualizar', id: 'b', mudancas: ['CPF'] });
    expect(gravacoesDaImportacao(p, b, {}).gravacoes[0]?.cpf).toBe('11144477735');
  });
});

describe('relatório de erros por linha', () => {
  it('aponta a linha da planilha e o motivo, e as linhas boas seguem', () => {
    const r = interpretar(lerCsv([
      'Nome;Função;Setor;Turno;Sexo;CPF',
      'Ana;Caixa;Caixa;Manhã;F;123.456.789-00',
      ';Caixa;Caixa;;;',
      'Bia;;Padaria;Noite;X;',
      '',
      'Carla;Fiscal;Caixa;;;',
      'Carla;Fiscal;Caixa;;;',
      'Duda;Fiscal;Caixa;;;529.982.247-25',
      'Duda 2;Fiscal;Caixa;;;52998224725',
    ].join('\n')), config);
    expect(r.erros).toEqual([
      { linha: 2, mensagem: 'CPF inválido: confira os números.' },
      { linha: 3, mensagem: 'Falta o nome.' },
      { linha: 4, mensagem: 'Falta a função (ela ajuda a reconhecer a pessoa quando não há CPF). O setor "Padaria" não existe nesta loja. Setores: Caixa, Açougue. O turno "Noite" não existe nesta loja. Turnos: Manhã, Tarde. Sexo "X" não reconhecido. Use M, F ou deixe em branco.' },
      { linha: 7, mensagem: 'Repetida: mesmo nome e função da linha 6.' },
      { linha: 9, mensagem: 'CPF repetido: já está na linha 8.' },
    ]);
    expect(r.linhas.map(l => l.nome)).toEqual(['Carla', 'Duda']);
  });

  it('sem a coluna Nome ou Função: explica o formato', () => {
    expect(interpretar([['Pessoa', 'Cargo'], ['Ana', 'Caixa']], config).geral).toContain('Nome');
    expect(interpretar([['Nome'], ['Ana']], config).geral).toContain('Função');
  });

  it('CPF: confere os dígitos', () => {
    expect(cpfValido('52998224725')).toBe(true);
    expect(cpfValido('52998224724')).toBe(false);
    expect(cpfValido('11111111111')).toBe(false);
  });

  it('CSV com vírgula, aspas e quebra de linha dentro do campo', () => {
    expect(lerCsv('Nome,Função\r\n"Silva, Ana","Caixa\nfixa"\r\n')).toEqual([['Nome', 'Função'], ['Silva, Ana', 'Caixa\nfixa']]);
  });
});
