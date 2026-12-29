// @vitest-environment jsdom
// Janela de confirmação: espera à mostra enquanto o servidor responde e foco preso nela.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ligarEventos } from '../app/nucleo.js';
import { confirmar, fecharJanela, janelaAberta } from './avisos.js';

ligarEventos();
const botao = (rotulo: string) => [...document.querySelectorAll<HTMLButtonElement>('#modalRoot button')].find(b => b.textContent === rotulo);
const tecla = (key: string, shiftKey = false) => { const ev = new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }); (document.activeElement ?? document.body).dispatchEvent(ev); return ev; };
const passar = () => new Promise(r => { setTimeout(r, 0); });
const adiado = () => { let soltar: () => void = () => undefined; const promessa = new Promise<void>(r => { soltar = r; }); return { promessa, soltar }; };

beforeEach(() => {
  if (janelaAberta()) fecharJanela(false);
  document.body.innerHTML = '<div id="app"><button id="abre">Abrir</button><button id="outro">Outro</button></div><div id="modalRoot"></div><div id="toast" hidden></div>';
  document.getElementById('abre')?.focus();
});

describe('espera do servidor', () => {
  it('com `espera`, a janela fica aberta dizendo o que faz e não aceita o segundo clique', async () => {
    const { promessa, soltar } = adiado();
    const executar = vi.fn(() => promessa);
    confirmar({ titulo: 'Aprovar?', acoes: [{ rotulo: 'Aprovar', espera: 'Aprovando...', executar }] });
    botao('Aprovar')?.click();
    await passar();
    expect(janelaAberta()).toBe(true);
    expect(botao('Aprovando...')?.disabled).toBe(true);
    document.querySelector('#modalRoot form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    tecla('Escape');
    document.querySelector<HTMLElement>('.modal')?.click();
    await passar();
    expect(executar).toHaveBeenCalledTimes(1);
    expect(janelaAberta()).toBe(true);
    soltar();
    await passar();
    expect(janelaAberta()).toBe(false);
    expect(document.activeElement?.id).toBe('abre');
  });
  it('a resposta pode abrir outra janela (ex.: o servidor recusou): ela fica, e o foco volta a quem abriu a primeira', async () => {
    confirmar({ titulo: 'Aprovar?', acoes: [{ rotulo: 'Aprovar', espera: 'Aprovando...', executar: async () => { await passar(); confirmar({ titulo: 'Fora da regra', acoes: [], cancelar: 'Entendi' }); } }] });
    botao('Aprovar')?.click();
    await passar(); await passar(); await passar();
    expect(document.getElementById('janelaTitulo')?.textContent).toBe('Fora da regra');
    expect(document.querySelectorAll('.modal')).toHaveLength(1);
    botao('Entendi')?.click();
    await passar();
    expect(janelaAberta()).toBe(false);
    expect(document.activeElement?.id).toBe('abre');
  });
  it('se a ação falhar, a janela não fica presa', async () => {
    const guardar = (ev: PromiseRejectionEvent | Error) => ev;
    process.once('unhandledRejection', guardar as never);
    confirmar({ titulo: 'Aprovar?', acoes: [{ rotulo: 'Aprovar', espera: 'Aprovando...', executar: () => Promise.reject(new Error('caiu')) }] });
    botao('Aprovar')?.click();
    await passar(); await passar();
    expect(janelaAberta()).toBe(false);
  });
  it('sem `espera`, fecha na hora, como antes', async () => {
    const { promessa, soltar } = adiado();
    confirmar({ titulo: 'Refazer?', acoes: [{ rotulo: 'Refazer', executar: () => promessa }] });
    botao('Refazer')?.click();
    await passar();
    expect(janelaAberta()).toBe(false);
    soltar();
  });
});

describe('foco preso na janela', () => {
  it('Tab no último volta ao primeiro, e Shift+Tab no primeiro vai ao último', () => {
    confirmar({ titulo: 'Aprovar?', acoes: [{ rotulo: 'Aprovar', executar: () => undefined }] });
    expect(document.activeElement?.textContent).toBe('Cancelar');
    expect(tecla('Tab').defaultPrevented).toBe(true);
    expect(document.activeElement?.textContent).toBe('Aprovar');
    tecla('Tab', true);
    expect(document.activeElement?.textContent).toBe('Cancelar');
  });
  it('se o foco escapou para a página, o Tab traz de volta', () => {
    confirmar({ titulo: 'Aprovar?', acoes: [{ rotulo: 'Aprovar', executar: () => undefined }] });
    document.getElementById('outro')?.focus();
    tecla('Tab');
    expect(document.activeElement?.textContent).toBe('Aprovar');
  });
  it('sem janela, o Tab segue normal', () => {
    expect(tecla('Tab').defaultPrevented).toBe(false);
  });
});
