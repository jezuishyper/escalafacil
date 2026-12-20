import type { PacoteRegras } from '@escalafacil/motor';
import type { ConfigLoja } from '@escalafacil/tipos';
import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import { interpretar, lerXlsx } from '../equipe/importacao.js';
import { ABAS, arquivoDoModelo, listasDaEquipe, planilhaModelo, TITULOS } from '../equipe/modelo-planilha.js';
import { abaLoja, CABECALHOS, lerAbaLoja, lerHora, lerXlsxLoja, planejarConfig, POSICOES, type PessoaDaLoja } from './importar-config.js';
import { configParaSalvar } from './salvar-config.js';

/** Pacote da fase de hoje (42h, 8h24 por dia), como na semente (scripts/sementes/regras.ts). */
const PACOTE: PacoteRegras = {
  id: '2026-12-42h', versao: 1, inicio: '2026-12-16', fim: '2027-12-15',
  limiteSemanalMin: 42 * 60, limiteDiarioMin: 8 * 60 + 24, divisorSalarioHora: 210, folgasPorSemana: 2, maxDiasSeguidos: 6,
  descansoMin: { semFolga: 660, umaFolga: 2100, duasFolgas: 3540 },
  domingosSeguidos: { homemComercio: 2, homemServicos: 3, mulher: 1, naoInformado: 1 },
  pausa: { acimaDeMinCurta: 240, pausaCurtaMin: 15, acimaDeMinLonga: 360, pausaLongaMin: 60, pausaMaximaMin: 120 },
};

/** Como a Loja 1 do Santana estava no prod em 20/12: horário com pausa em dois turnos, M e T. */
const santana = (): ConfigLoja => ({
  dias: Array.from({ length: 7 }, (_, dia) => ({ dia, aberto: dia < 6, inicio: '07:00', fim: '20:00' })),
  turnos: [
    { id: 'm', nome: 'Manhã', codigo: 'M', inicio: '09:36', fim: '13:00', pausaMin: 30 },
    { id: 't', nome: 'Tarde', codigo: 'T', inicio: '15:00', fim: '20:00', pausaMin: 30 },
  ],
  modo: 'unico',
  setores: [
    { id: 'cx', nome: 'Caixa', minimo: 1, modoMinimo: 'dia' },
    { id: 'fi', nome: 'Fiscal', minimo: 1, modoMinimo: 'dia' },
    { id: 'ad', nome: 'Administrativo', minimo: 1, modoMinimo: 'dia' },
  ],
  feriados: [{ id: 'n1', data: '2026-12-25', nome: 'Natal', regra: 'CLOSED', abrangencia: 'NACIONAL' }],
  turnosArquivados: [],
  pacoteRegras: '2026-12',
  anteciparFase40h: false,
  historico: [],
});
const equipe = (n: number, setor: string, turno: string): PessoaDaLoja[] => Array.from({ length: n }, () => ({ ativo: true, setor, turnoPadrao: turno }));
let seq = 0;
const novoId = (p: string) => `${p}_novo${++seq}`;
const planejar = (atual: ConfigLoja, tabela: string[][], gente: PessoaDaLoja[] = []) => {
  const lida = lerAbaLoja(tabela);
  expect(lida.erros).toEqual([]);
  return planejarConfig(atual, lida.lida, { pacote: PACOTE, equipe: gente, novoId });
};

/** A aba Loja como o Jezuis vai preencher: T1 a T4 com 120 min, 07:00 às 20:00 e domingo fechado. */
const ABA_SANTANA: string[][] = [
  ['Configuração da loja – Loja 1'],
  [],
  ['HORÁRIO DE FUNCIONAMENTO'],
  [...CABECALHOS.horario],
  ['Todos os dias', '07:00', '20:00', ''],
  ['Segunda', '', '', 'Não'], ['Terça', '', '', 'Não'], ['Quarta', '', '', 'Não'], ['Quinta', '', '', 'Não'],
  ['Sexta', '', '', 'Não'], ['Sábado', '', '', 'Não'], ['Domingo', '', '', 'Sim'],
  [],
  ['TURNOS (de 1 a 4)'],
  [...CABECALHOS.turnos],
  ['T1', 'Fechamento', '09:36', '20:00', '120'],
  ['T2', 'Intermediário', '08:36', '19:00', '120'],
  ['T3', 'Atendimento', '08:00', '18:24', '120'],
  ['T4', 'Abertura', '07:00', '17:24', '120'],
  [],
  ['SETORES'],
  [...CABECALHOS.setores],
  ['Caixa', '2', 'por dia'],
  ['Fiscal', '0', ''],
  ['Administrativo', '0', 'por dia'],
  ['Açougue', '1', 'por dia'],
];

describe('importar configuração: leitura da aba Loja', () => {
  it('horas em vários jeitos de escrever', () => {
    expect(['07:00', '7:00', '7h', '7h00', '0700', '07:00:00', '9:36'].map(lerHora)).toEqual(['07:00', '07:00', '07:00', '07:00', '07:00', '07:00', '09:36']);
    expect(['25:00', '7:60', 'sete', '7.5', ''].map(lerHora)).toEqual([null, null, null, null, null]);
  });

  it('lê as 3 partes: "Todos os dias" vale para os dias abertos e o domingo fica fechado', () => {
    const { lida, erros } = lerAbaLoja(ABA_SANTANA);
    expect(erros).toEqual([]);
    expect(lida.dias).toEqual([0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: dia < 6, inicio: '07:00', fim: '20:00' })));
    expect(lida.turnos?.map(t => [t.codigo, t.nome, t.inicio, t.fim, t.pausaMin])).toEqual([
      ['T1', 'Fechamento', '09:36', '20:00', 120], ['T2', 'Intermediário', '08:36', '19:00', 120], ['T3', 'Atendimento', '08:00', '18:24', 120], ['T4', 'Abertura', '07:00', '17:24', 120],
    ]);
    expect(lida.setores?.map(x => [x.nome, x.minimo, x.modoMinimo])).toEqual([['Caixa', 2, 'dia'], ['Fiscal', 0, 'dia'], ['Administrativo', 0, 'dia'], ['Açougue', 1, 'dia']]);
  });

  it('um dia com horário próprio passa por cima do "Todos os dias"; um turno único também serve', () => {
    const { lida, erros } = lerAbaLoja([
      [...CABECALHOS.horario], ['Todos os dias', '7:00', '20:00'], ['Sábado', '08:00', '14:00', 'não'], ['Domingo', '', '', 'Sim'],
      [...CABECALHOS.turnos], ['U', 'Único', '7:00', '15:20', '60'],
    ]);
    expect(erros).toEqual([]);
    expect(lida.dias?.[5]).toEqual({ dia: 5, aberto: true, inicio: '08:00', fim: '14:00' });
    expect(lida.dias?.[0]).toEqual({ dia: 0, aberto: true, inicio: '07:00', fim: '20:00' });
    expect(lida.turnos).toHaveLength(1);
    expect(lida.setores).toBeUndefined(); // sem a parte: os setores ficam como estão
  });

  it('erros com a linha: hora inválida, fechamento antes da abertura, dia faltando, pausa e tipo de mínimo', () => {
    const { erros } = lerAbaLoja([
      [...CABECALHOS.horario], ['Segunda', '07:00', '20:00'], ['Terça', '20:00', '07:00'], ['Quarta', 'sete', '20:00'],
      [...CABECALHOS.turnos], ['T1', 'Abertura', '07:00', '15:20', '200'], ['', 'Sem código', '08:00', '16:00', '60'],
      [...CABECALHOS.setores], ['Caixa', 'dois', 'por dia'], ['Fiscal', '1', 'por semana'],
    ]);
    expect(erros.join('\n')).toContain('Linha 3 (Terça): o fechamento (07:00) precisa ser depois da abertura (20:00).');
    expect(erros.join('\n')).toContain('Linha 4: "sete" não é uma hora.');
    expect(erros.join('\n')).toContain('Horário: faltam Quinta, Sexta, Sábado, Domingo.');
    expect(erros.join('\n')).toContain('Linha 6 (turno Abertura): pausa "200" inválida');
    expect(erros.join('\n')).toContain('Linha 7 (turno Sem código): preencha o código');
    expect(erros.join('\n')).toContain('Linha 9 (setor Caixa): mínimo "dois" inválido');
    expect(erros.join('\n')).toContain('Linha 10 (setor Fiscal): no tipo de mínimo, escreva "por dia" ou "por turno".');
  });

  it('mais de 4 turnos é recusado; sem nenhuma parte, explica o formato', () => {
    const cinco = lerAbaLoja([[...CABECALHOS.turnos], ...[1, 2, 3, 4, 5].map(i => [`T${i}`, `Turno ${i}`, '07:00', '15:20', '60'])]);
    expect(cinco.erros).toContain('Turnos: a planilha aceita de 1 a 4 turnos (veio 5). Para mais turnos, use a tela Loja.');
    expect(lerAbaLoja([['Nome', 'Função'], ['Ana', 'Caixa']]).erros[0]).toContain('precisa de pelo menos uma das partes');
  });
});

describe('importar configuração: conferir antes de gravar', () => {
  it('turno acima de 8h24 por dia, pausa abaixo da CLT e código repetido: não há plano, só os erros', () => {
    const r = planejar(santana(), [
      [...CABECALHOS.turnos],
      ['T1', 'Longo', '07:00', '17:30', '60'], // 9h30 de trabalho
      ['T2', 'Sem pausa', '08:00', '15:00', '15'], // 6h45 com 15 min
      ['t2', 'Repetido', '09:00', '13:00', '0'],
    ]);
    expect(r.plano).toBeNull();
    expect(r.erros.join('\n')).toContain('Linha 2: O turno Longo tem 9h30 de trabalho. O limite é 8h24 por dia.');
    expect(r.erros.join('\n')).toContain('Linha 3: O turno Sem pausa tem 6h45 de trabalho e 15 min de pausa.');
    expect(r.erros.join('\n')).toContain('Os turnos Sem pausa e Repetido têm o mesmo código "T2"');
  });

  it('pausa acima de 2h (sem acordo coletivo) é recusada', () => {
    const r = planejar(santana(), [[...CABECALHOS.turnos], ['T1', 'Partido', '07:00', '19:00', '180']]);
    expect(r.erros.join('\n')).toContain('Sem acordo coletivo, o máximo é 2h');
  });

  it('setor repetido na planilha é recusado', () => {
    const r = planejar(santana(), [[...CABECALHOS.setores], ['Caixa', '1'], ['caixa', '2']]);
    expect(r.plano).toBeNull();
    expect(r.erros).toEqual(['Linha 3: o setor "caixa" já está na linha 2.']);
  });
});

describe('importar configuração: o caso da Loja 1 do Santana', () => {
  it('T1 a T4 entram, Manhã e Tarde vão para os arquivados (22 pessoas na Manhã), setores reconhecidos pelo nome', () => {
    seq = 0;
    const gente = [...equipe(20, 'cx', 'm'), ...equipe(2, 'fi', 'm')];
    const r = planejar(santana(), ABA_SANTANA, gente);
    expect(r.erros).toEqual([]);
    const p = r.plano;
    if (!p) throw new Error('sem plano');
    expect(p.dias).toEqual([]); // já era 07:00 às 20:00, domingo fechado
    expect(p.turnos?.map(t => [t.tipo, t.turno.codigo])).toEqual([['novo', 'T1'], ['novo', 'T2'], ['novo', 'T3'], ['novo', 'T4'], ['arquivado', 'M'], ['arquivado', 'T']]);
    expect(p.turnos?.filter(t => t.tipo === 'arquivado').map(t => ('pessoas' in t ? t.pessoas : -1))).toEqual([22, 0]);
    expect(p.setores?.map(x => [x.tipo, x.setor.nome, x.setor.id])).toEqual([
      ['alterado', 'Caixa', 'cx'], ['alterado', 'Fiscal', 'fi'], ['alterado', 'Administrativo', 'ad'], ['novo', 'Açougue', 's_novo5'],
    ]);
    expect(p.nova.turnos.map(t => t.id)).toEqual(['t_novo1', 't_novo2', 't_novo3', 't_novo4']);
    expect(p.nova.feriados).toEqual(santana().feriados); // feriados e regras não mudam
    expect(p.nada).toBe(false);

    // Gravar passa pelo mesmo caminho do "Salvar mudanças": M e T ficam nos arquivados (escalas antigas continuam).
    const gravada = configParaSalvar(santana(), p.nova, '2026-12-20');
    expect(gravada.turnosArquivados.map(t => t.codigo)).toEqual(['M', 'T']);
    expect(gravada.historico).toEqual([{ ate: '2026-12-20', dias: santana().dias, turnos: santana().turnos, modo: 'unico' }]);
  });

  it('a prévia mostra só os dias que mudam', () => {
    const r = planejar(santana(), [[...CABECALHOS.horario], ['Todos os dias', '07:00', '20:00'], ['Sábado', '08:00', '14:00'], ['Domingo', '08:00', '12:00', 'Não']]);
    expect(r.plano?.dias).toEqual([{ dia: 5, antes: '07:00 às 20:00', depois: '08:00 às 14:00' }, { dia: 6, antes: 'Fechada', depois: '08:00 às 12:00' }]);
    expect(r.plano?.turnos).toBeNull();
    expect(r.plano?.nova.turnos).toEqual(santana().turnos);
  });

  it('importar a mesma planilha de novo não muda nada', () => {
    seq = 0;
    const primeira = planejar(santana(), ABA_SANTANA).plano;
    if (!primeira) throw new Error('sem plano');
    const depois = configParaSalvar(santana(), primeira.nova, '2026-12-20');
    const segunda = planejar(depois, ABA_SANTANA).plano;
    expect(segunda?.nada).toBe(true);
    expect(segunda?.nova.turnos.map(t => t.id)).toEqual(depois.turnos.map(t => t.id));
  });

  it('turno é reconhecido pelo código e, sem código igual, pelo nome; o arquivado volta com o mesmo id', () => {
    const atual: ConfigLoja = { ...santana(), turnosArquivados: [{ id: 'velho', nome: 'Abertura', codigo: 'A', inicio: '07:00', fim: '15:20', pausaMin: 60 }] };
    const r = planejar(atual, [
      [...CABECALHOS.turnos],
      ['M', 'Manhã cedo', '07:00', '15:20', '60'], // mesmo código, nome novo
      ['TA', 'Tarde', '12:00', '20:00', '60'], // código novo, mesmo nome
      ['A1', 'Abertura', '06:00', '14:20', '60'], // nome de um arquivado: volta
    ]);
    expect(r.plano?.turnos?.map(t => [t.tipo, t.turno.id])).toEqual([['alterado', 'm'], ['alterado', 't'], ['volta', 'velho']]);
    const gravada = configParaSalvar(atual, r.plano?.nova ?? atual, '2026-12-20');
    expect(gravada.turnosArquivados).toEqual([]);
  });

  it('nunca apaga setor com pessoas: fora da planilha, fica; sem ninguém, sai', () => {
    const r = planejar(santana(), [[...CABECALHOS.setores], ['Caixa', '2']], [...equipe(3, 'fi', 'm'), { ativo: false, setor: 'ad', turnoPadrao: 'm' }]);
    expect(r.plano?.setores?.map(x => [x.tipo, x.setor.nome])).toEqual([['alterado', 'Caixa'], ['mantido', 'Fiscal'], ['tirado', 'Administrativo']]);
    expect(r.plano?.nova.setores.map(x => x.id)).toEqual(['cx', 'fi']);
  });

  it('mínimo por turno com 2 turnos ou mais liga o modo por turno; com 1 turno, fica por dia', () => {
    const dois = planejar(santana(), [[...CABECALHOS.setores], ['Caixa', '1', 'por turno'], ['Fiscal', '1'], ['Administrativo', '0']]);
    expect(dois.plano?.modo).toEqual({ antes: 'unico', depois: 'turnos' });
    const um = planejar(santana(), [[...CABECALHOS.turnos], ['U', 'Único', '07:00', '15:20', '60'], [...CABECALHOS.setores], ['Caixa', '1', 'por turno']]);
    expect(um.plano?.nova.modo).toBe('unico');
  });
});

describe('modelo: uma planilha com as abas Loja, Equipe e Como preencher', () => {
  const ler = (bytes: Uint8Array) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;

  it('a aba Loja vem com a configuração atual da loja e importa de volta sem mudança', async () => {
    const atual = santana();
    const bytes = arquivoDoModelo(XLSX, planilhaModelo(XLSX, { nomeLoja: 'Loja 1', config: atual }));
    const wb = XLSX.read(bytes, { type: 'array' });
    expect(wb.SheetNames).toEqual([...ABAS]);
    const loja = wb.Sheets.Loja as XLSX.WorkSheet;
    expect(loja[`A${POSICOES.turnos[0]}`]?.v).toBe('M');
    expect(loja[`A${POSICOES.setores[0]}`]?.v).toBe('Caixa');
    const r = planejar(atual, await lerXlsxLoja(ler(bytes)));
    expect(r.plano?.nada).toBe(true);
  });

  it('na aba Equipe, Setor e Turno são listas que apontam para a aba Loja, Sexo é M/F e Tipo é Fixa/Folguista', () => {
    const bytes = arquivoDoModelo(XLSX, planilhaModelo(XLSX, { config: santana() }));
    const cfb = XLSX.CFB.read(bytes, { type: 'array' });
    const aba = cfb.FileIndex[cfb.FullPaths.indexOf('Root Entry/xl/worksheets/sheet2.xml')];
    const xml = new TextDecoder().decode(aba?.content as Uint8Array);
    expect(xml).toContain('<dataValidations count="4">');
    expect(xml).toContain(`sqref="C2:C600"><formula1>Loja!$A$${POSICOES.setores[0]}:$A$${POSICOES.setores[1]}</formula1>`);
    expect(xml).toContain(`sqref="D2:D600"><formula1>Loja!$A$${POSICOES.turnos[0]}:$A$${POSICOES.turnos[1]}</formula1>`);
    expect(xml).toContain('sqref="E2:E600"><formula1>&quot;M,F&quot;</formula1>');
    expect(xml).toContain('sqref="H2:H600"><formula1>&quot;Fixa,Folguista&quot;</formula1>');
    // Ordem do XML: as listas depois dos dados (o Excel recusa o arquivo com a ordem errada).
    expect(xml.indexOf('</sheetData>')).toBeLessThan(xml.indexOf('<dataValidations'));
    expect(listasDaEquipe().map(l => l.coluna)).toEqual(['C', 'D', 'E', 'H']);
    expect(TITULOS.slice(2, 5)).toEqual(['Setor', 'Turno', 'Sexo']);
    expect(TITULOS[7]).toBe('Tipo');
  });

  it('a equipe preenchida com os códigos da lista importa na tela Equipe', async () => {
    seq = 0;
    const atual = configParaSalvar(santana(), planejar(santana(), ABA_SANTANA).plano?.nova ?? santana(), '2026-12-20');
    const wb = planilhaModelo(XLSX, { config: atual });
    XLSX.utils.sheet_add_aoa(wb.Sheets.Equipe as XLSX.WorkSheet, [['Ana Souza', 'Operadora de caixa', 'Caixa', 'T4', 'F'], ['Bruno Lima', 'Fiscal', 'Fiscal', 'T1', 'M']], { origin: 'A2' });
    const tabela = await lerXlsx(ler(arquivoDoModelo(XLSX, wb)));
    const r = interpretar(tabela, atual);
    expect(r.erros).toEqual([]);
    expect(r.linhas.map(l => [l.nome, l.setor, l.turnoPadrao])).toEqual([['Ana Souza', 'cx', 't_novo4'], ['Bruno Lima', 'fi', 't_novo1']]);
  });

  it('loja com mais de 4 turnos: o modelo avisa que os de fora vão para os arquivados', () => {
    const muitos = { ...santana(), turnos: [1, 2, 3, 4, 5, 6].map(i => ({ id: `t${i}`, nome: `Turno ${i}`, codigo: `T${i}`, inicio: '07:00', fim: '15:20', pausaMin: 60 })) };
    const linhas = abaLoja('X', muitos);
    expect(linhas[POSICOES.turnosTitulo - 1]?.[0]).toContain('a loja tem 6 turnos e a planilha leva 4');
    expect(lerAbaLoja(linhas).lida.turnos).toHaveLength(4);
  });

  it('hora gravada pelo Excel como hora (número com formato) também é lida', async () => {
    const ws = XLSX.utils.aoa_to_sheet([[...CABECALHOS.turnos], ['T1', 'Abertura', 0.2916666667, 0.725, 120]]);
    for (const c of ['C2', 'D2']) { const cel = ws[c] as XLSX.CellObject; cel.z = 'hh:mm'; }
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Loja');
    const tabela = await lerXlsxLoja(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
    expect(lerAbaLoja(tabela).lida.turnos?.map(t => [t.inicio, t.fim])).toEqual([['07:00', '17:24']]);
  });
});
