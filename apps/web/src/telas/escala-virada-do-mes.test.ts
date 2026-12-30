// @vitest-environment jsdom
// A semana que atravessa a virada do mês: dezembro termina no dia 31 e janeiro começa no dia 1º (foto do cliente, 30/12/2026).
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { Celula, PacoteRegras } from '@escalafacil/motor';
import type { ConfigLoja } from '@escalafacil/tipos';
import { estado, ligarEventos, mostrar } from '../app/nucleo.js';
import { telaEscala } from './escala.js';
import { telaPainel } from './painel-dono.js';

const [ANTES, SEG] = ['2026-12-21', '2026-12-28'] as const;
const PACOTE: PacoteRegras = {
  id: '2026-12-42h', versao: 1, inicio: '2026-12-16', fim: '2027-12-15',
  limiteSemanalMin: 2520, limiteDiarioMin: 504, divisorSalarioHora: 210, folgasPorSemana: 2, maxDiasSeguidos: 6,
  descansoMin: { semFolga: 660, umaFolga: 2100, duasFolgas: 3540 },
  domingosSeguidos: { homemComercio: 2, homemServicos: 3, mulher: 1, naoInformado: 1 },
  pausa: { acimaDeMinCurta: 240, pausaCurtaMin: 15, acimaDeMinLonga: 360, pausaLongaMin: 60, pausaMaximaMin: 120 },
};
const parar = () => undefined;
const config: ConfigLoja = {
  dias: [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: true, inicio: '07:00', fim: '20:00' })), modo: 'unico',
  turnos: [{ id: 't1', nome: 'Abertura', codigo: 'T1', inicio: '07:00', fim: '15:20', pausaMin: 60 }],
  setores: [{ id: 'cx', nome: 'Caixa', minimo: 1, modoMinimo: 'dia' }],
  feriados: [{ id: 'ano-novo', data: '2027-01-01', nome: 'Confraternização', regra: 'OPEN_NORMAL', abrangencia: 'NACIONAL' }], turnosArquivados: [], pacoteRegras: '2026-12', anteciparFase40h: false, historico: [],
};
const loja = { id: 'l1', nome: 'Loja', cidade: 'C', cidadeId: 'c', uf: 'PE', segmento: 'comercio', cnpj: '', fuso: 'America/Recife', assinatura: { status: 'ativa', plano: 'mensal' } };
const ana = { id: 'ana', nome: 'Ana Teste', funcao: '', setor: 'cx', turnoPadrao: 't1', sexo: 'F', consentimentoWhatsApp: false, ativo: true, historicoLojas: [] };
const semana = (trabalha: number[]) => [0, 1, 2, 3, 4, 5, 6].map((d): Celula => (trabalha.includes(d) ? { tipo: 'TURNO', turnoId: 't1' } : { tipo: 'FOLGA', turnoId: '' }));
const SEG_A_SEX = semana([0, 1, 2, 3, 4]);
const gravado = vi.hoisted(() => ({ semana: [] as string[] }));
const resumos = vi.hoisted(() => ({ pedidos: [] as string[] }));
type Avisar = (x: unknown) => void;

vi.mock('../dados/lojas.js', async original => ({
  ...await original<object>(), lerPacotes: () => Promise.resolve([PACOTE]),
  observarLoja: (_o: string, _l: string, f: Avisar) => { f(loja); return parar; }, observarConfig: (_o: string, _l: string, f: Avisar) => { f(config); return parar; },
}));
vi.mock('../dados/equipe.js', async original => ({ ...await original<object>(), observarEquipe: (_o: string, _l: string, f: Avisar) => { f([ana]); return parar; } }));
vi.mock('../dados/ferias.js', async original => ({ ...await original<object>(), observarFerias: (_o: string, _l: string, _d: string, f: Avisar) => { f([]); return parar; } }));
vi.mock('../dados/escala.js', async original => ({
  ...await original<object>(),
  lerVariasSemanas: () => Promise.resolve({ linhas: new Map([[ANTES, { ana: SEG_A_SEX }]]), primeiraPublicada: ANTES, jaPublicadas: [ANTES], retratos: new Map() }),
  observarResumo: (_o: string, _l: string, qual: string, f: Avisar) => { resumos.pedidos.push(qual); f(null); return parar; },
  observarTurnosProntos: () => () => undefined,
  observarSemana: (_o: string, _l: string, qual: string, f: Avisar) => {
    gravado.semana.push(qual);
    f({ semana: { status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' }, linhas: { ana: { dias: SEG_A_SEX, ausencias: [], versao: 1, atualizadoPor: 'x' } }, pendente: false, carregada: true });
    return parar;
  },
}));

beforeAll(() => { document.body.innerHTML = '<div id="app"></div>'; ligarEventos(); });
beforeEach(() => { Object.assign(estado, { org: 'o', hoje: '2026-12-30', usuario: { uid: 'u' }, empresa: { modoEquipe: 'independentes' }, membro: { papel: 'dono', lojas: [], ativo: true } }); });

async function abrir(dia: string): Promise<string> {
  mostrar(telaEscala('l1', dia));
  await vi.waitFor(() => { if (!document.querySelector('.board')) throw new Error('carregando'); });
  return document.querySelector('#app')?.textContent.replace(/\s+/g, ' ') ?? '';
}
const colunas = () => [...document.querySelectorAll('.board thead th b')].map(x => x.textContent);
const tocar = (seletor: string) => document.querySelector<HTMLElement>(seletor)?.click();
const titulo = () => document.querySelector('h1 .no-pc')?.textContent;

it('a página de dezembro para no dia 31, e a de janeiro começa no dia 1º', async () => {
  await abrir('2026-12-28');
  expect(titulo()).toBe('28 a 31 de dezembro');
  expect(colunas()).toEqual(['28', '29', '30', '31']);
  expect(document.querySelectorAll('.days button')).toHaveLength(4);
  await abrir('2027-01-01');
  expect(titulo()).toBe('1 a 3 de janeiro de 2027');
  expect(colunas()).toEqual(['1', '2', '3']);
  // Cada linha tem as células dos dias à mostra, mais o nome e as horas.
  for (const tr of document.querySelectorAll('.board tbody tr')) expect(tr.children).toHaveLength(5);
});
it('as duas páginas são a mesma semana no banco, e sem data abre a do dia de hoje', async () => {
  gravado.semana.length = 0;
  await abrir('2026-12-28');
  await abrir('2027-01-01');
  expect(gravado.semana).toEqual([SEG, SEG]);
  await abrir('');
  expect(titulo()).toBe('28 a 31 de dezembro');
});
it('a falta do sábado aparece em janeiro; em dezembro, só o aviso de que há o que olhar lá', async () => {
  const dezembro = await abrir('2026-12-28');
  expect(dezembro).not.toContain('Falta 1 pessoa');
  expect(dezembro).not.toContain('Semana pronta');
  expect(dezembro).toContain('Dias de dezembro: mínimos cobertos');
  expect(dezembro).toContain('Em janeiro há 2 pontos para olhar.');
  expect(dezembro).not.toContain('Confraternização');
  const janeiro = await abrir('2027-01-01');
  expect(janeiro).toContain('Falta 1 pessoa em Caixa no sábado, e mais 1 falta');
  expect(janeiro).toContain('Confraternização');
  expect(janeiro).toContain('A semana começou em dezembro');
});
it('as setas e o botão levam de um mês ao outro', async () => {
  await abrir('2026-12-28');
  tocar('[data-acao="semana"][data-passo="1"]');
  expect(location.hash).toContain('/escala/2027-01-01');
  tocar('[data-acao="semana"][data-passo="-1"]');
  expect(location.hash).toContain('/escala/2026-12-21');
  tocar('[data-acao="outro-mes"]');
  expect(location.hash).toContain('/escala/2027-01-01');
  await abrir('2027-01-01');
  tocar('[data-acao="semana"][data-passo="1"]');
  expect(location.hash).toContain('/escala/2027-01-04');
  tocar('[data-acao="semana"][data-passo="-1"]');
  expect(location.hash).toContain('/escala/2026-12-28');
});
it('a pessoa: conta só do mês à mostra, e a mensagem leva a semana inteira com os meses separados', async () => {
  await abrir('2027-01-01');
  tocar('[data-acao="pessoa"][data-colab="ana"]');
  const painel = document.querySelector('.panel')?.textContent ?? '';
  expect(painel).toContain('Janeiro, do dia 1º ao dia 3');
  expect(painel).not.toContain('Dezembro, do dia');
  expect(painel).toContain('Sex, sáb e dom já são de janeiro.');
  expect(document.querySelector('.msg')?.textContent).toMatch(/:\nDEZEMBRO\nSeg 28\/12.*\n(.*\n){3}\nJANEIRO\nSex 01\/01.*\nSáb 02\/01: folga\nDom 03\/01: folga$/);
});
it('semana de um mês só fica como sempre', async () => {
  const texto = await abrir('2026-12-14');
  expect(titulo()).toBe('14 a 20 de dezembro');
  expect(colunas()).toHaveLength(7);
  expect(document.querySelector('.virada')).toBeNull();
  expect(texto).not.toContain('da semana inteira');
});
it('o Painel do dono usa a mesma divisão, com os números da semana inteira, e abre a Escala na mesma página', async () => {
  Object.assign(estado, { lojas: [loja] });
  resumos.pedidos.length = 0;
  mostrar(telaPainel());
  await vi.waitFor(() => { if (titulo() !== '28 a 31 de dezembro') throw new Error('carregando'); });
  tocar('[data-acao="semana"][data-passo="1"]');
  expect(titulo()).toBe('1 a 3 de janeiro de 2027');
  expect(document.querySelector('#app')?.textContent).toContain('Os números são da semana inteira, de 28 de dezembro a 3 de janeiro de 2027.');
  expect(resumos.pedidos).toEqual([SEG]);
  tocar('[data-acao="abrir"]');
  expect(location.hash).toContain('/escala/2027-01-01');
  tocar('[data-acao="semana"][data-passo="1"]');
  expect(titulo()).toBe('4 a 10 de janeiro de 2027');
  expect(resumos.pedidos).toEqual([SEG, '2027-01-04']);
});
