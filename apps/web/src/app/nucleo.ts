// Núcleo do app: estado da sessão, rotas por hash e despacho de eventos.
// O CSP proíbe scripts inline: em vez de onclick, cada elemento leva data-acao="nome"
// (clique e envio de formulário) ou data-mudar="nome" (digitação e escolha).
import type { Empresa, Membro } from '@escalafacil/tipos';
import type { Convite, Vinculo } from '../dados/empresas.js';
import type { LojaComId } from '../dados/lojas.js';
import type { Usuario } from '../dados/sessao.js';
import { acaoDaJanela } from '../ui/avisos.js';

export type Acao = (el: HTMLElement, ev: Event) => unknown;
export type Tela = {
  desenhar(): string;
  acoes?: Record<string, Acao>;
  /** Liga os observadores do banco; devolve a função que desliga. */
  ligar?(): (() => void) | undefined;
  /** Tela larga (escala) ou estreita (formulários). */
  larga?: boolean;
};

export type Estado = {
  /** undefined = ainda carregando. */
  usuario: Usuario | null | undefined;
  vinculos: Vinculo[] | undefined;
  /** Convites que a pessoa ainda não aceitou nem recusou. */
  convites?: Convite[];
  /** A pessoa escolheu responder os convites depois (nesta sessão). */
  convitesDepois?: boolean;
  org: string;
  empresa: Empresa | null;
  membro: Membro | null;
  lojas: LojaComId[] | undefined;
  /** Hoje no fuso de São Paulo (o motor nunca lê o relógio: a data entra daqui). */
  hoje: string;
};

export const estado: Estado = { usuario: undefined, vinculos: undefined, org: '', empresa: null, membro: null, lojas: undefined, hoje: hojeEmSaoPaulo() };

export function hojeEmSaoPaulo(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

// ---------- rotas ----------
export type Rota = { tela: string; org: string; loja: string; semana: string };

/** #/o/{org}/l/{loja}/{tela}/{semana?}  ·  #/o/{org}/{tela}  ·  #/{tela} */
export function lerRota(hash = location.hash): Rota {
  const p = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const r: Rota = { tela: '', org: '', loja: '', semana: '' };
  if (p[0] === 'o') {
    r.org = p[1] ?? '';
    if (p[2] === 'l') { r.loja = p[3] ?? ''; r.tela = p[4] ?? 'escala'; r.semana = p[5] ?? ''; } else r.tela = p[2] ?? '';
  } else r.tela = p[0] ?? '';
  return r;
}

export function caminho(r: Partial<Rota>): string {
  const x = (s: string) => encodeURIComponent(s);
  if (!r.org) return `#/${r.tela ?? ''}`;
  if (r.loja) return `#/o/${x(r.org)}/l/${x(r.loja)}/${r.tela ?? 'escala'}${r.semana ? `/${r.semana}` : ''}`;
  return `#/o/${x(r.org)}/${r.tela ?? ''}`;
}

export const ir = (r: Partial<Rota>): void => { location.hash = caminho(r); };

// ---------- desenho ----------
let telaAtual: Tela | undefined;
let desligar: (() => void) | undefined;
let moldura: (tela: Tela) => string = t => t.desenhar();
const acoesGlobais: Record<string, Acao> = {};

export function definirMoldura(f: (tela: Tela) => string): void { moldura = f; }
export function acaoGlobal(nome: string, f: Acao): void { acoesGlobais[nome] = f; }

export function mostrar(tela: Tela): void {
  if (typeof desligar === 'function') desligar();
  telaAtual = tela;
  redesenhar();
  desligar = tela.ligar?.();
}

let agendado: ReturnType<typeof setTimeout> | undefined;
let livreEm = 0;
/**
 * Pede para refazer a tela, juntando os pedidos que chegam juntos num desenho só. Para avisos do banco e
 * das mudanças guardadas: montar a semana gera centenas deles. Entre dois desenhos, deixa o dobro do
 * tempo que o último levou, para a tela responder ao toque também num celular lento.
 */
export function redesenharLogo(): void {
  agendado ??= setTimeout(redesenhar, Math.max(0, livreEm - performance.now()));
}

/** Refaz a tela atual, devolvendo o foco e a rolagem para quem usa teclado ou leitor de tela. */
export function redesenhar(): void {
  clearTimeout(agendado);
  agendado = undefined;
  const raiz = document.getElementById('app');
  if (!raiz || !telaAtual) return;
  const inicio = performance.now();
  const ativo = document.activeElement as HTMLInputElement | null;
  const id = ativo?.id;
  const cursor = id && typeof ativo.selectionStart === 'number' ? [ativo.selectionStart, ativo.selectionEnd] : null;
  const rolagem = window.scrollY;
  raiz.innerHTML = moldura(telaAtual);
  if (id) {
    const el = document.getElementById(id) as HTMLInputElement | null;
    el?.focus({ preventScroll: true });
    if (el && cursor) try { el.setSelectionRange(cursor[0] ?? null, cursor[1] ?? null); } catch { /* campo sem cursor */ }
  }
  window.scrollTo(0, rolagem);
  const fim = performance.now();
  livreEm = fim + 2 * (fim - inicio);
}

// ---------- eventos ----------
async function despachar(ev: Event, atributo: 'acao' | 'mudar'): Promise<void> {
  const el = (ev.target as HTMLElement | null)?.closest<HTMLElement>(`[data-${atributo}]`);
  if (!el) return;
  const nome = el.dataset[atributo] ?? '';
  if (atributo === 'acao') {
    if (ev.type === 'submit') ev.preventDefault();
    // Um clique num botão de envio também dispara o submit do formulário: tratamos só o submit.
    if (ev.type === 'click' && el.tagName === 'FORM') return;
  }
  if (nome.startsWith('janela-')) { ev.preventDefault(); await acaoDaJanela(nome, ev); return; }
  const f = telaAtual?.acoes?.[nome] ?? acoesGlobais[nome];
  if (!f) return;
  if (ev.type === 'click' && el.tagName === 'A') ev.preventDefault();
  await f(el, ev);
}

export function ligarEventos(): void {
  document.addEventListener('click', ev => { void despachar(ev, 'acao'); });
  document.addEventListener('submit', ev => { void despachar(ev, 'acao'); });
  // Caixas de seleção, listas e arquivos mudam no "change" (o navegador também dispara "input"
  // neles, e o arquivo seria lido duas vezes); campos de texto mudam no "input".
  const noChange = 'select, input[type=checkbox], input[type=radio], input[type=file]';
  document.addEventListener('input', ev => { if (!(ev.target as HTMLElement).matches(noChange)) void despachar(ev, 'mudar'); });
  document.addEventListener('change', ev => { if ((ev.target as HTMLElement).matches(noChange)) void despachar(ev, 'mudar'); });
}
