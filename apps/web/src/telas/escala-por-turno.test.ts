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
import { telaEscala } from './escala.js';

const SEG = '2027-01-11';
const PACOTE: PacoteRegras = {
  id: '2026-12-42h', versao: 1, inicio: '2026-12-16', fim: '2027-12-15',
  limiteSemanalMin: 2520, limiteDiarioMin: 504, divisorSalarioHora: 210, folgasPorSemana: 2, maxDiasSeguidos: 6,
  descansoMin: { semFolga: 660, umaFolga: 2100, duasFolgas: 3540 },
  domingosSeguidos: { homemComercio: 2, homemServicos: 3, mulher: 1, naoInformado: 1 },
  pausa: { acimaDeMinCurta: 240, pausaCurtaMin: 15, acimaDeMinLonga: 360, pausaLongaMin: 60, pausaMaximaMin: 120 },
};
const dados = vi.hoisted(() => ({ loja: {}, config: {}, equipe: [] as unknown[], semana: {}, coberturas: [] as unknown[] }));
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
  lerVariasSemanas: () => Promise.resolve({ linhas: new Map(), retratos: new Map() }),
}));
vi.mock('../dados/coberturas.js', async original => ({
  ...await original<object>(),
  observarQuemVem: (_o: string, _l: string, _d: string, _a: string, f: (x: unknown) => void) => { f(dados.coberturas); return parar; },
  observarDasLojas: (_o: string, _l: string[], _d: string, f: (x: unknown) => void) => { f([]); return parar; },
}));
vi.mock('../dados/funcoes.js', async original => ({ ...await original<object>(), horasEmOutrasLojas: () => Promise.resolve({ semanas: {} }) }));

const linha = (turnoId: string): LinhaDaSemana => ({
  dias: [0, 1, 2, 3, 4, 5, 6].map((d): Celula => (d < 5 ? { tipo: 'TURNO', turnoId } : { tipo: 'FOLGA', turnoId: '' })), ausencias: [], versao: 1, atualizadoPor: 'x',
});
const pessoa = (id: string, nome: string, setor: string, turnoPadrao: string): ColaboradorComId => {
  const c: Colaborador = { nome, funcao: '', setor, turnoPadrao, sexo: 'M', consentimentoWhatsApp: false, ativo: true, historicoLojas: [] };
  return { id, ...c };
};
const cobertura = (status: CoberturaComId['status']): CoberturaComId => ({
  id: 'c1', colaboradorId: 'n', lojaBase: 'l2', lojaDestino: 'l1', dia: SEG, turnoId: 't1', setor: 'pad', nome: 'Nina Teste', nomeLojaBase: 'Outra loja',
  turno: { nome: 'Abertura', inicio: '07:00', fim: '15:20', pausaMin: 60 }, status, pedidaPor: 'x', pedidaEm: { seconds: 0, nanoseconds: 0, toDate: () => new Date(0) },
});

beforeAll(() => { document.body.innerHTML = '<div id="app"></div>'; ligarEventos(); });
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
  Object.assign(dados, { loja, config, equipe: [pessoa('a', 'Ana Teste', 'cx', 't1'), pessoa('b', 'Bia Teste', 'pad', 't2')], semana: daSemana, coberturas: [] });
  Object.assign(estado, {
    org: 'o', hoje: '2027-01-04', usuario: { uid: 'u' },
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
    expect(await faltasDaPadaria('Tarde', [])).toEqual(todosOsDias([2, 2, 2, 2, 2, 3, 3]));
  });
  it('só com gente de outra loja no turno, a falta aparece nele, na grade e na faixa', async () => {
    // Nina vem na segunda: a falta do dia cai de 2 para 1.
    expect(await faltasDaPadaria('Abertura', [cobertura('aprovada')])).toEqual(todosOsDias([1, 2, 2, 2, 2, 3, 3]));
    expect(document.querySelector('.state')?.textContent).toContain('Falta 1 pessoa em Padaria na segunda, somando todos os turnos');
  });
  it('pedido sem resposta não conta: a falta continua fora do turno', async () => {
    expect(await faltasDaPadaria('Abertura', [cobertura('pedida')])).toEqual([]);
  });
});
