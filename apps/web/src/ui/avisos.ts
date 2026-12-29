// Aviso rápido (toast) e janela de confirmação, como no legado.
import { esc } from './html.js';

let relogio: ReturnType<typeof setTimeout> | undefined;
export function avisar(msg: string): void {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(relogio);
  relogio = setTimeout(() => { el.hidden = true; }, Math.min(12000, 4200 + Math.max(0, msg.length - 90) * 40));
}

export type AcaoDaJanela = {
  rotulo: string;
  /** Ação que espera o servidor: a janela fica aberta com este texto no botão ("Aprovando...") até a resposta. */
  espera?: string;
  /** `dados`: campos com nome que vieram no miolo da janela. */
  executar: (valor: string, dados: FormData) => void | Promise<void>;
};
type Janela = { acoes: AcaoDaJanela[]; aoCancelar?: (() => void) | undefined; campo: boolean; /** Esperando o servidor: não fecha nem aceita outro clique. */ esperando?: boolean };
let janela: Janela | undefined;
let focoAntes: HTMLElement | null = null;
/** Depois deste tempo sem resposta, a pessoa pode fechar a janela e seguir usando o app. */
const DEMOROU_MS = 10000;

/**
 * Janela de confirmação. A primeira ação é a recomendada. Com `campo`, pede um texto
 * (ex.: o motivo de reabrir) e só libera as ações quando ele foi preenchido.
 */
export function confirmar(o: {
  titulo: string; texto?: string; lista?: string[]; acoes: AcaoDaJanela[]; cancelar?: string; aoCancelar?: () => void;
  campo?: { rotulo: string; dica?: string; max?: number };
  /** HTML já escapado por quem chama (ex.: prévia do antes e depois). */
  miolo?: string;
}): void {
  const raiz = document.getElementById('modalRoot');
  if (!raiz) return;
  // Uma janela que abre outra (ex.: o servidor recusou): o foco volta para quem abriu a primeira.
  if (!janela) focoAntes = document.activeElement as HTMLElement | null;
  janela = { acoes: o.acoes, aoCancelar: o.aoCancelar, campo: !!o.campo };
  raiz.innerHTML = `
    <div class="modal" data-acao="janela-fora">
      <form role="dialog" aria-modal="true" aria-labelledby="janelaTitulo" class="card" data-acao="janela-0">
        <h2 id="janelaTitulo">${esc(o.titulo)}</h2>
        ${o.texto ? `<p class="text">${esc(o.texto)}</p>` : ''}
        ${o.miolo ?? ''}
        ${o.lista?.length ? `<ul>${o.lista.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
        ${o.campo ? `<label class="field">${esc(o.campo.rotulo)}
          <textarea id="janelaCampo" class="in" rows="3" required maxlength="${o.campo.max ?? 500}"></textarea>
          ${o.campo.dica ? `<small>${esc(o.campo.dica)}</small>` : ''}</label>` : ''}
        <div class="acts">
          ${o.acoes.map((a, i) => `<button type="${i === 0 ? 'submit' : 'button'}" class="btn ${i === 0 ? 'main' : ''}" ${i === 0 ? '' : `data-acao="janela-${i}"`}>${esc(a.rotulo)}</button>`).join('')}
          <button type="button" class="btn ${o.acoes.length ? 'bare' : 'main'}" data-acao="janela-cancelar">${esc(o.cancelar ?? 'Cancelar')}</button>
        </div>
      </form>
    </div>`;
  (raiz.querySelector<HTMLElement>('#janelaCampo, #modalRoot input') ?? raiz.querySelector<HTMLElement>('[data-acao="janela-cancelar"]'))?.focus({ preventScroll: true }); // janela longa abre do começo
}

export const janelaAberta = (): boolean => !!janela;

export function fecharJanela(cancelou = true): void {
  const atual = janela;
  janela = undefined;
  const raiz = document.getElementById('modalRoot');
  if (raiz) raiz.innerHTML = '';
  focoAntes?.focus?.({ preventScroll: true });
  if (cancelou) atual?.aoCancelar?.();
}

/** Chamado pelo despachante de eventos para data-acao="janela-*". */
export async function acaoDaJanela(nome: string, ev: Event): Promise<void> {
  const atual = janela;
  if (!atual || atual.esperando) return;
  if (nome === 'janela-fora') { if (ev.target === ev.currentTarget || (ev.target as HTMLElement).classList.contains('modal')) fecharJanela(); return; }
  if (nome === 'janela-cancelar') { fecharJanela(); return; }
  const i = Number(nome.slice('janela-'.length));
  const acao = atual.acoes[i];
  if (!acao) return;
  const campo = document.querySelector<HTMLTextAreaElement>('#janelaCampo');
  const valor = campo?.value.trim() ?? '';
  if (atual.campo && !valor) { campo?.reportValidity(); return; }
  const dados = new FormData(document.querySelector<HTMLFormElement>('#modalRoot form') ?? undefined);
  if (!acao.espera) { fecharJanela(false); await acao.executar(valor, dados); return; }
  const demorou = mostrarEspera(atual, i, acao.espera);
  try { await acao.executar(valor, dados); } finally {
    clearTimeout(demorou);
    // A própria ação pode ter aberto outra janela (ex.: o motivo da recusa): essa fica.
    if (janela === atual) fecharJanela(false);
  }
}

/** Andamento de uma ação demorada ("Aprovando 2 de 6..."), no botão da janela que espera. */
export function andamento(texto: string): void {
  const botao = janela?.esperando ? document.querySelector<HTMLElement>('#modalRoot [data-espera]') : null;
  if (botao) botao.textContent = texto;
}

/** Trava a janela e diz o que está acontecendo, até o servidor responder. */
function mostrarEspera(atual: Janela, i: number, texto: string): ReturnType<typeof setTimeout> {
  atual.esperando = true;
  const form = document.querySelector<HTMLElement>('#modalRoot form');
  form?.setAttribute('aria-busy', 'true');
  form?.querySelectorAll<HTMLButtonElement | HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('button, input, select, textarea').forEach(x => { x.disabled = true; });
  const botao = form?.querySelectorAll<HTMLButtonElement>('.acts .btn')[i];
  if (botao) { botao.textContent = texto; botao.dataset.espera = ''; }
  if (form) { form.tabIndex = -1; form.focus({ preventScroll: true }); }
  const cancelar = form?.querySelector<HTMLButtonElement>('[data-acao="janela-cancelar"]');
  if (cancelar) cancelar.hidden = true;
  return setTimeout(() => {
    if (janela !== atual || !cancelar) return;
    atual.esperando = false;
    atual.aoCancelar = undefined; // o pedido já foi: fechar não desfaz
    atual.acoes = [];
    cancelar.insertAdjacentHTML('beforebegin', '<p class="muted" role="status">Está demorando mais que o normal. Pode fechar: a resposta aparece aqui quando chegar.</p>');
    cancelar.textContent = 'Fechar';
    cancelar.hidden = false;
    cancelar.disabled = false;
  }, DEMOROU_MS);
}

/** Tab e Shift+Tab dão a volta dentro da janela, sem ir para a página de trás. */
function prenderFoco(ev: KeyboardEvent): void {
  const form = document.querySelector<HTMLElement>('#modalRoot form');
  if (!form) return;
  const alvos = [...form.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href], summary')].filter(x => !(x as HTMLButtonElement).disabled && !x.hidden);
  const foco = document.activeElement as HTMLElement | null;
  const primeiro = alvos[0];
  const ultimo = alvos[alvos.length - 1];
  if (!primeiro || !ultimo) { ev.preventDefault(); return; }
  if (!foco || !form.contains(foco) || foco === (ev.shiftKey ? primeiro : ultimo)) {
    ev.preventDefault();
    (ev.shiftKey ? ultimo : primeiro).focus();
  }
}

document.addEventListener('keydown', ev => {
  if (!janela) return;
  if (ev.key === 'Escape' && !janela.esperando) fecharJanela();
  else if (ev.key === 'Tab') prenderFoco(ev);
});
