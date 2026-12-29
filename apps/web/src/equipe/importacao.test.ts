import { cpfValido } from '@escalafacil/motor';
import type { ConfigLoja } from '@escalafacil/tipos';
import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import {
  acharTurno, ehLinhaDeExemplo, formatarCpf, gravacoesDaImportacao, interpretar, lerCsv, lerXlsx, modeloCsv, planejar, type Existente, type GravacaoDePessoa,
} from './importacao.js';
import { ABAS, EXEMPLO, TITULOS, arquivoDoModelo, planilhaModelo } from './modelo-planilha.js';
import { readFileSync } from 'node:fs';

/**
 * CPF válido só para teste: 9 números escolhidos aqui e os 2 dígitos verificadores calculados na hora.
 * Nenhum CPF válido fica escrito no código.
 */
function cpfDeTeste(base: string): string {
  const dig = (s: string) => {
    let soma = 0;
    for (let i = 0; i < s.length; i++) soma += Number(s[i]) * (s.length + 1 - i);
    const r = (soma * 10) % 11;
    return String(r === 10 ? 0 : r);
  };
  const com1 = base + dig(base);
  return com1 + dig(com1);
}
const CPF_A = cpfDeTeste('100200300');
const CPF_B = cpfDeTeste('400500600');
/** Começa com zero: o Excel guarda como número e perde o zero da frente. */
const CPF_ZERO = cpfDeTeste('012345678');
/** Com o último dígito errado: inválido. */
const CPF_A_ERRADO = CPF_A.slice(0, 10) + String((Number(CPF_A[10]) + 1) % 10);

const config: Pick<ConfigLoja, 'setores' | 'turnos'> = {
  setores: [{ id: 'cx', nome: 'Caixa', minimo: 2, modoMinimo: 'dia' }, { id: 'ac', nome: 'Açougue', minimo: 1, modoMinimo: 'dia' }],
  turnos: [{ id: 'm', nome: 'Manhã', codigo: 'M', inicio: '07:00', fim: '15:20', pausaMin: 60 }, { id: 't', nome: 'Tarde', codigo: 'T', inicio: '13:40', fim: '22:00', pausaMin: 60 }],
};

const CSV = [
  'Nome;Função;Setor;Turno;Sexo;Telefone;CPF',
  `Ana Souza;Operadora de caixa;Caixa;Manhã;F;(81) 90000-0002;${formatarCpf(CPF_A)}`,
  'Bruno Lima;Açougueiro;açougue;T;M;;',
  `Carla Dias;Operadora de caixa;Caixa;M;;;${formatarCpf(CPF_B)}`,
  '"Dias, Elisa";Fiscal;Caixa;Tarde;feminino;;',
].join('\r\n');

/** Faz o que a tela faz: lê, confere, planeja e grava num "banco" de mentira. */
function importar(tabela: string[][], banco: Existente[], escolhas = {}): { gravacoes: GravacaoDePessoa[]; banco: Existente[] } {
  const { linhas, erros } = interpretar(tabela, config);
  const { plano, erros: recusas } = planejar(linhas, banco, config);
  expect([...erros, ...recusas]).toEqual([]);
  const { gravacoes, semResposta } = gravacoesDaImportacao(plano, banco, escolhas);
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
    turnos: [{ id: 'a', nome: 'Abertura', codigo: 'T1', inicio: '07:00', fim: '16:24', pausaMin: 60 }, { id: 'f', nome: 'Fechamento', codigo: 'T2', inicio: '11:36', fim: '21:00', pausaMin: 60 }],
  };
  const ler = (wb: XLSX.WorkBook) => lerXlsx(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);

  it('abas Loja, Equipe e Como preencher; a importação lê a aba Equipe, que vem só com os títulos', async () => {
    const wb = planilhaModelo(XLSX);
    expect(wb.SheetNames).toEqual(['Loja', 'Equipe', 'Como preencher']);
    const tabela = await ler(wb);
    expect(tabela).toEqual([[...TITULOS]]);
    expect(interpretar(tabela, configDoExemplo)).toEqual({ linhas: [], erros: [] });
  });

  it('as linhas do exemplo, copiadas para a aba Equipe por engano, não entram: cada uma é recusada como exemplo', async () => {
    const wb = planilhaModelo(XLSX);
    XLSX.utils.sheet_add_aoa(wb.Sheets.Equipe as XLSX.WorkSheet, EXEMPLO, { origin: 'A2' });
    const { linhas, erros } = interpretar(await ler(wb), configDoExemplo);
    expect(linhas).toEqual([]);
    expect(erros).toEqual([2, 3, 4].map(linha => ({ linha, mensagem: 'Linha de exemplo do modelo: apague esta linha antes de importar.' })));
  });

  it('a recusa do EXEMPLO não liga para maiúsculas, minúsculas, acento nem espaços no começo', () => {
    for (const nome of ['EXEMPLO – Ana', 'Exemplo – Ana', 'exemplo – Ana', ' EXEMPLO – Ana', '   Exemplo – Ana', '\tEXEMPLO – Ana', 'ÉXEMPLO – Ana']) {
      expect(ehLinhaDeExemplo(nome)).toBe(true);
    }
    expect(ehLinhaDeExemplo('Ana Exemplo')).toBe(false);
    const r = interpretar(lerCsv([
      'Nome;Função;Setor;Turno',
      'Exemplo – Ana Souza Lima;Operadora de caixa;Caixa;M',
      ' EXEMPLO – Bruno Ferreira Alves;Açougueiro;Açougue;M',
      'Ana Exemplo;Operadora de caixa;Caixa;M',
    ].join('\n')), config);
    expect(r.erros).toEqual([2, 3].map(linha => ({ linha, mensagem: 'Linha de exemplo do modelo: apague esta linha antes de importar.' })));
    expect(r.linhas.map(l => l.nome)).toEqual(['Ana Exemplo']);
  });

  it('o exemplo não traz CPF válido', () => {
    expect(EXEMPLO.every(l => ehLinhaDeExemplo(l[0] ?? ''))).toBe(true);
    expect(EXEMPLO.map(l => (l[6] ?? '').replace(/\D/g, '')).filter(Boolean).some(cpfValido)).toBe(false);
  });

  it('sem o prefixo EXEMPLO, as mesmas linhas entram (o formato do exemplo é o certo)', async () => {
    const wb = planilhaModelo(XLSX);
    const semPrefixo = EXEMPLO.map(([nome = '', ...resto]) => [nome.replace(/^EXEMPLO – /, ''), ...resto.slice(0, 5), '', resto[6] ?? '']);
    XLSX.utils.sheet_add_aoa(wb.Sheets.Equipe as XLSX.WorkSheet, semPrefixo, { origin: 'A2' });
    const { linhas, erros } = interpretar(await ler(wb), configDoExemplo);
    expect(erros).toEqual([]);
    expect(linhas.map(l => [l.nome, l.setor, l.turnoPadrao, l.telefone])).toEqual([
      ['Ana Souza Lima', 's0', 'a', '81900000001'], ['Bruno Ferreira Alves', 's1', 'f', undefined], ['Carla Dias', 's2', '', undefined],
    ]);
  });

  it('o arquivo em docs/piloto é o modelo atual', async () => {
    const arquivo = readFileSync(new URL('../../../../docs/piloto/modelo-importacao.xlsx', import.meta.url));
    const wb = XLSX.read(arquivo, { type: 'buffer' });
    expect(wb.SheetNames).toEqual([...ABAS]);
    const doCodigo = XLSX.read(arquivoDoModelo(XLSX, planilhaModelo(XLSX)), { type: 'array' });
    for (const aba of ABAS) {
      expect(XLSX.utils.sheet_to_json(wb.Sheets[aba] as XLSX.WorkSheet, { header: 1 })).toEqual(XLSX.utils.sheet_to_json(doCodigo.Sheets[aba] as XLSX.WorkSheet, { header: 1 }));
    }
    const cfb = XLSX.CFB.read(new Uint8Array(arquivo), { type: 'array' });
    const equipe = cfb.FileIndex[cfb.FullPaths.indexOf('Root Entry/xl/worksheets/sheet2.xml')];
    expect(new TextDecoder().decode(equipe?.content as Uint8Array)).toContain('<dataValidations count="4">');
    expect(await lerXlsx(arquivo.buffer.slice(arquivo.byteOffset, arquivo.byteOffset + arquivo.byteLength) as ArrayBuffer)).toEqual([[...TITULOS]]);
  });
});

describe('modelo CSV para baixar', () => {
  it('traz os títulos e uma linha de exemplo, que a importação recusa', () => {
    const r = interpretar(lerCsv(modeloCsv(config)), config);
    expect(r.linhas).toEqual([]);
    expect(r.erros).toEqual([{ linha: 2, mensagem: 'Linha de exemplo do modelo: apague esta linha antes de importar.' }]);
  });
});

describe('celular da planilha', () => {
  it('vai para Documentos (só dono e gerente leem), nunca para o cadastro', () => {
    const { gravacoes } = importar(lerCsv(CSV), []);
    const ana = gravacoes.find(g => g.dados.nome === 'Ana Souza');
    expect(ana?.telefone).toBe('81900000002');
    expect(JSON.stringify(gravacoes.map(g => g.dados))).not.toContain('81900000002');
    expect(gravacoes.find(g => g.dados.nome === 'Bruno Lima')?.telefone).toBeUndefined();
  });
});

describe('importar o mesmo arquivo duas vezes não duplica ninguém', () => {
  it('CSV: a segunda vez reconhece todos (por CPF ou por nome + função) e não grava nada', () => {
    const tabela = lerCsv(CSV);
    const primeira = importar(tabela, []);
    expect(primeira.banco).toHaveLength(4);
    expect(planejar(interpretar(tabela, config).linhas, primeira.banco, config).plano.map(i => i.tipo)).toEqual(['igual', 'igual', 'igual', 'igual']);
    const segunda = importar(tabela, primeira.banco);
    expect(segunda.gravacoes).toEqual([]);
    expect(segunda.banco).toHaveLength(4);
  });

  it('XLSX: o mesmo vale para a planilha do Excel (CPF como número perde o zero da frente e é recuperado)', async () => {
    const tabela = await lerXlsx(xlsxDe([
      ['Nome', 'Função', 'Setor', 'CPF', 'Turno'],
      ['Ana Souza', 'Operadora de caixa', 'Caixa', Number(CPF_A), 'M'],
      ['Davi Rocha', 'Operador de caixa', 'Caixa', Number(CPF_ZERO), 'M'],
      ['Bruno Lima', 'Açougueiro', 'Açougue', '', 'T'],
    ]));
    expect(interpretar(tabela, config).linhas[1]?.cpf).toBe(CPF_ZERO);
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
    { id: 'a', dados: pessoa('Ana Souza', 'Operadora de caixa', 'cx', true, true), cpf: CPF_A },
    { id: 'j1', dados: pessoa('João Silva', 'Repositor', 'cx') },
    { id: 'j2', dados: pessoa('JOÃO  SILVA', 'repositor', 'ac', false) },
  ];
  const plano = (linhas: string[], b = banco) => planejar(interpretar(lerCsv(['Nome;Função;Setor;CPF;Turno', ...linhas.map(l => `${l};M`)].join('\n')), config).linhas, b, config).plano;

  it('pelo CPF, mesmo com o nome escrito de outro jeito (e mantém a autorização de WhatsApp)', () => {
    const p = plano([`Ana Souza Lima;Operadora de caixa;Caixa;${CPF_A}`]);
    expect(p[0]).toMatchObject({ tipo: 'atualizar', id: 'a', mudancas: ['nome'] });
    expect(gravacoesDaImportacao(p, banco, {}).gravacoes[0]?.dados.consentimentoWhatsApp).toBe(true);
  });

  it('nome + função iguais mas CPF diferente do cadastrado: é outra pessoa', () => {
    expect(plano([`Ana Souza;Operadora de caixa;Caixa;${formatarCpf(CPF_B)}`])[0]?.tipo).toBe('nova');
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
    const p = plano([`Bruno Lima;Açougueiro;Açougue;${formatarCpf(CPF_B)}`], b);
    expect(p[0]).toMatchObject({ tipo: 'atualizar', id: 'b', mudancas: ['CPF'] });
    expect(gravacoesDaImportacao(p, b, {}).gravacoes[0]?.cpf).toBe(CPF_B);
  });
});

describe('relatório de erros por linha', () => {
  it('aponta a linha da planilha e o motivo, e as linhas boas seguem', () => {
    const r = interpretar(lerCsv([
      'Nome;Função;Setor;Turno;Sexo;CPF',
      'Ana;Caixa;Caixa;Manhã;F;123.456.789-00',
      ';Caixa;Caixa;M;;',
      'Bia;;Padaria;Noite;X;',
      '',
      'Carla;Fiscal;Caixa;M;;',
      'Carla;Fiscal;Caixa;M;;',
      `Duda;Fiscal;Caixa;M;;${formatarCpf(CPF_A)}`,
      `Duda 2;Fiscal;Caixa;M;;${CPF_A}`,
    ].join('\n')), config);
    expect(r.erros).toEqual([
      { linha: 2, mensagem: 'CPF inválido: confira os números.' },
      { linha: 3, mensagem: 'Falta o nome.' },
      { linha: 4, mensagem: 'Falta a função (ela ajuda a reconhecer a pessoa quando não há CPF). O setor "Padaria" não existe nesta loja. Setores: Caixa, Açougue. O turno "Noite" não existe nesta loja. Turnos: Manhã (M), Tarde (T). Sexo "X" não reconhecido. Use M, F ou deixe em branco.' },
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
    expect(cpfValido(CPF_A)).toBe(true);
    expect(cpfValido(CPF_ZERO)).toBe(true);
    expect(cpfValido(CPF_A_ERRADO)).toBe(false);
    expect(cpfValido('12345678900')).toBe(false);
    expect(cpfValido('11111111111')).toBe(false);
  });

  // 000.000.000-00 a 999.999.999-99 passam na conta dos dígitos verificadores: o validador recusa à parte.
  const REPETIDOS = Array.from({ length: 10 }, (_, d) => String(d).repeat(11));

  it('CPF: recusa as 10 sequências de dígito repetido, que passam na conta dos dígitos', () => {
    expect(REPETIDOS).toHaveLength(10);
    for (const cpf of REPETIDOS) {
      expect(cpfDeTeste(cpf.slice(0, 9))).toBe(cpf); // só a conta aceitaria
      expect(cpfValido(cpf)).toBe(false);
    }
  });

  it('importação: as 10 sequências repetidas viram "CPF inválido", com ou sem pontos', () => {
    const linhas = REPETIDOS.map((cpf, i) => `Pessoa ${i};Caixa;Caixa;M;;${i % 2 ? cpf : formatarCpf(cpf)}`);
    const r = interpretar(lerCsv(['Nome;Função;Setor;Turno;Sexo;CPF', ...linhas].join('\n')), config);
    expect(r.linhas).toEqual([]);
    expect(r.erros).toEqual(REPETIDOS.map((_, i) => ({ linha: i + 2, mensagem: 'CPF inválido: confira os números.' })));
  });

  it('CSV com vírgula, aspas e quebra de linha dentro do campo', () => {
    expect(lerCsv('Nome,Função\r\n"Silva, Ana","Caixa\nfixa"\r\n')).toEqual([['Nome', 'Função'], ['Silva, Ana', 'Caixa\nfixa']]);
  });
});

describe('atualizar pela planilha grava campo por campo', () => {
  it('um campo a mais no banco (e o id) fica de fora; o que a planilha não traz fica como estava', () => {
    // Como a tela recebe a pessoa do banco: com um campo que não está na lista das regras.
    const dados = {
      nome: 'Bruno Lima', funcao: 'Caixa', setor: 'cx', turnoPadrao: 'm', sexo: 'M' as const, consentimentoWhatsApp: true, ativo: false,
      historicoLojas: [{ ate: '2026-11-30', lojaId: 'antiga' }], diasSeguidosAntes: 2, domingosSeguidosAntes: 1, semanaDoHistorico: '2026-12-28',
      apelido: 'Bruninho', id: 'b',
    };
    const banco: Existente[] = [{ id: 'b', dados }];
    const p = planejar(interpretar(lerCsv('Nome;Função;Setor;Turno;Sexo\nBruno Lima;Caixa;Caixa;Tarde;'), config).linhas, banco, config).plano;
    expect(p[0]).toMatchObject({ tipo: 'atualizar', id: 'b' });
    expect(gravacoesDaImportacao(p, banco, {}).gravacoes).toEqual([{
      id: 'b',
      dados: {
        nome: 'Bruno Lima', funcao: 'Caixa', setor: 'cx', turnoPadrao: 't', sexo: 'M', consentimentoWhatsApp: true, ativo: true,
        historicoLojas: [{ ate: '2026-11-30', lojaId: 'antiga' }], diasSeguidosAntes: 2, domingosSeguidosAntes: 1, semanaDoHistorico: '2026-12-28',
      },
    }]);
  });

  it('pessoa sem os campos opcionais: não grava campo vazio (undefined)', () => {
    const banco: Existente[] = [{ id: 'a', dados: { nome: 'Ana', funcao: 'Caixa', setor: 'cx', turnoPadrao: 'm', sexo: 'F', consentimentoWhatsApp: false, ativo: true, historicoLojas: [] } }];
    const p = planejar(interpretar(lerCsv('Nome;Função;Setor;Turno;Sexo\nAna;Caixa;Caixa;Tarde;'), config).linhas, banco, config).plano;
    const dados = gravacoesDaImportacao(p, banco, {}).gravacoes[0]?.dados ?? {};
    expect(Object.keys(dados).sort()).toEqual(['ativo', 'consentimentoWhatsApp', 'funcao', 'historicoLojas', 'nome', 'setor', 'sexo', 'turnoPadrao']);
    expect(Object.values(dados)).not.toContain(undefined);
  });
});

describe('turno da planilha: pelo código, pelo nome, ou recusado quando é ambíguo', () => {
  // Os 4 turnos de uma loja real: T3 e T4 começam com a mesma letra no nome ("Tarde ...").
  const turnos: ConfigLoja['turnos'] = [
    { id: 't1', nome: 'Manhã longa', codigo: 'T1', inicio: '09:36', fim: '20:00', pausaMin: 120 },
    { id: 't2', nome: 'Meio', codigo: 'T2', inicio: '08:36', fim: '19:00', pausaMin: 120 },
    { id: 't3', nome: 'Tarde', codigo: 'T3', inicio: '08:00', fim: '18:24', pausaMin: 120 },
    { id: 't4', nome: 'Tarde cedo', codigo: 'T4', inicio: '07:00', fim: '17:24', pausaMin: 120 },
    { id: 'x', nome: 'T1', codigo: 'X', inicio: '07:00', fim: '15:24', pausaMin: 60 },
  ];
  const cfg: Pick<ConfigLoja, 'setores' | 'turnos'> = { setores: [{ id: 'cx', nome: 'Caixa', minimo: 1, modoMinimo: 'dia' }], turnos };

  it('acha pelo código exato, sem diferença de maiúsculas', () => {
    expect(acharTurno('T3', turnos)).toEqual({ turno: turnos[2] });
    expect(acharTurno(' t4 ', turnos)).toEqual({ turno: turnos[3] });
  });

  it('acha pelo nome quando não é código de nenhum turno', () => {
    expect(acharTurno('tarde cedo', turnos)).toEqual({ turno: turnos[3] });
    expect(acharTurno('Tarde', turnos)).toEqual({ turno: turnos[2] });
  });

  it('recusa o texto que serve para dois turnos, listando nome e código', () => {
    // "T1" é o código de "Manhã longa" e o nome do turno de código X.
    expect(acharTurno('T1', turnos)).toEqual({
      problema: 'O turno "T1" serve para mais de um turno desta loja: Manhã longa (T1), T1 (X). Escreva o código de um deles.',
    });
  });

  it('turno que não existe lista os turnos com o código', () => {
    expect(acharTurno('Noite', turnos)).toEqual({
      problema: 'O turno "Noite" não existe nesta loja. Turnos: Manhã longa (T1), Meio (T2), Tarde (T3), Tarde cedo (T4), T1 (X).',
    });
  });

  it('na importação: código vira o turno da pessoa e a linha ambígua é recusada', () => {
    const r = interpretar(lerCsv([
      'Nome;Função;Setor;Turno',
      'Ana;Caixa;Caixa;T4',
      'Bia;Caixa;Caixa;tarde',
      'Caio;Caixa;Caixa;T1',
    ].join('\n')), cfg);
    expect(r.linhas.map(l => [l.nome, l.turnoPadrao])).toEqual([['Ana', 't4'], ['Bia', 't3']]);
    expect(r.erros).toEqual([{ linha: 4, mensagem: 'O turno "T1" serve para mais de um turno desta loja: Manhã longa (T1), T1 (X). Escreva o código de um deles.' }]);
  });

  it('o modelo CSV traz o código do primeiro turno no exemplo', () => {
    expect(modeloCsv(cfg).split('\r\n')[1]).toContain(';Caixa;T1;');
  });
});

describe('coluna Tipo: fixa ou folguista', () => {
  it('Folguista (ou Extra, Diarista) entra como folguista, sem setor nem turno obrigatórios; vazio é fixa', () => {
    const r = interpretar(lerCsv([
      'Nome;Função;Setor;Turno;Tipo',
      'Zeca Lima;Operador de caixa;;;Folguista',
      'Lia Souza;Repositora;Caixa;T;extra',
      'Ana Fixa;Caixa;Caixa;M;',
      'Dora;Caixa;Caixa;M;Temporária',
    ].join('\n')), config);
    expect(r.linhas.map(l => [l.nome, l.tipo, l.setor, l.turnoPadrao])).toEqual([
      ['Zeca Lima', 'folguista', '', ''], ['Lia Souza', 'folguista', 'cx', 't'], ['Ana Fixa', undefined, 'cx', 'm'],
    ]);
    expect(r.erros).toEqual([{ linha: 5, mensagem: 'Tipo "Temporária" não reconhecido. Use Fixa ou Folguista (ou deixe em branco para fixa).' }]);
    const { gravacoes } = importar(lerCsv('Nome;Função;Setor;Tipo;Turno\nZeca Lima;Operador de caixa;;Folguista;\nAna Fixa;Caixa;Caixa;;M\n'), []);
    expect(gravacoes.map(g => [g.dados.nome, g.dados.tipo, g.dados.setor])).toEqual([['Zeca Lima', 'folguista', ''], ['Ana Fixa', 'fixa', 'cx']]);
  });

  it('fixa sem setor continua recusada (só o folguista pode ficar sem setor)', () => {
    const r = planejar(interpretar(lerCsv('Nome;Função;Setor;Tipo\nAna;Caixa;;Fixa\n'), config).linhas, [], config);
    expect(r.erros).toEqual([{ linha: 2, mensagem: 'Falta o setor. (Só o folguista pode ficar sem setor: escreva Folguista na coluna Tipo.)' }]);
  });

  it('atualizar: a coluna muda o tipo; vazia ou ausente, o tipo de antes fica', () => {
    const zeca: Existente = { id: 'z', dados: { nome: 'Zeca Lima', funcao: 'Operador de caixa', setor: 'cx', turnoPadrao: 'm', sexo: 'M', consentimentoWhatsApp: false, ativo: true, historicoLojas: [], tipo: 'folguista' } };
    const ana: Existente = { id: 'a', dados: { nome: 'Ana Souza', funcao: 'Caixa', setor: 'cx', turnoPadrao: 'm', sexo: 'F', consentimentoWhatsApp: false, ativo: true, historicoLojas: [] } };
    const r = planejar(interpretar(lerCsv('Nome;Função;Setor;Turno;Sexo;Tipo\nZeca Lima;Operador de caixa;Caixa;M;M;\nAna Souza;Caixa;Caixa;M;F;Folguista\n'), config).linhas, [zeca, ana], config).plano;
    expect(r.map(i => [i.tipo, 'mudancas' in i ? i.mudancas : []])).toEqual([['igual', []], ['atualizar', ['passa a folguista']]]);
    const { gravacoes } = gravacoesDaImportacao(r, [zeca, ana], {});
    expect(gravacoes.map(g => [g.id, g.dados.tipo])).toEqual([['a', 'folguista']]);
    const semColuna = planejar(interpretar(lerCsv('Nome;Função;Setor;Turno;Sexo\nZeca Lima;Operador de caixa;Caixa;M;M\n'), config).linhas, [zeca], config).plano;
    expect(semColuna[0]?.tipo).toBe('igual');
  });

  it('o modelo tem a coluna Tipo no fim (os títulos antigos não mudam de lugar)', () => {
    expect(TITULOS).toEqual(['Nome', 'Função', 'Setor', 'Turno', 'Sexo', 'Celular', 'CPF', 'Tipo']);
  });
});

describe('turnos só para alguns setores (Turno.setores)', () => {
  const t = (id: string, setores?: string[]) => ({ id, nome: `Turno ${id}`, codigo: id.toUpperCase(), inicio: '07:00', fim: '15:20', pausaMin: 60, ...(setores ? { setores } : {}) });
  const cfg = (liberado: boolean) => ({
    setores: [{ id: 'cx', nome: 'Caixa', minimo: 1, modoMinimo: 'dia' as const }, { id: 'ac', nome: 'Açougue', minimo: 1, modoMinimo: 'turno' as const }],
    turnos: liberado ? [t('t1', ['cx']), t('t2'), t('t3', ['ac'])] : [t('t1'), t('t2'), t('t3')],
  });
  type Cfg = ReturnType<typeof cfg>;
  /** O caminho da tela: ler, conferir e reconhecer quem já está cadastrado. */
  const previa = (linhas: string[][], c: Cfg, banco: Existente[] = [], titulos = ['Nome', 'Função', 'Setor', 'Turno']) => {
    const r = interpretar([titulos, ...linhas], c);
    const p = planejar(r.linhas, banco, c);
    return { plano: p.plano, erros: [...r.erros, ...p.erros], linhas: p.plano.map(x => x.linha) };
  };
  const ler = (turno: string, liberado = true) => previa([['Ana Souza', 'Açougueira', 'Açougue', turno]], cfg(liberado));
  const MAIS_DE_UM = 'Informe o turno: este setor tem mais de um turno.';
  it('turno que não atende o setor: grava como está na planilha, com aviso na prévia', () => {
    const r = ler('T1');
    expect(r.erros).toEqual([]);
    expect(r.linhas[0]).toMatchObject({ turnoPadrao: 't1', aviso: 'O turno Turno t1 (T1) não atende o setor Açougue. Turnos do setor: Turno t2 (T2), Turno t3 (T3).' });
    expect(ler('T3').linhas[0]).not.toHaveProperty('aviso');
  });
  it('pessoa nova, turno em branco com mais de um turno para o setor: recusada, com o número da linha (nunca o primeiro em silêncio)', () => {
    const recusa = [{ linha: 2, mensagem: MAIS_DE_UM }];
    expect(ler('')).toEqual({ plano: [], linhas: [], erros: recusa });
    // Sem setores escolhidos nos turnos, todos atendem: também recusa.
    expect(ler('', false)).toEqual({ plano: [], linhas: [], erros: recusa });
    expect(ler('T1', false).linhas[0]).not.toHaveProperty('aviso');
  });
  it('pessoa nova, turno em branco com um turno só para o setor: usa esse; as outras linhas da planilha seguem', () => {
    const c = cfg(true);
    const soUm = { ...c, turnos: [t('t1', ['cx']), t('t2', ['cx']), t('t3', ['ac'])] };
    const r = previa([['Ana Souza', 'Açougueira', 'Açougue', ''], ['Bia Lima', 'Operadora', 'Caixa', ''], ['Caio Reis', 'Operador', 'Caixa', 'T2']], soUm);
    expect(r.linhas.map(l => [l.nome, l.turnoPadrao])).toEqual([['Ana Souza', 't3'], ['Caio Reis', 't2']]);
    expect(r.erros).toEqual([{ linha: 3, mensagem: MAIS_DE_UM }]);
    expect(previa([['Ana Souza', 'Açougueira', 'Açougue', '']], { ...c, turnos: [t('t1')] }).linhas[0]?.turnoPadrao).toBe('t1');
  });
  it('pessoa nova num setor que nenhum turno atende: recusada, e diz por quê; folguista em branco passa', () => {
    const c = { ...cfg(true), turnos: [t('t1', ['cx']), t('t2', ['cx'])] };
    const r = previa([['Ana Souza', 'Açougueira', 'Açougue', '', ''], ['Zeca Lima', 'Açougueiro', 'Açougue', '', 'Folguista']], c, [], ['Nome', 'Função', 'Setor', 'Turno', 'Tipo']);
    expect(r.erros).toEqual([{ linha: 2, mensagem: 'Informe o turno: nenhum turno atende este setor.' }]);
    expect(r.linhas.map(l => [l.nome, l.turnoPadrao])).toEqual([['Zeca Lima', '']]);
  });

  describe('pessoa já cadastrada: Setor, Turno e Tipo em branco ficam como estão', () => {
    const pessoa = (id: string, nome: string, mais: Partial<Existente['dados']> = {}, resto: Partial<Existente> = {}): Existente => ({
      id, dados: { nome, funcao: 'Açougueira', setor: 'ac', turnoPadrao: 't3', sexo: 'F', consentimentoWhatsApp: true, ativo: true, historicoLojas: [], ...mais }, ...resto });
    const ana = pessoa('a', 'Ana Souza', {}, { telefone: '81900000001' });
    const zeca = pessoa('z', 'Zeca Lima', { tipo: 'folguista', setor: '', turnoPadrao: '' }, { telefone: '81900000002' });
    const gravar = (r: ReturnType<typeof previa>, banco: Existente[], escolhas = {}) => gravacoesDaImportacao(r.plano, banco, escolhas);

    it('Turno em branco: atualiza o celular e mantém o turno, e a prévia diz isso', () => {
      const r = previa([['Ana Souza', 'Açougueira', 'Açougue', '', '(81) 90000-0009', '']], cfg(true), [ana], ['Nome', 'Função', 'Setor', 'Turno', 'Celular', 'Tipo']);
      expect(r.erros).toEqual([]);
      expect(r.plano[0]).toMatchObject({ tipo: 'atualizar', id: 'a', mudancas: ['telefone'], fica: ['turno: fica como está (Turno t3)', 'tipo: fica como está (fixa)'] });
      const [g] = gravar(r, [ana]).gravacoes;
      expect(g).toMatchObject({ id: 'a', telefone: '81900000009', dados: { ...ana.dados } });
      expect(g?.dados).not.toHaveProperty('tipo');
    });
    it('planilha sem a coluna Turno: atualiza os cadastrados e recusa só os novos de setor com mais de um turno', () => {
      const c = { ...cfg(true), turnos: [t('t1', ['cx']), t('t2', ['ac']), t('t3', ['ac'])] };
      const r = previa([['Ana Souza', 'Açougueira', 'Açougue', '81900000009'], ['Bia Nova', 'Açougueira', 'Açougue', ''], ['Caio Novo', 'Operador', 'Caixa', '']], c, [ana], ['Nome', 'Função', 'Setor', 'Celular']);
      expect(r.erros).toEqual([{ linha: 3, mensagem: MAIS_DE_UM }]);
      expect(gravar(r, [ana]).gravacoes.map(g => [g.id, g.dados.nome, g.dados.turnoPadrao, g.telefone])).toEqual([['a', 'Ana Souza', 't3', '81900000009'], [undefined, 'Caio Novo', 't1', undefined]]);
    });
    it('folguista cadastrado com Tipo, Turno e Setor em branco: atualiza sem erro e continua folguista', () => {
      const r = previa([['Zeca Lima', 'Açougueira', '', '', '', '81900000009']], cfg(true), [zeca], ['Nome', 'Função', 'Setor', 'Turno', 'Tipo', 'Celular']);
      expect(r.erros).toEqual([]);
      expect(r.plano[0]).toMatchObject({ tipo: 'atualizar', mudancas: ['telefone'], fica: ['setor: fica como está (sem setor)', 'turno: fica como está (sem turno)', 'tipo: fica como está (folguista)'] });
      expect(gravar(r, [zeca]).gravacoes[0]?.dados).toEqual(zeca.dados);
      // Com setor e turno preferidos: também ficam.
      const lia = pessoa('l', 'Lia Reis', { tipo: 'folguista', setor: 'cx', turnoPadrao: 't1' });
      expect(previa([['Lia Reis', 'Açougueira', '', '']], cfg(true), [lia]).plano[0]).toMatchObject({ tipo: 'igual', linha: { setor: 'cx', turnoPadrao: 't1' } });
    });
    it('fixo com Setor, Turno e Tipo em branco: atualiza só o celular', () => {
      const r = previa([['Ana Souza', 'Açougueira', '', '', '', '81900000009']], cfg(true), [ana], ['Nome', 'Função', 'Setor', 'Turno', 'Tipo', 'Celular']);
      expect(r.erros).toEqual([]);
      expect(r.plano[0]).toMatchObject({ tipo: 'atualizar', id: 'a', mudancas: ['telefone'], fica: ['setor: fica como está (Açougue)', 'turno: fica como está (Turno t3)', 'tipo: fica como está (fixa)'] });
      expect(gravar(r, [ana]).gravacoes).toEqual([{ id: 'a', telefone: '81900000009', dados: ana.dados }]);
    });
    it('planilha só com Nome, Função e Celular: atualiza fixos e folguistas; recusa só os novos', () => {
      const banco = [ana, zeca, pessoa('b', 'Bruno Lima', { setor: 'cx', turnoPadrao: 't1' })];
      const novo = ['Nina Nova', 'Açougueira', '81900000014'];
      const linhas = [['Ana Souza', 'Açougueira', '81900000011'], ['Zeca Lima', 'Açougueira', '81900000012'], ['Bruno Lima', 'Açougueira', '81900000013'], novo];
      const r = previa(linhas, cfg(true), banco, ['Nome', 'Função', 'Celular']);
      expect(r.erros).toEqual([{ linha: 5, mensagem: 'Falta o setor. (Só o folguista pode ficar sem setor: escreva Folguista na coluna Tipo.)' }]);
      expect(gravar(r, banco).gravacoes).toEqual(banco.map((e, i) => ({ id: e.id, telefone: `8190000001${i + 1}`, dados: e.dados })));
      // Loja com um setor só: a pessoa nova já tem setor, mas ele tem mais de um turno.
      const c = cfg(false);
      const umSetor = { ...c, setores: c.setores.slice(1) };
      expect(previa([novo], umSetor, banco, ['Nome', 'Função', 'Celular']).erros).toEqual([{ linha: 2, mensagem: MAIS_DE_UM }]);
    });
    it('setor em branco e turno escrito que não atende o setor que fica: grava, com o aviso', () => {
      const r = previa([['Ana Souza', 'Açougueira', '', 'T1']], cfg(true), [ana]);
      expect(r.erros).toEqual([]);
      expect(r.plano[0]).toMatchObject({ mudancas: ['turno'], linha: { setor: 'ac', turnoPadrao: 't1', aviso: 'O turno Turno t1 (T1) não atende o setor Açougue. Turnos do setor: Turno t2 (T2), Turno t3 (T3).' } });
    });
    it('setor que a loja não tem mais: fica como está, e a prévia avisa', () => {
      const velha = pessoa('v', 'Vera Dias', { setor: 'antigo' });
      const r = previa([['Vera Dias', 'Açougueira', '', 'T1']], cfg(true), [velha]);
      expect(r.plano[0]).toMatchObject({ linha: { setor: 'antigo' }, fica: ['setor: fica como está (um setor que a loja não tem mais)', 'tipo: fica como está (fixa)'] });
      expect(r.linhas[0]).not.toHaveProperty('aviso');
    });
    it('turno que a loja arquivou: fica como está, e a prévia avisa que a loja não tem mais', () => {
      const velha = pessoa('v', 'Vera Dias', { turnoPadrao: 'antigo' });
      const r = previa([['Vera Dias', 'Açougueira', 'Açougue', '']], cfg(true), [velha]);
      expect(r.plano[0]).toMatchObject({ tipo: 'igual', linha: { turnoPadrao: 'antigo' }, fica: ['turno: fica como está (um turno que a loja não tem mais)', 'tipo: fica como está (fixa)'] });
    });
    it('muda o setor com o Turno em branco: o turno fica, com aviso se não atende o setor novo', () => {
      const r = previa([['Ana Souza', 'Açougueira', 'Caixa', '']], cfg(true), [ana]);
      expect(r.plano[0]).toMatchObject({ mudancas: ['setor'], linha: { turnoPadrao: 't3', aviso: 'O turno Turno t3 (T3) não atende o setor Caixa. Turnos do setor: Turno t1 (T1), Turno t2 (T2).' } });
    });
    it('folguista sem turno que passa a Fixa: precisa do turno, como pessoa nova', () => {
      const r = previa([['Zeca Lima', 'Açougueira', 'Açougue', '', 'Fixa']], cfg(true), [zeca], ['Nome', 'Função', 'Setor', 'Turno', 'Tipo']);
      expect(r).toMatchObject({ plano: [], erros: [{ linha: 2, mensagem: MAIS_DE_UM }] });
    });
    it('duas pessoas possíveis: quem já está cadastrada mantém o turno dela; "nova" sem turno não grava', () => {
      const banco = [ana, pessoa('b', 'Ana Souza', { turnoPadrao: 't2' })];
      const r = previa([['Ana Souza', 'Açougueira', 'Açougue', '', '81900000009']], cfg(true), banco, ['Nome', 'Função', 'Setor', 'Turno', 'Celular']);
      expect(r.erros).toEqual([]);
      expect(r.plano[0]).toMatchObject({ tipo: 'duvida', respostas: { nova: { problema: MAIS_DE_UM } } });
      expect(gravar(r, banco, { 2: 'b' }).gravacoes[0]).toMatchObject({ id: 'b', dados: { turnoPadrao: 't2' } });
      expect(gravar(r, banco, { 2: 'nova' })).toEqual({ gravacoes: [], semResposta: [2] });
    });
  });
});
