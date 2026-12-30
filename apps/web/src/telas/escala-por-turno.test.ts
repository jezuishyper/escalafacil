// @vitest-environment jsdom
// A tela Escala de verdade, com um turno escolhido: só a leitura do banco é trocada por dados inventados.
// Caso: no turno Abertura, que não atende a Padaria, a única pessoa da Padaria é de outra loja. A falta do mínimo
// "por dia" da Padaria (que soma todos os turnos) tem de aparecer também na Abertura.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Celula, PacoteRegras } from '@escalafacil/motor';
import type { Colaborador, ConfigLoja, Empresa, LinhaDaSemana, Membro, Semana } from '@escalafacil/tipos';
import { estado, ligarEventos, mostrar } from '../app/nucleo.js';
import type { CoberturaComId } from '../dados/coberturas.js';
import type { ColaboradorComId } from '../dados/equipe.js';
import type { EstadoSemana } from '../dados/escala.js';
import type { LojaComId } from '../dados/lojas.js';
import { fecharJanela, janelaAberta } from '../ui/avisos.js';
import { telaEscala } from './escala.js';

const SEG = '2027-01-10';
const PACOTE: PacoteRegras = {
  id: '2026-12-42h', versao: 1, inicio: '2026-12-16', fim: '2027-12-15',
  limiteSemanalMin: 2520, limiteDiarioMin: 504, divisorSalarioHora: 210, folgasPorSemana: 2, maxDiasSeguidos: 6,
  descansoMin: { semFolga: 660, umaFolga: 2100, duasFolgas: 3540 },
  domingosSeguidos: { homemComercio: 2, homemServicos: 3, mulher: 1, naoInformado: 1 },
  pausa: { acimaDeMinCurta: 240, pausaCurtaMin: 15, acimaDeMinLonga: 360, pausaLongaMin: 60, pausaMaximaMin: 120 },
};
const dados = vi.hoisted(() => ({ loja: {}, config: {}, equipe: [] as unknown[], semana: {}, coberturas: [] as unknown[], prontos: {}, marcou: [] as unknown[], gravou: [] as { colab: string; dias: Celula[] }[] }));
const parar = () => undefined;

vi.mock('../dados/lojas.js', async original => ({
  ...await original<object>(),
  observarLoja: (_o: string, _l: string, f: (x: unknown) => void) => { f(dados.loja); return parar; },
  observarConfig: (_o: string, _l: string, f: (x: unknown) => void) => { f(dados.config); return parar; },
  lerPacotes: () => Promise.resolve([PACOTE]),
}));
vi.mock('../dados/equipe.js', async original => ({ ...await original<object>(), observarEquipe: (_o: string, _l: string, f: (x: unknown) => void) => { f(dados.equipe); return parar; } }));
vi.mock('../dados/ferias.js', async original => ({ ...await original<object>(), observarFerias: (_o: string, _l: string, _d: string, f: (x: unknown) => void) => { f([]); return parar; } }));
vi.mock('../dados/escala.js', async original => ({
  ...await original<object>(),
  observarSemana: (_o: string, _l: string, _s: string, f: (x: unknown) => void) => { f(dados.semana); return parar; },
  observarTurnosProntos: (_o: string, _l: string, _s: string, f: (x: unknown) => void) => { f(dados.prontos); return parar; },
  marcarTurnoPronto: (...a: unknown[]) => { dados.marcou.push(a.slice(3)); return Promise.resolve(); },
  gravarLinha: (_o: string, _l: string, g: { colab: string; dias: Celula[] }) => { dados.gravou.push(g); return Promise.resolve(); },
  garantirRascunho: () => Promise.resolve(),
  lerLinha: () => Promise.resolve(undefined),
  lerVariasSemanas: () => Promise.resolve({ linhas: new Map(), retratos: new Map() }),
}));
vi.mock('../dados/coberturas.js', async original => ({
  ...await original<object>(),
  observarQuemVem: (_o: string, _l: string, _d: string, _a: string, f: (x: unknown) => void) => { f(dados.coberturas); return parar; },
  observarDasLojas: (_o: string, _l: string[], _d: string, f: (x: unknown) => void) => { f([]); return parar; },
}));
vi.mock('../dados/funcoes.js', async original => ({ ...await original<object>(), horasEmOutrasLojas: () => Promise.resolve({ semanas: {} }) }));

const linha = (turnoId: string): LinhaDaSemana => ({
  dias: [0, 1, 2, 3, 4, 5, 6].map((d): Celula => (d > 0 && d < 6 ? { tipo: 'TURNO', turnoId } : { tipo: 'FOLGA', turnoId: '' })), ausencias: [], versao: 1, atualizadoPor: 'x',
});
const pessoa = (id: string, nome: string, setor: string, turnoPadrao: string): ColaboradorComId => {
  const c: Colaborador = { nome, funcao: '', setor, turnoPadrao, sexo: 'M', consentimentoWhatsApp: false, ativo: true, historicoLojas: [] };
  return { id, ...c };
};
const cobertura = (status: CoberturaComId['status']): CoberturaComId => ({
  id: 'c1', colaboradorId: 'n', lojaBase: 'l2', lojaDestino: 'l1', dia: '2027-01-11', turnoId: 't1', setor: 'pad', nome: 'Nina Teste', nomeLojaBase: 'Outra loja',
  turno: { nome: 'Abertura', inicio: '07:00', fim: '15:20', pausaMin: 60 }, status, pedidaPor: 'x', pedidaEm: { seconds: 0, nanoseconds: 0, toDate: () => new Date(0) },
});

beforeAll(() => { document.body.innerHTML = '<div id="app"></div><div id="modalRoot"></div>'; ligarEventos(); });
beforeEach(() => {
  // Caixa só na Abertura; Padaria só na Tarde, com 3 por dia somando todos os turnos (tem 1 da loja).
  const config: ConfigLoja = {
    dias: [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: true, inicio: '07:00', fim: '20:00' })), modo: 'turnos',
    turnos: [
      { id: 't1', nome: 'Abertura', codigo: 'T1', inicio: '07:00', fim: '15:20', pausaMin: 60, setores: ['cx'] },
      { id: 't2', nome: 'Tarde', codigo: 'T2', inicio: '11:40', fim: '20:00', pausaMin: 60, setores: ['pad'] },
    ],
    setores: [{ id: 'cx', nome: 'Caixa', minimo: 0, modoMinimo: 'dia' }, { id: 'pad', nome: 'Padaria', minimo: 3, modoMinimo: 'dia' }],
    feriados: [], turnosArquivados: [], pacoteRegras: '2026-12', anteciparFase40h: false, historico: [],
  };
  const loja: LojaComId = { id: 'l1', nome: 'Loja', cidade: 'C', cidadeId: 'c', uf: 'PE', segmento: 'comercio', cnpj: '', fuso: 'America/Recife', assinatura: { status: 'ativa', plano: 'mensal' } };
  const semana: Semana = { status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' };
  const daSemana: EstadoSemana = { semana, linhas: { a: linha('t1'), b: linha('t2') }, pendente: false, carregada: true };
  Object.assign(dados, { loja, config, equipe: [pessoa('a', 'Ana Teste', 'cx', 't1'), pessoa('b', 'Bia Teste', 'pad', 't2')], semana: daSemana, coberturas: [], prontos: {} });
  Object.assign(estado, {
    org: 'o', hoje: '2027-01-03', usuario: { uid: 'u' },
    empresa: { modoEquipe: 'compartilhada' } as Empresa, membro: { papel: 'dono', lojas: [], ativo: true } as unknown as Membro,
  });
});

/** Abre a tela, escolhe o turno como a pessoa faz e devolve as faltas da Padaria na grade, dia a dia. */
async function faltasDaPadaria(turno: string, coberturas: CoberturaComId[]): Promise<string[]> {
  dados.coberturas = coberturas;
  mostrar(telaEscala('l1', SEG));
  const botao = () => [...document.querySelectorAll<HTMLElement>('.turnos button')].find(b => b.textContent === turno);
  await vi.waitFor(() => { if (!botao() || !document.querySelector('.board')) throw new Error('carregando'); });
  botao()?.click();
  expect(document.querySelector('.turnos [aria-pressed="true"]')?.textContent).toBe(turno);
  return [...document.querySelectorAll<HTMLElement>('.board .gap[data-setor="pad"]')].map(b => `${b.dataset.dia}: ${b.textContent}`);
}
const todosOsDias = (n: number[]) => n.map((x, d) => `${d}: Falta ${x}`);

describe('Escala por turno: falta do mínimo "por dia" de um setor que não trabalha no turno', () => {
  it('sem ninguém do setor no turno, a falta não aparece nele; aparece no turno do setor', async () => {
    expect(await faltasDaPadaria('Abertura', [])).toEqual([]);
    expect(await faltasDaPadaria('Tarde', [])).toEqual(todosOsDias([3, 2, 2, 2, 2, 2, 3]));
  });
  it('só com gente de outra loja no turno, a falta aparece nele, na grade e na faixa', async () => {
    // Nina vem na segunda: a falta do dia cai de 2 para 1.
    expect(await faltasDaPadaria('Abertura', [cobertura('aprovada')])).toEqual(todosOsDias([3, 1, 2, 2, 2, 2, 3]));
    expect(document.querySelector('.state')?.textContent).toContain('Faltam 3 pessoas em Padaria no domingo, somando todos os turnos');
  });
  it('pedido sem resposta não conta: a falta continua fora do turno', async () => {
    expect(await faltasDaPadaria('Abertura', [cobertura('pedida')])).toEqual([]);
  });
});

describe('Gerente de turno na Escala (etapa C)', () => {
  /** Ana é da Abertura (t1) e Bia, da Tarde (t2). */
  async function abrir(membro: object, turnosComGerente?: string[]): Promise<void> {
    Object.assign(estado, { membro: { nome: 'Gina Gerente', papel: 'gerente', lojas: ['l1'], ativo: true, ...membro }, usuario: { uid: `u${JSON.stringify(membro)}` } });
    if (turnosComGerente) Object.assign(dados.loja, { turnosComGerente });
    mostrar(telaEscala('l1', SEG));
    await vi.waitFor(() => { if (!document.querySelector('.board')) throw new Error('carregando'); });
  }
  const doTurno = { turnosPorLoja: { l1: ['t2'] } };
  const escolhido = () => document.querySelector('.turnos [aria-pressed="true"]')?.textContent;
  const acoes = () => new Set([...document.querySelectorAll<HTMLElement>('[data-acao]')].map(b => b.dataset.acao));
  const mexe = (colab: string) => document.querySelectorAll(`.board .cell[data-acao="dia"][data-colab="${colab}"]`).length;
  const verTodos = () => { document.querySelector<HTMLElement>('.turnos button')?.click(); };

  it('abre no turno dele, sem publicar; em "Todos" vê a loja inteira e só mexe nas pessoas dele', async () => {
    await abrir(doTurno);
    expect(escolhido()).toBe('Tarde');
    expect(acoes().has('publicar')).toBe(false);
    expect(acoes().has('montar')).toBe(true);
    verTodos();
    expect(escolhido()).toBe('Todos os turnos');
    expect([mexe('a'), mexe('b')]).toEqual([0, 7]);
    expect(acoes().has('montar')).toBe(false); // montar a loja inteira não é dele
  });
  it('gerente da loja inteira: igual a antes (abre em "Todos", publica e mexe em todos)', async () => {
    await abrir({});
    expect(escolhido()).toBe('Todos os turnos');
    expect([acoes().has('publicar'), acoes().has('montar'), mexe('a'), mexe('b')]).toEqual([true, true, 7, 7]);
    expect(document.querySelector('.prontos')).toBeNull();
  });
  it('no painel do dia, só oferece o turno dele', async () => {
    await abrir(doTurno);
    document.querySelector<HTMLElement>('.board .cell[data-colab="b"][data-dia="5"]')?.click();
    expect(document.querySelector('.panel')?.textContent).toContain('Bia Teste');
    expect(document.querySelector('.panel')?.textContent).not.toContain('Abertura');
  });
  it('semana publicada: não oferece reabrir nem atualizar', async () => {
    (dados.semana as EstadoSemana).semana = { status: 'publicada', versao: 1, pacoteUsado: 'x', publicadaPor: 'x' };
    await abrir(doTurno);
    expect([acoes().has('reabrir'), acoes().has('atualizar-horarios')]).toEqual([false, false]);
    await abrir({});
    expect(acoes().has('reabrir')).toBe(true);
  });
  it('turno pronto: mostra quem marcou, avisa que mudou depois e só cobra turno com gerente', async () => {
    Object.assign(dados, { prontos: { t2: { por: 'x', porNome: 'Gina Gerente', em: null, versaoDaSemana: 1, linhas: { b: 1 } } } });
    await abrir(doTurno, ['t2']);
    expect(document.querySelector('.prontos .tag')?.textContent).toBe('Tarde pronto · Gina');
    expect(document.querySelectorAll('.prontos .tag')).toHaveLength(1);
    expect(acoes().has('desmarcar-pronto')).toBe(true);
    (dados.semana as EstadoSemana).linhas.b = { ...linha('t2'), versao: 2 };
    await abrir(doTurno, ['t1', 't2']);
    expect([...document.querySelectorAll('.prontos .tag')].map(x => x.textContent)).toEqual(['Abertura ainda não', 'Tarde mudou depois de pronto']);
    expect([...document.querySelectorAll<HTMLElement>('[data-acao="marcar-pronto"]')].map(b => b.dataset.turno)).toEqual(['t2']);
  });
  it('marcar: mostra antes o que há para olhar no turno e guarda a versão de cada linha dele', async () => {
    dados.marcou.length = 0;
    await abrir(doTurno, ['t2']);
    document.querySelector<HTMLElement>('[data-acao="marcar-pronto"]')?.click();
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('Falta');
    document.querySelector<HTMLFormElement>('[role="dialog"]')?.requestSubmit();
    await vi.waitFor(() => { expect(dados.marcou).toEqual([['t2', { porNome: 'Gina Gerente', versaoDaSemana: 1, linhas: { b: 1 } }]]); });
  });
  it('publicar com turno sem marcar é permitido, com ponto de atenção', async () => {
    await abrir({ papel: 'supervisor' }, ['t2']);
    document.querySelector<HTMLElement>('[data-acao="publicar"]')?.click();
    const janela = document.querySelector('[role="dialog"]')?.textContent;
    expect(janela).toContain('O turno Tarde ainda não foi marcado como pronto');
    expect(janela).toContain('Nada impede publicar');
  });
});

describe('"Corrigir todas" na Escala', () => {
  const seis = (turnoId: string): LinhaDaSemana => ({ ...linha(turnoId), dias: linha(turnoId).dias.map((d, i): Celula => (i === 6 ? { tipo: 'TURNO', turnoId } : d)) });
  const botao = (texto: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent === texto);
  it('mostra o antes e o depois das duas pessoas e só grava ao confirmar', async () => {
    if (janelaAberta()) fecharJanela(false); // a do teste anterior
    dados.gravou = [];
    Object.assign(estado, { usuario: { uid: 'todas' } });
    Object.assign(dados.semana, { linhas: { a: seis('t1'), b: seis('t2') } });
    mostrar(telaEscala('l1', SEG));
    await vi.waitFor(() => { if (!botao('Corrigir todas')) throw new Error('carregando'); });
    botao('Corrigir todas')?.click();
    await vi.waitFor(() => { if (!document.querySelector('[role="dialog"]')) throw new Error('calculando'); }, 8000);
    const janela = document.querySelector('[role="dialog"]')?.textContent ?? '';
    expect(janela).toContain('Corrigir a semana de 2 pessoas?');
    expect(janela).toMatch(/Ana Teste: muda [A-Z]/);
    expect(janela).toMatch(/Bia Teste: muda [A-Z]/);
    expect(dados.gravou).toEqual([]);
    botao('Aplicar para 2 pessoas')?.click();
    await vi.waitFor(() => { expect(dados.gravou.map(g => g.colab)).toEqual(['a', 'b']); });
    for (const g of dados.gravou) expect(g.dias.filter(d => d.tipo === 'FOLGA')).toHaveLength(2);
  }, 15000);
});
