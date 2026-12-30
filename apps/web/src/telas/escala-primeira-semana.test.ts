// @vitest-environment jsdom
// A tela Escala com um rascunho ao lado: antes da primeira semana publicada ele não conta; depois, conta.
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { Celula, PacoteRegras } from '@escalafacil/motor';
import type { ConfigLoja, Semana } from '@escalafacil/tipos';
import { estado, ligarEventos, mostrar } from '../app/nucleo.js';
import { telaEscala } from './escala.js';

const [ANTES, SEG] = ['2027-01-03', '2027-01-10'];
const PACOTE: PacoteRegras = {
  id: '2026-12-42h', versao: 1, inicio: '2026-12-16', fim: '2027-12-15',
  limiteSemanalMin: 2520, limiteDiarioMin: 504, divisorSalarioHora: 210, folgasPorSemana: 2, maxDiasSeguidos: 6,
  descansoMin: { semFolga: 660, umaFolga: 2100, duasFolgas: 3540 },
  domingosSeguidos: { homemComercio: 2, homemServicos: 3, mulher: 1, naoInformado: 1 },
  pausa: { acimaDeMinCurta: 240, pausaCurtaMin: 15, acimaDeMinLonga: 360, pausaLongaMin: 60, pausaMaximaMin: 120 },
};
const dados = vi.hoisted(() => ({ primeira: undefined as string | null | undefined, status: 'rascunho' as Semana['status'] }));
const parar = () => undefined;
const config: ConfigLoja = {
  dias: [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: true, inicio: '07:00', fim: '20:00' })), modo: 'unico',
  turnos: [{ id: 't1', nome: 'Abertura', codigo: 'T1', inicio: '07:00', fim: '15:20', pausaMin: 60 }],
  setores: [{ id: 'cx', nome: 'Caixa', minimo: 0, modoMinimo: 'dia' }],
  feriados: [], turnosArquivados: [], pacoteRegras: '2026-12', anteciparFase40h: false, historico: [],
};
const loja = { id: 'l1', nome: 'Loja', cidade: 'C', cidadeId: 'c', uf: 'PE', segmento: 'comercio', cnpj: '', fuso: 'America/Recife', assinatura: { status: 'ativa', plano: 'mensal' } };
const ana = { id: 'ana', nome: 'Ana Teste', funcao: '', setor: 'cx', turnoPadrao: 't1', sexo: 'F', consentimentoWhatsApp: false, ativo: true, historicoLojas: [] };
/** Domingo e de quarta a sábado nas duas semanas: 2 domingos seguidos, se a anterior contar. */
const dias = [0, 1, 2, 3, 4, 5, 6].map((d): Celula => (d === 0 || d >= 3 ? { tipo: 'TURNO', turnoId: 't1' } : { tipo: 'FOLGA', turnoId: '' }));
type Avisar = (x: unknown) => void;

vi.mock('../dados/lojas.js', async original => ({
  ...await original<object>(), lerPacotes: () => Promise.resolve([PACOTE]),
  observarLoja: (_o: string, _l: string, f: Avisar) => { f(loja); return parar; }, observarConfig: (_o: string, _l: string, f: Avisar) => { f(config); return parar; },
}));
vi.mock('../dados/equipe.js', async original => ({ ...await original<object>(), observarEquipe: (_o: string, _l: string, f: Avisar) => { f([ana]); return parar; } }));
vi.mock('../dados/ferias.js', async original => ({ ...await original<object>(), observarFerias: (_o: string, _l: string, _d: string, f: Avisar) => { f([]); return parar; } }));
vi.mock('../dados/escala.js', async original => ({
  ...await original<object>(),
  lerVariasSemanas: () => Promise.resolve({ linhas: new Map([[ANTES, { ana: dias }]]), retratos: new Map(), ...(dados.primeira !== undefined ? { primeiraPublicada: dados.primeira } : {}) }),
  observarTurnosProntos: () => () => undefined,
  observarSemana: (_o: string, _l: string, _s: string, f: Avisar) => {
    f({ semana: { status: dados.status, versao: 1, pacoteUsado: '', publicadaPor: '' }, linhas: { ana: { dias, ausencias: [], versao: 1, atualizadoPor: 'x' } }, pendente: false, carregada: true });
    return parar;
  },
}));

beforeAll(() => { document.body.innerHTML = '<div id="app"></div>'; ligarEventos(); });
beforeEach(() => { Object.assign(estado, { org: 'o', hoje: '2027-01-03', usuario: { uid: 'u' }, empresa: { modoEquipe: 'independentes' }, membro: { papel: 'dono', lojas: [], ativo: true } }); });

async function escaleto(primeira: string | null | undefined, status: Semana['status'] = 'rascunho'): Promise<string> {
  Object.assign(dados, { primeira, status });
  mostrar(telaEscala('l1', SEG ?? ''));
  await vi.waitFor(() => { if (!document.querySelector('.board')) throw new Error('carregando'); });
  return document.querySelector('.escaleto')?.textContent ?? '';
}
const COMECO = 'começa na primeira semana publicada';

it('nenhuma publicada: o rascunho da semana anterior não conta, e o Escaleto diz de onde a contagem começa', async () => {
  const texto = await escaleto(null);
  expect(texto).toContain(COMECO);
  expect(texto).not.toContain('domingos seguidos');
});
it('a anterior publicada: o domingo dela conta, e o aviso sai', async () => {
  const texto = await escaleto(ANTES);
  expect(texto).toContain('2 domingos seguidos');
  expect(texto).not.toContain(COMECO);
});
it('esta acabou de ser publicada (a primeira da loja): o aviso sai e a anterior segue sem contar', async () => {
  const texto = await escaleto(null, 'publicada');
  expect(texto).not.toContain(COMECO);
  expect(texto).not.toContain('domingos seguidos');
});
it('sem saber qual é a primeira (sem internet): conta tudo, como antes', async () => {
  const texto = await escaleto(undefined);
  expect(texto).toContain('2 domingos seguidos');
  expect(texto).not.toContain(COMECO);
});

/** Abre a semana e devolve os dias do cabeçalho da grade, na ordem ("Dom 27"). */
async function cabecalho(semana: string): Promise<string[]> {
  Object.assign(dados, { primeira: null, status: 'rascunho' });
  mostrar(telaEscala('l1', semana));
  await vi.waitFor(() => { if (!document.querySelector('.board thead')) throw new Error('carregando'); });
  return [...document.querySelectorAll('.board thead th:not(:first-child) > span')].map(x => (x.textContent ?? '').replace(/(\D)(\d)/, '$1 $2'));
}
const passar = (passo: 1 | -1) => { document.querySelector<HTMLElement>(`[data-acao="semana"][data-passo="${passo}"]`)?.click(); return location.hash; };

it('a semana vai de domingo a sábado, e as setas andam de domingo em domingo', async () => {
  expect(await cabecalho('2027-01-10')).toEqual(['Dom 10', 'Seg 11', 'Ter 12', 'Qua 13', 'Qui 14', 'Sex 15', 'Sáb 16']);
  expect(passar(1)).toContain('2027-01-17');
  expect(passar(-1)).toContain('2027-01-03');
  // Um endereço salvo de quando a semana começava na segunda abre a semana que tem esse dia.
  expect((await cabecalho('2027-01-11'))[0]).toBe('Dom 10');
});
it('a primeira semana de domingo é a de 27/12/2026; a de antes continua de segunda a domingo', async () => {
  expect((await cabecalho('2026-12-27'))[0]).toBe('Dom 27');
  expect(passar(-1)).toContain('2026-12-21');
  expect(await cabecalho('2026-12-21')).toEqual(['Seg 21', 'Ter 22', 'Qua 23', 'Qui 24', 'Sex 25', 'Sáb 26', 'Dom 27']);
  expect(passar(1)).toContain('2026-12-27');
});
