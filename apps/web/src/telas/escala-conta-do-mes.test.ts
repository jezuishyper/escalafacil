// @vitest-environment jsdom
// A conta do mês na semana da pessoa, e o rascunho da semana seguinte: avisa, sem travar (áudio do cliente, 30/12/2026).
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { Celula, PacoteRegras } from '@escalafacil/motor';
import type { ConfigLoja, RetratoDaConfig } from '@escalafacil/tipos';
import { estado, ligarEventos, mostrar } from '../app/nucleo.js';
import { telaEscala } from './escala.js';

// A semana de 24 a 30/01/2027, e a seguinte, que atravessa a virada do mês.
const [ANTES, SEG, DEPOIS] = ['2027-01-17', '2027-01-24', '2027-01-31'] as const;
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
  setores: [{ id: 'cx', nome: 'Caixa', minimo: 0, modoMinimo: 'dia' }],
  feriados: [], turnosArquivados: [], pacoteRegras: '2026-12', anteciparFase40h: false, historico: [],
};
const loja = { id: 'l1', nome: 'Loja', cidade: 'C', cidadeId: 'c', uf: 'PE', segmento: 'comercio', cnpj: '', fuso: 'America/Recife', assinatura: { status: 'ativa', plano: 'mensal' } };
const ana = { id: 'ana', nome: 'Ana Teste', funcao: '', setor: 'cx', turnoPadrao: 't1', sexo: 'F', consentimentoWhatsApp: false, ativo: true, historicoLojas: [] };
const semana = (trabalha: number[]) => [0, 1, 2, 3, 4, 5, 6].map((d): Celula => (trabalha.includes(d) ? { tipo: 'TURNO', turnoId: 't1' } : { tipo: 'FOLGA', turnoId: '' }));
const [DOM_A_QUI, TER_A_SAB] = [semana([0, 1, 2, 3, 4]), semana([2, 3, 4, 5, 6])];
const dados = vi.hoisted(() => ({ depois: undefined as unknown, publicada: false }));
type Avisar = (x: unknown) => void;

vi.mock('../dados/lojas.js', async original => ({
  ...await original<object>(), lerPacotes: () => Promise.resolve([PACOTE]),
  observarLoja: (_o: string, _l: string, f: Avisar) => { f(loja); return parar; }, observarConfig: (_o: string, _l: string, f: Avisar) => { f(config); return parar; },
}));
vi.mock('../dados/equipe.js', async original => ({ ...await original<object>(), observarEquipe: (_o: string, _l: string, f: Avisar) => { f([ana]); return parar; } }));
vi.mock('../dados/ferias.js', async original => ({ ...await original<object>(), observarFerias: (_o: string, _l: string, _d: string, f: Avisar) => { f([]); return parar; } }));
vi.mock('../dados/escala.js', async original => ({
  ...await original<object>(),
  lerVariasSemanas: () => Promise.resolve({
    linhas: new Map([[ANTES, { ana: DOM_A_QUI }], [DEPOIS, { ana: dados.depois }]]), primeiraPublicada: ANTES,
    jaPublicadas: dados.publicada ? [ANTES, DEPOIS] : [ANTES],
    retratos: new Map(dados.publicada ? [[DEPOIS, { ...config, ferias: {} } as unknown as RetratoDaConfig]] : []),
  }),
  observarTurnosProntos: () => () => undefined,
  observarSemana: (_o: string, _l: string, _s: string, f: Avisar) => {
    f({ semana: { status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' }, linhas: { ana: { dias: TER_A_SAB, ausencias: [], versao: 1, atualizadoPor: 'x' } }, pendente: false, carregada: true });
    return parar;
  },
}));

beforeAll(() => { document.body.innerHTML = '<div id="app"></div>'; ligarEventos(); });
beforeEach(() => { Object.assign(estado, { org: 'o', hoje: '2027-01-17', usuario: { uid: 'u' }, empresa: { modoEquipe: 'independentes' }, membro: { papel: 'dono', lojas: [], ativo: true } }); });

async function abrir(depois: Celula[], publicada = false): Promise<string> {
  Object.assign(dados, { depois, publicada });
  mostrar(telaEscala('l1', SEG));
  await vi.waitFor(() => { if (!document.querySelector('.board')) throw new Error('carregando'); });
  return document.querySelector('.escaleto')?.textContent ?? '';
}

it('o rascunho da semana seguinte não aponta problema aqui, e o Escaleto avisa quem vai precisar de ajuste lá', async () => {
  const texto = await abrir(DOM_A_QUI);
  expect(texto).not.toContain('dias seguidos de trabalho');
  expect(texto).toContain('Na semana seguinte (31 de janeiro a 6 de fevereiro), 1 pessoa vai precisar de ajuste');
  expect(texto).toContain('Ana Teste');
});
it('sem conflito no rascunho da frente, nenhum aviso', async () => {
  expect(await abrir(semana([2, 3, 4, 5]))).not.toContain('vai precisar de ajuste');
});
it('a seguinte já publicada manda: o problema aparece aqui', async () => {
  const texto = await abrir(DOM_A_QUI, true);
  expect(texto).toContain('10 dias seguidos');
  expect(texto).not.toContain('vai precisar de ajuste');
});
it('a semana da pessoa mostra a conta do mês e diz o que não recomeça no dia 1º', async () => {
  await abrir(DOM_A_QUI);
  document.querySelector<HTMLElement>('[data-acao="pessoa"][data-colab="ana"]')?.click();
  const painel = document.querySelector('.panel')?.textContent.replace(/\s+/g, ' ') ?? '';
  expect(painel).toContain('Janeiro, do dia 17 ao dia 30');
  expect(painel).toContain('Domingos1 trabalhado, 1 de folga');
  expect(painel).toContain('Os limites de domingos e de dias seguidos continuam valendo de um mês para o outro.');
});
