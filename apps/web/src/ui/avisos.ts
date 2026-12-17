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

export type AcaoDaJanela = { rotulo: string; /** `dados`: campos com nome que vieram no miolo da janela. */ executar: (valor: string, dados: FormData) => void | Promise<void> };
type Janela = { acoes: AcaoDaJanela[]; aoCancelar?: (() => void) | undefined; campo: boolean };
let janela: Janela | undefined;
let focoAntes: HTMLElement | null = null;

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
  focoAntes = document.activeElement as HTMLElement | null;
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
  if (!janela) return;
  if (nome === 'janela-fora') { if (ev.target === ev.currentTarget || (ev.target as HTMLElement).classList.contains('modal')) fecharJanela(); return; }
  if (nome === 'janela-cancelar') { fecharJanela(); return; }
  const i = Number(nome.slice('janela-'.length));
  const acao = janela.acoes[i];
  if (!acao) return;
  const campo = document.querySelector<HTMLTextAreaElement>('#janelaCampo');
  const valor = campo?.value.trim() ?? '';
  if (janela.campo && !valor) { campo?.reportValidity(); return; }
  const dados = new FormData(document.querySelector<HTMLFormElement>('#modalRoot form') ?? undefined);
  fecharJanela(false);
  await acao.executar(valor, dados);
}

document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && janela) fecharJanela(); });
