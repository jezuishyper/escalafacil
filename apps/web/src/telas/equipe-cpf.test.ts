// @vitest-environment jsdom
// C2: na Equipe, o gerente de turno lê só os documentos das pessoas dele e o CPF repetido é conferido pelo servidor.
import { digitosVerificadoresCpf } from '@escalafacil/motor';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Docs = Record<string, { cpf?: string; telefone?: string }>;
const d = vi.hoisted(() => ({
  lista: null as unknown, porPessoa: {} as Record<string, unknown>, pediu: [] as string[][], salvou: [] as unknown[][],
  conferir: (() => Promise.resolve({ repetido: false })) as (...a: unknown[]) => Promise<{ repetido: boolean }>, perguntas: [] as unknown[][],
}));
const pessoa = (id: string, nome: string, turnoPadrao: string) => ({ id, nome, funcao: 'Caixa', setor: 'cx', turnoPadrao, sexo: 'F', consentimentoWhatsApp: false, ativo: true, historicoLojas: [], tipo: 'fixa' });
const parar = () => undefined;

vi.mock('../dados/lojas.js', async original => ({
  ...await original<object>(),
  observarLoja: (_o: string, _l: string, f: (x: unknown) => void) => { f({ id: 'l1', nome: 'Centro', assinatura: { status: 'ativa', plano: 'mensal' } }); return parar; },
  observarConfig: (_o: string, _l: string, f: (x: unknown) => void) => {
    f({ dias: [], modo: 'turnos', feriados: [], turnosArquivados: [], historico: [], pacoteRegras: '', anteciparFase40h: false, setores: [{ id: 'cx', nome: 'Caixa', minimo: 1, modoMinimo: 'dia' }],
      turnos: [{ id: 't1', nome: 'Abertura', codigo: 'A', inicio: '07:00', fim: '15:20', pausaMin: 60 }, { id: 't2', nome: 'Tarde', codigo: 'T', inicio: '11:40', fim: '20:00', pausaMin: 60 }] });
    return parar;
  },
}));
vi.mock('../dados/ferias.js', async original => ({ ...await original<object>(), observarFerias: () => parar }));
vi.mock('../dados/funcoes.js', async original => ({ ...await original<object>(), conferirCpf: (...a: unknown[]) => { d.perguntas.push(a); return d.conferir(...a); } }));
vi.mock('../dados/equipe.js', async original => ({
  ...await original<object>(),
  observarEquipe: (_o: string, _l: string, f: (x: unknown) => void) => { f([pessoa('ana', 'Ana Teste', 't1'), pessoa('bia', 'Bia Teste', 't2')]); return parar; },
  observarDocumentos: (_o: string, _l: string, f: (x: unknown) => void, falhou: (e: unknown) => void) => { if (d.lista) f(d.lista); else falhou(new Error('sem acesso')); return parar; },
  observarDocumentosDe: (_o: string, _l: string, f: (x: unknown) => void) => ({
    ver: (ids: string[]) => { d.pediu.push(ids); f(Object.fromEntries(Object.entries(d.porPessoa).filter(([id]) => ids.includes(id)))); }, desligar: parar,
  }),
  salvarColaborador: (...a: unknown[]) => { d.salvou.push(a); return Promise.resolve('x'); },
}));

const { estado, ligarEventos, mostrar } = await import('../app/nucleo.js');
const { telaEquipe } = await import('./equipe.js');

const cpfDe = (nove: string) => nove + digitosVerificadoresCpf(nove);
const DA_ANA = cpfDe('123456780');
const DA_BIA = cpfDe('234567891');
const NOVO = cpfDe('345678902');
const DOCS: Docs = { ana: { cpf: DA_ANA, telefone: '81900000001' }, bia: { cpf: DA_BIA } };
let ligado = false;

function abrir(turnos?: string[]): void {
  document.body.innerHTML = '<div id="app"></div><div id="modalRoot"></div><div id="avisos"></div>';
  Object.assign(estado, { org: 'E', hoje: '2026-12-29', usuario: { uid: 'g' }, membro: { nome: 'G', papel: 'gerente', lojas: ['l1'], ativo: true, ...(turnos ? { turnosPorLoja: { l1: turnos } } : {}) } });
  if (!ligado) { ligarEventos(); ligado = true; }
  mostrar(telaEquipe('l1'));
}
const editar = (id: string) => document.querySelector<HTMLElement>(`[data-acao="editar"][data-id="${id}"]`)?.click();
const campo = (id: string) => document.querySelector<HTMLInputElement>(`#f-${id}`);
const mudarCpf = (v: string) => { const c = campo('cpf'); if (!c) throw new Error('sem o campo CPF'); c.value = v; c.dispatchEvent(new Event('input', { bubbles: true })); c.dispatchEvent(new Event('change', { bubbles: true })); };
const salvar = () => document.querySelector<HTMLFormElement>('form[data-acao="salvar"]')?.requestSubmit();
const alerta = () => document.querySelector('form [role="alert"]')?.textContent ?? '';

beforeEach(() => { Object.assign(d, { lista: DOCS, porPessoa: { ana: DOCS.ana }, conferir: () => Promise.resolve({ repetido: false }) }); d.pediu.length = 0; d.salvou.length = 0; d.perguntas.length = 0; });

describe('Gerente de turno', () => {
  it('pede só os documentos das pessoas dele, e a tela não tem o CPF das outras', () => {
    abrir(['t1']);
    expect(d.pediu).toEqual([['ana']]);
    editar('ana');
    expect(campo('cpf')?.value.replace(/\D/g, '')).toBe(DA_ANA);
    expect(document.body.textContent).toContain('Outro turno');
  });
  it('CPF de pessoa de outro turno: o servidor avisa, a tela não diz de quem é e nada é gravado', async () => {
    d.conferir = () => Promise.resolve({ repetido: true });
    abrir(['t1']); editar('ana'); mudarCpf(DA_BIA); salvar();
    await vi.waitFor(() => { expect(alerta()).toBe('Este CPF já está cadastrado na loja.'); });
    expect(alerta()).not.toContain('Bia');
    expect(d.perguntas).toEqual([['E', 'l1', DA_BIA, 'ana']]);
    expect(d.salvou).toEqual([]);
  });
  it('sem conseguir conferir (sem internet), não grava o CPF novo; sem trocar o CPF, grava sem perguntar', async () => {
    d.conferir = () => Promise.reject(new Error('rede'));
    abrir(['t1']); editar('ana'); mudarCpf(NOVO); salvar();
    await vi.waitFor(() => { expect(alerta()).toContain('Não deu para conferir'); });
    expect(d.salvou).toEqual([]);
    mudarCpf(DA_ANA); salvar();
    await vi.waitFor(() => { expect(d.salvou).toHaveLength(1); });
    expect(d.perguntas).toHaveLength(1);
    expect(d.salvou[0]?.[4]).toEqual({ cpf: DA_ANA, telefone: '81900000001' });
  });
  it('passou do limite de consultas do dia: mostra o motivo e não grava', async () => {
    d.conferir = () => Promise.reject(Object.assign(new Error('Você já conferiu 100 CPFs hoje. Tente de novo amanhã.'), { code: 'functions/resource-exhausted' }));
    abrir(['t1']); editar('ana'); mudarCpf(NOVO); salvar();
    await vi.waitFor(() => { expect(alerta()).toBe('Não deu para conferir se o CPF já está na loja. Você já conferiu 100 CPFs hoje. Tente de novo amanhã.'); });
    expect(d.salvou).toEqual([]);
  });
  it('o CPF e o celular ainda não chegaram: não abre o cadastro (salvar apagaria os dois) e pede de novo', () => {
    d.porPessoa = {};
    abrir(['t1']); editar('ana');
    expect(campo('nome')).toBeNull();
    expect(d.pediu).toHaveLength(2);
    d.porPessoa = { ana: {} }; // pessoa sem documento: conhecida e vazia
    editar('ana'); editar('ana');
    expect(campo('nome')).not.toBeNull();
  });
});

describe('Gerente da loja inteira: como antes', () => {
  it('lê a lista e, no CPF repetido, diz de quem é', () => {
    abrir(); editar('ana'); mudarCpf(DA_BIA); salvar();
    expect(alerta()).toBe('Este CPF já é de Bia Teste nesta loja.');
    expect(d.pediu).toEqual([]);
  });
  it('CPF novo: o servidor confere; sem internet, vale a conferência pela lista e grava', async () => {
    d.conferir = () => Promise.reject(new Error('rede'));
    abrir(); editar('ana'); mudarCpf(NOVO); salvar();
    await vi.waitFor(() => { expect(d.salvou).toHaveLength(1); });
    expect(d.perguntas).toEqual([['E', 'l1', NOVO, 'ana']]);
    expect(d.salvou[0]?.[4]).toEqual({ cpf: NOVO, telefone: '81900000001' });
  });
  it('a lista de documentos falhou: não abre o cadastro, para não apagar CPF e celular', () => {
    d.lista = null;
    abrir(); editar('ana');
    expect(campo('nome')).toBeNull();
  });
});
