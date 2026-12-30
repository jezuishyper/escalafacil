// @vitest-environment jsdom
// A tela Escala de verdade, com a leitura do banco trocada por dados inventados. Quando alguém da equipe trabalha em outra
// loja, o aparelho não vê o horário de lá (achado 4.1): a tela não diz que está tudo certo, nem com um turno escolhido.
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { Celula, PacoteRegras } from '@escalafacil/motor';
import type { ConfigLoja, HorasEmOutrasLojas } from '@escalafacil/tipos';
import { estado, ligarEventos, mostrar } from '../app/nucleo.js';
import { CONFERENCIA_INCOMPLETA } from '../escaleto/escaleto.js';
import { telaEscala } from './escala.js';

const SEG = '2027-01-10';
const PACOTE: PacoteRegras = {
  id: '2026-12-42h', versao: 1, inicio: '2026-12-16', fim: '2027-12-15',
  limiteSemanalMin: 2520, limiteDiarioMin: 504, divisorSalarioHora: 210, folgasPorSemana: 2, maxDiasSeguidos: 6,
  descansoMin: { semFolga: 660, umaFolga: 2100, duasFolgas: 3540 },
  domingosSeguidos: { homemComercio: 2, homemServicos: 3, mulher: 1, naoInformado: 1 },
  pausa: { acimaDeMinCurta: 240, pausaCurtaMin: 15, acimaDeMinLonga: 360, pausaLongaMin: 60, pausaMaximaMin: 120 },
};
const dados = vi.hoisted(() => ({ fora: {} as unknown }));
const parar = () => undefined;
const turno = (id: string, nome: string, inicio: string, fim: string) => ({ id, nome, codigo: id.toUpperCase(), inicio, fim, pausaMin: 60 });
const config: ConfigLoja = {
  dias: [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: true, inicio: '07:00', fim: '20:00' })), modo: 'turnos',
  turnos: [turno('t1', 'Abertura', '07:00', '15:20'), turno('t2', 'Tarde', '11:40', '20:00')],
  setores: [{ id: 'cx', nome: 'Caixa', minimo: 0, modoMinimo: 'dia' }],
  feriados: [], turnosArquivados: [], pacoteRegras: '2026-12', anteciparFase40h: false, historico: [],
};
const loja = { id: 'l1', nome: 'Loja', cidade: 'C', cidadeId: 'c', uf: 'PE', segmento: 'comercio', cnpj: '', fuso: 'America/Recife', assinatura: { status: 'ativa', plano: 'mensal' } };
const pessoa = (id: string, turnoPadrao: string) => ({ id, nome: `${id} Teste`, funcao: '', setor: 'cx', turnoPadrao, sexo: 'M', consentimentoWhatsApp: false, ativo: true, historicoLojas: [] });
const linha = (turnoId: string, trabalho: number) => ({ dias: [0, 1, 2, 3, 4, 5, 6].map((d): Celula => (d < trabalho ? { tipo: 'TURNO', turnoId } : { tipo: 'FOLGA', turnoId: '' })), ausencias: [], versao: 1, atualizadoPor: 'x' });
type Avisar = (x: unknown) => void;

vi.mock('../dados/lojas.js', async original => ({
  ...await original<object>(), lerPacotes: () => Promise.resolve([PACOTE]),
  observarLoja: (_o: string, _l: string, f: Avisar) => { f(loja); return parar; }, observarConfig: (_o: string, _l: string, f: Avisar) => { f(config); return parar; },
}));
vi.mock('../dados/equipe.js', async original => ({ ...await original<object>(), observarEquipe: (_o: string, _l: string, f: Avisar) => { f([pessoa('ana', 't1'), pessoa('bia', 't2')]); return parar; } }));
vi.mock('../dados/ferias.js', async original => ({ ...await original<object>(), observarFerias: (_o: string, _l: string, _d: string, f: Avisar) => { f([]); return parar; } }));
vi.mock('../dados/escala.js', async original => ({
  ...await original<object>(), lerVariasSemanas: () => Promise.resolve({ linhas: new Map(), retratos: new Map() }),
  observarTurnosProntos: () => () => undefined,
  observarSemana: (_o: string, _l: string, _s: string, f: Avisar) => {
    // Ana faz 4 dias aqui e 1 em outra loja quando `fora` tem as horas dela; senão, 5 aqui.
    f({ semana: { status: 'publicada', versao: 1, pacoteUsado: '', publicadaPor: '' }, linhas: { ana: linha('t1', Object.keys(dados.fora as object).length ? 4 : 5), bia: linha('t2', 5) }, pendente: false, carregada: true });
    return parar;
  },
}));
vi.mock('../dados/coberturas.js', async original => ({ ...await original<object>(), observarQuemVem: () => parar, observarDasLojas: () => parar }));
vi.mock('../dados/funcoes.js', async original => ({ ...await original<object>(), horasEmOutrasLojas: () => Promise.resolve({ semanas: dados.fora }) }));

beforeAll(() => { document.body.innerHTML = '<div id="app"></div>'; ligarEventos(); });
beforeEach(() => { Object.assign(estado, { org: 'o', hoje: '2027-01-03', usuario: { uid: 'u' }, empresa: { modoEquipe: 'compartilhada' }, membro: { papel: 'dono', lojas: [], ativo: true } }); });

async function abrir(turnoNaTela: string, fora: HorasEmOutrasLojas): Promise<{ faixa: string; escaleto: string }> {
  dados.fora = fora;
  mostrar(telaEscala('l1', SEG));
  await vi.waitFor(() => { if (!document.querySelector('.board')) throw new Error('carregando'); });
  [...document.querySelectorAll<HTMLElement>('.turnos button')].find(b => b.textContent === turnoNaTela)?.click();
  expect(document.querySelector('.turnos [aria-pressed="true"]')?.textContent).toBe(turnoNaTela);
  return { faixa: document.querySelector('.state')?.textContent ?? '', escaleto: document.querySelector('.escaleto')?.textContent ?? '' };
}
const FORA: HorasEmOutrasLojas = { [SEG]: { ana: { minutos: 440, dias: [{ data: '2027-01-15', minutos: 440 }] } } };

it('sem ninguém em outra loja: a tela diz que os mínimos estão cobertos', async () => {
  expect((await abrir('Todos os turnos', {})).faixa).toContain('Mínimos cobertos');
  expect((await abrir('Abertura', {})).faixa).toContain('Turno Abertura: mínimos cobertos');
});

it.each(['Todos os turnos', 'Abertura', 'Tarde'])('com gente em outra loja sem o horário, em "%s": diz que a conferência ficou incompleta', async t => {
  const { faixa, escaleto } = await abrir(t, FORA);
  expect(faixa).toContain(CONFERENCIA_INCOMPLETA);
  expect(faixa).not.toMatch(/mínimos cobertos/i);
  expect(escaleto).toContain('Conferência incompleta');
  expect(escaleto).not.toContain('mínimos estão cobertos');
});
