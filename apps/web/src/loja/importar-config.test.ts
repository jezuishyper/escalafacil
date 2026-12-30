import type { PacoteRegras } from '@escalafacil/motor';
import type { ConfigLoja } from '@escalafacil/tipos';
import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import { interpretar, lerXlsx } from '../equipe/importacao.js';
import { ABAS, arquivoDoModelo, listasDaEquipe, planilhaModelo, TITULOS } from '../equipe/modelo-planilha.js';
import { abaLoja, CABECALHOS, lerAbaLoja, lerHora, lerXlsxLoja, planejarConfig, POSICOES, textoDoTurno, type PessoaDaLoja } from './importar-config.js';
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
      ['alterado', 'Caixa', 'cx'], ['alterado', 'Fiscal', 'fi'], ['alterado', 'Administrativo', 'ad'], ['novo', 'Açougue', 's_novo1'],
    ]);
    expect(p.nova.turnos.map(t => t.id)).toEqual(['t_novo2', 't_novo3', 't_novo4', 't_novo5']);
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

  it('sem a coluna "Saída para a pausa", a hora da pausa continua no turno reconhecido', () => {
    const base = santana();
    const atual: ConfigLoja = { ...base, turnos: base.turnos.map(t => (t.id === 'm' ? { ...t, pausaInicio: '11:00' } : t)) };
    const r = planejar(atual, [CABECALHOS.turnos.slice(0, 5), ['M', 'Manhã', '07:00', '15:20', '60'], ['T', 'Tarde', '12:00', '20:00', '60']]);
    expect(r.plano?.nova.turnos.find(t => t.id === 'm')?.pausaInicio).toBe('11:00');
    expect(r.plano?.nova.turnos.find(t => t.id === 't')).not.toHaveProperty('pausaInicio');
  });

  it('coluna "Saída para a pausa": grava a hora, em branco tira; a prévia mostra a mudança', () => {
    const base = santana();
    const atual: ConfigLoja = { ...base, turnos: base.turnos.map(t => (t.id === 'm' ? { ...t, pausaInicio: '11:00' } : t)) };
    const r = planejar(atual, [[...CABECALHOS.turnos], ['M', 'Manhã', '07:00', '15:20', '60', ''], ['T', 'Tarde', '12:00', '20:00', '60', '15:30']]);
    expect(r.erros).toEqual([]);
    expect(r.plano?.nova.turnos.find(t => t.id === 'm')).not.toHaveProperty('pausaInicio');
    expect(r.plano?.nova.turnos.find(t => t.id === 't')?.pausaInicio).toBe('15:30');
    const mud = Object.fromEntries((r.plano?.turnos ?? []).map(x => [x.turno.id, 'mudancas' in x ? x.mudancas : []]));
    expect(mud.m).toContain('saída para a pausa 11:00 → sem hora');
    expect(mud.t).toContain('saída para a pausa sem hora → 15:30');
  });

  it('coluna "Saída para a pausa": hora inválida, pausa fora do turno e pausa zero são recusadas com a linha', () => {
    const { erros } = lerAbaLoja([[...CABECALHOS.turnos],
      ['M', 'Manhã', '07:00', '15:20', '60', 'meio-dia'],
      ['T', 'Tarde', '12:00', '20:00', '60', '19:30'],
      ['N', 'Noite', '14:00', '18:00', '0', '16:00']]);
    const tudo = erros.join(' | ');
    expect(tudo).toMatch(/Linha \d+ \(turno Manhã\): a saída para a pausa "meio-dia" não é uma hora/);
    expect(tudo).toMatch(/turno Tarde\): a pausa \(saída 19:30, 60 min\) precisa ficar dentro do turno, entre 12:00 e 20:00/);
    expect(tudo).toMatch(/turno Noite\): com a saída para a pausa, a Pausa \(min\) precisa ter minutos/);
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

describe('importar configuração: coluna "Setores" dos turnos', () => {
  const comSetores = (lista?: string[]): ConfigLoja => { const c = santana(); return { ...c, turnos: c.turnos.map(t => (t.id === 'm' && lista ? { ...t, setores: lista } : t)) }; };
  const M = ['M', 'Manhã', '07:00', '15:20', '60', ''], T = ['T', 'Tarde', '12:00', '20:00', '60', ''];
  const doTurno = (r: ReturnType<typeof planejar>, id: string) => r.plano?.nova.turnos.find(t => t.id === id);

  it('escreve os setores pelo nome; em branco = todos (sem o campo); a prévia mostra a mudança', () => {
    const r = planejar(comSetores(), [[...CABECALHOS.turnos], [...M, 'fiscal, CAIXA'], [...T, '']]);
    expect(r.erros).toEqual([]);
    expect(doTurno(r, 'm')?.setores).toEqual(['cx', 'fi']);
    expect(doTurno(r, 't')).not.toHaveProperty('setores');
    // Os setores aparecem uma vez só na linha do turno.
    const textos = (p: typeof r) => (p.plano?.turnos ?? []).map(x => textoDoTurno(x, p.plano?.nova.setores ?? []));
    // Linha com o mesmo horário e a mesma pausa de antes: só os setores mudam.
    const IGUAL = ['M', 'Manhã', '09:36', '13:00', '30', ''];
    const so = planejar(comSetores(), [[...CABECALHOS.turnos], [...IGUAL, 'fiscal, CAIXA'], [...T, '']]);
    expect(textos(so)[0]).toBe('Manhã (M) 09:36–13:00, pausa 30 min. Setores: todos → Caixa, Fiscal');
    expect(so.plano?.turnos?.[0]?.tipo).toBe('alterado');
    const volta = planejar(comSetores(['cx']), [[...CABECALHOS.turnos], [...M, ''], [...T, 'Todos']]);
    expect(doTurno(volta, 'm')).not.toHaveProperty('setores');
    // Com outra mudança junto; e sem mudar os setores, a linha diz de quem é o turno.
    const outra = planejar(comSetores(['cx']), [[...CABECALHOS.turnos], ['M', 'Manhã', '09:36', '14:00', '30', '', ''], [...T, '']]);
    expect(textos(outra)[0]).toBe('Manhã (M) 09:36–14:00, pausa 30 min: horário 09:36–13:00 → 09:36–14:00. Setores: Caixa → todos');
    const mesmos = planejar(comSetores(['cx']), [[...CABECALHOS.turnos], ['M', 'Manhã', '09:36', '14:00', '30', '', 'Caixa'], [...T, '']]);
    expect(textos(mesmos)[0]).toBe('Manhã (M) 09:36–14:00, pausa 30 min, só para Caixa: horário 09:36–13:00 → 09:36–14:00');
  });
  it('coluna ausente: os setores de cada turno ficam como estão', () => {
    const r = planejar(comSetores(['cx']), [CABECALHOS.turnos.slice(0, 6), M, T]);
    expect(doTurno(r, 'm')?.setores).toEqual(['cx']);
    expect(doTurno(r, 't')).not.toHaveProperty('setores');
  });
  it('vale o setor novo da mesma planilha; nome desconhecido é recusado com a linha', () => {
    const setores = [[...CABECALHOS.setores], ['Caixa', '1', ''], ['Fiscal', '1', ''], ['Administrativo', '1', ''], ['Açougue', '1', 'por turno']];
    const r = planejar(comSetores(), [[...CABECALHOS.turnos], [...M, 'Açougue'], [...T, ''], ...setores]);
    expect(doTurno(r, 'm')?.setores).toEqual([r.plano?.nova.setores.find(x => x.nome === 'Açougue')?.id]);
    const ruim = planejar(comSetores(), [[...CABECALHOS.turnos], [...M, 'Caixa, Padaria'], [...T, '']]);
    expect(ruim.plano).toBeNull();
    expect(ruim.erros).toEqual(['Linha 2 (turno Manhã): na coluna Setores, "Padaria" não existe na loja. Setores: Caixa, Fiscal, Administrativo.']);
  });
  it('setor que sai pela planilha sai dos turnos; se era o único do turno, pede a escolha (não vira "todos" sozinho)', () => {
    const semAdm = [[...CABECALHOS.setores], ['Caixa', '1', ''], ['Fiscal', '1', '']];
    expect(planejar(comSetores(['cx', 'ad']), [CABECALHOS.turnos.slice(0, 6), M, T, ...semAdm]).plano?.nova.turnos[0]?.setores).toEqual(['cx']);
    const r = planejar(comSetores(['ad']), [CABECALHOS.turnos.slice(0, 6), M, T, ...semAdm]);
    expect(r.plano).toBeNull();
    expect(r.erros.join(' ')).toMatch(/turno Manhã\): os setores deste turno saem da loja pela planilha/);
  });
  it('sem a parte TURNOS na planilha: o setor que sai também sai dos turnos que ficam', () => {
    const semAdm = [[...CABECALHOS.setores], ['Caixa', '1', ''], ['Fiscal', '1', '']];
    expect(planejar(comSetores(['cx', 'ad']), semAdm).plano?.nova.turnos[0]?.setores).toEqual(['cx']);
    expect(planejar(comSetores(['ad']), semAdm).erros.join(' ')).toMatch(/Turno Manhã: marque pelo menos um setor/);
  });
  it('quem não é o dono não muda os setores do turno, mas importa o resto', () => {
    const importar = (linha: string[]) => planejarConfig(comSetores(['cx']), lerAbaLoja([[...CABECALHOS.turnos], linha, [...T, '']]).lida, { pacote: PACOTE, equipe: [], novoId, podeMudarSetores: false });
    expect(importar([...M, 'Caixa']).erros).toEqual([]);
    expect(importar([...M, 'Caixa, Fiscal']).erros.join(' ')).toMatch(/só o dono muda os setores de um turno/);
  });
  it('o modelo baixado traz os setores de cada turno e importa de volta sem mudança', async () => {
    const atual = { ...comSetores(['cx', 'ad']) };
    atual.turnos = atual.turnos.map(t => ({ ...t, inicio: t.id === 'm' ? '07:00' : '12:00', fim: t.id === 'm' ? '15:20' : '20:00', pausaMin: 60 }));
    const bytes = arquivoDoModelo(XLSX, planilhaModelo(XLSX, { nomeLoja: 'Loja 1', config: atual }));
    const tabela = await lerXlsxLoja(bytes.buffer as ArrayBuffer);
    expect(tabela[POSICOES.turnos[0] - 1]?.[6]).toBe('Caixa, Administrativo');
    const r = planejar(atual, tabela);
    expect(r.erros).toEqual([]);
    expect(r.plano?.nada).toBe(true);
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

  it('o modelo vem com a saída para a pausa de cada turno e importa de volta sem mudança', async () => {
    const base = santana();
    const atual: ConfigLoja = { ...base, turnos: base.turnos.map(t => (t.id === 't' ? { ...t, pausaInicio: '17:00' } : t)) };
    const bytes = arquivoDoModelo(XLSX, planilhaModelo(XLSX, { nomeLoja: 'Loja 1', config: atual }));
    const loja = XLSX.read(bytes, { type: 'array' }).Sheets.Loja as XLSX.WorkSheet;
    expect(loja[`F${POSICOES.turnosCab}`]?.v).toBe('Saída para a pausa');
    expect(loja[`F${POSICOES.turnos[0] + 1}`]?.v).toBe('17:00');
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
    expect(r.linhas.map(l => [l.nome, l.setor, l.turnoPadrao])).toEqual([['Ana Souza', 'cx', 't_novo5'], ['Bruno Lima', 'fi', 't_novo2']]);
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

describe('importar configuração: mínimo por dia da semana e datas especiais', () => {
  const SETORES_DIAS: string[][] = [
    ['SETORES'],
    [...CABECALHOS.setores, ...CABECALHOS.diasDoSetor],
    ['Caixa', '2', 'por dia', '', '', '0', '', '', '', '3'],
    ['Fiscal', '1', '', '', '', '', '', '', '', ''],
    ['Administrativo', '1', 'por dia', '', '', '', '', '', '', ''],
  ];
  const DATAS: string[][] = [
    [],
    ['DATAS ESPECIAIS (opcional)'],
    [...CABECALHOS.datas],
    ['24/12/2026', 'Véspera de Natal', 'Caixa', '4'],
    ['24/12/2026', '', 'Fiscal', '2'],
    ['2026-12-31', 'Véspera de Ano-Novo', 'Caixa', '3'],
  ];
  const bytesDe = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

  it('lê as colunas de dia nos setores (em branco = vale o Mínimo) e as datas por setor', () => {
    const { lida, erros } = lerAbaLoja([...SETORES_DIAS, ...DATAS]);
    expect(erros).toEqual([]);
    expect(lida.setores?.[0]?.dias).toEqual({ seg: null, ter: 0, qua: null, qui: null, sex: null, sab: 3, dom: null });
    expect(lida.datas).toEqual([
      { linha: 9, data: '2026-12-24', nome: 'Véspera de Natal', minimos: [{ linha: 9, setor: 'Caixa', minimo: 4 }, { linha: 10, setor: 'Fiscal', minimo: 2 }] },
      { linha: 11, data: '2026-12-31', nome: 'Véspera de Ano-Novo', minimos: [{ linha: 11, setor: 'Caixa', minimo: 3 }] },
    ]);
    expect(lida.dias).toBeUndefined();
    expect(lida.turnos).toBeUndefined();
  });

  it('a planilha baixada antes (Segunda primeiro) entra igual: a leitura é pelo nome do dia', () => {
    const { lida, erros } = lerAbaLoja([
      [...CABECALHOS.horario], ...['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'].map(d => [d, '07:00', '20:00', 'Não']), ['Domingo', '08:00', '13:00', 'Não'],
      [...CABECALHOS.setores, 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'], ['Caixa', '2', 'por dia', '', '0', '', '', '', '3', '5'],
    ]);
    expect(erros).toEqual([]);
    expect(lida.setores?.[0]?.dias).toEqual({ seg: null, ter: 0, qua: null, qui: null, sex: null, sab: 3, dom: 5 });
    expect(lida.dias?.[6]).toMatchObject({ inicio: '08:00', fim: '13:00' });
  });

  it('grava o mínimo por dia da semana e as datas especiais; a prévia mostra o que muda', () => {
    const r = planejar(santana(), [...SETORES_DIAS, ...DATAS], equipe(2, 'ad', 'm'));
    expect(r.erros).toEqual([]);
    expect(r.plano?.nova.setores.find(x => x.id === 'cx')).toEqual({ id: 'cx', nome: 'Caixa', minimo: 2, modoMinimo: 'dia', minimoPorDia: { ter: 0, sab: 3 } });
    expect(r.plano?.nova.setores.find(x => x.id === 'fi')).not.toHaveProperty('minimoPorDia');
    expect(r.plano?.setores?.find(x => x.setor.id === 'cx')).toMatchObject({ tipo: 'alterado', mudancas: ['mínimo 1 → 2', 'por dia da semana — → Ter 0 · Sáb 3'] });
    expect(r.plano?.nova.datasEspeciais).toEqual([
      { data: '2026-12-24', nome: 'Véspera de Natal', minimos: { cx: 4, fi: 2 } },
      { data: '2026-12-31', nome: 'Véspera de Ano-Novo', minimos: { cx: 3 } },
    ]);
    expect(r.plano?.datas?.map(x => x.tipo)).toEqual(['novo', 'novo']);
  });

  it('parte ausente fica como está: sem as colunas de dia, o mínimo por dia continua; sem a parte de datas, as datas continuam', () => {
    const atual = santana();
    const [cx] = atual.setores;
    if (!cx) throw new Error('sem setor');
    cx.minimoPorDia = { sab: 3 };
    atual.datasEspeciais = [{ data: '2026-12-24', nome: 'Véspera de Natal', minimos: { cx: 4 } }];
    const r = planejar(atual, [['SETORES'], [...CABECALHOS.setores], ['Caixa', '1', ''], ['Fiscal', '1', ''], ['Administrativo', '1', '']]);
    expect(r.plano?.nova.setores[0]?.minimoPorDia).toEqual({ sab: 3 });
    expect(r.plano?.nova.datasEspeciais).toEqual(atual.datasEspeciais);
    expect(r.plano?.datas).toBeNull();
    expect(r.plano?.nada).toBe(true);
  });

  it('com a parte de datas, ela é a lista inteira: data fora sai, data mudada aparece alterada; parte vazia apaga todas', () => {
    const atual = santana();
    atual.datasEspeciais = [
      { data: '2026-12-24', nome: 'Véspera de Natal', minimos: { cx: 3 } },
      { data: '2026-12-26', nome: 'Pós-Natal', minimos: { cx: 1 } },
    ];
    const r = planejar(atual, [[...CABECALHOS.datas], ['24/12/2026', 'Véspera de Natal', 'Caixa', '4']]);
    expect(r.plano?.datas).toEqual([
      { tipo: 'alterado', data: { data: '2026-12-24', nome: 'Véspera de Natal', minimos: { cx: 4 } }, mudancas: ['mínimos Caixa 3 → Caixa 4'] },
      { tipo: 'apagada', data: atual.datasEspeciais[1] },
    ]);
    const vazia = planejar(atual, [['DATAS ESPECIAIS'], [...CABECALHOS.datas]]);
    expect(vazia.plano?.nova).not.toHaveProperty('datasEspeciais');
    expect(vazia.plano?.datas?.map(x => x.tipo)).toEqual(['apagada', 'apagada']);
  });

  it('erros com a linha: data que não existe, mínimo inválido, setor desconhecido, nome diferente na mesma data, dia inválido', () => {
    const lidas = lerAbaLoja([
      [...CABECALHOS.setores, ...CABECALHOS.diasDoSetor],
      ['Caixa', '1', '', '', '', '', '', '', '', '51'],
      [...CABECALHOS.datas],
      ['31/02/2027', 'Não existe', 'Caixa', '2'],
      ['24/12/2026', 'Véspera', 'Caixa', 'muitos'],
      ['24/12/2026', 'Véspera', 'Caixa', '2'],
      ['24/12/2026', 'Natal antes', 'Fiscal', '1'],
      ['25/12/2026', '', 'Caixa', '1'],
    ]);
    expect(lidas.erros).toEqual([
      'Linha 2 (setor Caixa): mínimo de Sáb "51" inválido: de 0 a 50, ou em branco (vale o Mínimo).',
      'Linha 4 (data especial Não existe): a data "31/02/2027" não existe ou não está no formato 24/12/2026.',
      'Linha 5 (data especial Véspera): mínimo "muitos" inválido: escreva quantas pessoas, de 0 a 50, ou deixe em branco.',
      'Linha 7: a data 24/12/2026 já tem o nome "Véspera" (linha 6). Use o mesmo nome ou deixe em branco.',
      'Data especial 25/12/2026 (linha 8): escreva o nome (ex.: Véspera de Natal).',
    ]);
    const r = planejarConfig(santana(), lerAbaLoja([[...CABECALHOS.datas], ['24/12/2026', 'Véspera', 'Padaria', '2']]).lida, { pacote: PACOTE, equipe: [], novoId });
    expect(r).toEqual({ plano: null, erros: ['Linha 2: o setor "Padaria" não existe na loja (nem na parte SETORES da planilha).'] });
  });

  it('o modelo baixado vem com o mínimo por dia e as datas da loja e importa de volta sem mudança', async () => {
    const atual = santana();
    const [cx] = atual.setores;
    if (!cx) throw new Error('sem setor');
    cx.minimoPorDia = { sab: 3, ter: 0 };
    atual.datasEspeciais = [{ data: '2026-12-24', nome: 'Véspera de Natal', minimos: { cx: 4, fi: 2 } }, { data: '2026-12-31', nome: 'Réveillon', minimos: {} }];
    const bytes = arquivoDoModelo(XLSX, planilhaModelo(XLSX, { nomeLoja: 'Loja 1', config: atual }));
    const loja = XLSX.read(bytes, { type: 'array' }).Sheets.Loja as XLSX.WorkSheet;
    expect(loja[`J${POSICOES.setoresCab}`]?.v).toBe('Sáb');
    expect(loja[`J${POSICOES.setores[0]}`]?.v).toBe('3');
    expect(loja[`A${POSICOES.datasCab}`]?.v).toBe('Data');
    expect(loja[`A${POSICOES.datasCab + 1}`]?.v).toBe('24/12/2026');
    const r = planejar(atual, await lerXlsxLoja(bytesDe(bytes)));
    expect(r.plano?.nada).toBe(true);
    expect(r.plano?.nova.datasEspeciais).toEqual(atual.datasEspeciais);
    // As listas da aba Equipe continuam apontando para os setores (as datas ficam abaixo deles).
    expect(listasDaEquipe()[0]?.formula).toBe(`Loja!$A$${POSICOES.setores[0]}:$A$${POSICOES.setores[1]}`);
    expect(POSICOES.datasTitulo).toBeGreaterThan(POSICOES.setores[1]);
  });

  it('com Dom..Sáb e DATAS ESPECIAIS, as listas da aba Equipe apontam para os setores (A24:A53) e os turnos (A17:A20) da aba Loja', () => {
    const atual = santana();
    atual.turnos = ['T1', 'T2', 'T3', 'T4'].map((codigo, i) => ({ id: `t${i}`, nome: `Turno ${i + 1}`, codigo, inicio: '07:00', fim: '15:24', pausaMin: 60 }));
    const [cx] = atual.setores;
    if (!cx) throw new Error('sem setor');
    cx.minimoPorDia = { sab: 3 };
    atual.datasEspeciais = [{ data: '2026-12-24', nome: 'Véspera de Natal', minimos: { cx: 4, fi: 2, ad: 1 } }];
    const bytes = arquivoDoModelo(XLSX, planilhaModelo(XLSX, { config: atual }));
    // As listas, lidas do XML do arquivo gerado (faixas escritas aqui por extenso).
    const cfb = XLSX.CFB.read(bytes, { type: 'array' });
    const xml = new TextDecoder().decode(cfb.FileIndex[cfb.FullPaths.indexOf('Root Entry/xl/worksheets/sheet2.xml')]?.content as Uint8Array);
    expect(xml).toContain('sqref="C2:C600"><formula1>Loja!$A$24:$A$53</formula1>');
    expect(xml).toContain('sqref="D2:D600"><formula1>Loja!$A$17:$A$20</formula1>');
    // O que está nessas células da aba Loja: só os códigos dos turnos e só os nomes dos setores.
    const loja = XLSX.read(bytes, { type: 'array' }).Sheets.Loja as XLSX.WorkSheet;
    const a = (n: number) => (loja[`A${n}`] as XLSX.CellObject | undefined)?.v;
    expect([17, 18, 19, 20].map(a)).toEqual(['T1', 'T2', 'T3', 'T4']);
    expect(a(16)).toBe('Código');
    expect(a(23)).toBe('Setor');
    expect([24, 25, 26].map(a)).toEqual(['Caixa', 'Fiscal', 'Administrativo']);
    expect(Array.from({ length: 27 }, (_, i) => a(27 + i)).filter(v => v !== undefined && v !== '')).toEqual([]);
    // As colunas dos dias ficam à direita (D a J da linha 23), e as datas especiais começam abaixo da faixa dos setores.
    expect(['D', 'E', 'F', 'G', 'H', 'I', 'J'].map(c => (loja[`${c}23`] as XLSX.CellObject | undefined)?.v)).toEqual(['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']);
    expect(String(a(55))).toMatch(/^DATAS ESPECIAIS/);
    expect(a(56)).toBe('Data');
    expect([57, 58, 59].map(a)).toEqual(['24/12/2026', '24/12/2026', '24/12/2026']);
  });

  it('loja sem nada configurado: o modelo e a importação ficam como antes (sem minimoPorDia e sem datasEspeciais)', async () => {
    const atual = santana();
    const bytes = arquivoDoModelo(XLSX, planilhaModelo(XLSX, { config: atual }));
    const r = planejar(atual, await lerXlsxLoja(bytesDe(bytes)));
    expect(r.plano?.nada).toBe(true);
    expect(r.plano?.nova).toEqual(atual);
  });
});
