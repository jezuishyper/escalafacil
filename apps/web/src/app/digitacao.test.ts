// @vitest-environment jsdom
// Digitação de verdade, tecla por tecla, numa tela como a Loja: o campo em foco não pode ser recriado,
// nem perder o foco, o cursor ou o valor (bug do piloto, 20/12/2026: "1015" virava "05:00", "95" virava "59").
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ligarEventos, mostrar, redesenhar, type Tela } from './nucleo.js';

type Estado = { nome: string; codigo: string; entrada: string; pausa: string; busca: string; aviso: boolean; desenhos: number };
let s: Estado;

/** Tela parecida com a dos turnos: o código acompanha o nome (sugestão) e cada mudança redesenha. */
function tela(): Tela {
  return {
    desenhar: () => {
      s.desenhos++;
      return `
        ${s.aviso ? '<div class="alert" role="alert">Antes de salvar: confira.</div>' : ''}
        <section class="card">
          <label class="field"><span>Nome</span><input id="tn0" class="in" value="${s.nome}" data-mudar="turno" data-campo="nome"/></label>
          <label class="field"><span>Código</span><input id="tc0" class="in" value="${s.codigo}" data-mudar="turno" data-campo="codigo"/></label>
          <label class="field"><span>Início</span><input id="ti0" class="in" type="time" value="${s.entrada}" data-mudar="turno" data-campo="entrada"/></label>
          <label class="field"><span>Pausa</span><input id="tp0" class="in" type="number" value="${s.pausa}" data-mudar="turno" data-campo="pausa"/></label>
          <input id="busca" type="search" value="${s.busca}" data-mudar="busca" data-ao-vivo/>
          <p id="resumo">${s.nome} (${s.codigo}) ${s.entrada} pausa ${s.pausa} · busca ${s.busca}</p>
        </section>`;
    },
    acoes: {
      turno: el => {
        const v = (el as HTMLInputElement).value;
        const campo = el.dataset.campo as 'nome' | 'codigo' | 'entrada' | 'pausa';
        if (campo === 'nome') s.codigo = v.slice(0, 1).toUpperCase();
        s[campo] = v;
        redesenhar();
      },
      busca: el => { s.busca = (el as HTMLInputElement).value; redesenhar(); },
    },
  };
}

const campo = (id: string) => document.getElementById(id) as HTMLInputElement;
const texto = () => document.getElementById('resumo')?.textContent ?? '';

/** Uma tecla como o navegador faz: o valor muda no campo e vem o evento "input". */
function tecla(el: HTMLInputElement, ch: string): void {
  const pos = el.type === 'text' || el.type === 'search' ? el.selectionStart ?? el.value.length : el.value.length;
  el.value = el.value.slice(0, pos) + ch + el.value.slice(pos);
  if (el.type === 'text' || el.type === 'search') el.setSelectionRange(pos + 1, pos + 1);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}
const sair = (el: HTMLElement) => el.dispatchEvent(new Event('change', { bubbles: true }));
const esperar = () => new Promise(r => setTimeout(r, 0));

beforeAll(() => { document.body.innerHTML = '<div id="app"></div>'; ligarEventos(); });
beforeEach(() => {
  s = { nome: 'Abertura', codigo: 'A', entrada: '07:00', pausa: '60', busca: '', aviso: false, desenhos: 0 };
  mostrar(tela());
});

describe('digitar num campo não recria o campo nem mexe em foco, cursor ou valor', () => {
  it('nome tecla por tecla: mesmo campo, foco e cursor no lugar, sem redesenhar enquanto digita', () => {
    const nome = campo('tn0');
    nome.focus();
    nome.setSelectionRange(2, 2); // no meio: "Ab|ertura"
    const desenhos = s.desenhos;
    for (const ch of 'xyz') {
      tecla(nome, ch);
      expect(campo('tn0')).toBe(nome);
      expect(document.activeElement).toBe(nome);
    }
    expect(nome.value).toBe('Abxyzertura');
    expect(nome.selectionStart).toBe(5);
    expect(s.nome).toBe('Abxyzertura'); // o estado acompanha cada tecla
    expect(s.desenhos).toBe(desenhos); // mas a tela não foi redesenhada
  });

  it('ao sair do campo, desenha uma vez: o código sugerido aparece e o campo continua o mesmo', () => {
    const nome = campo('tn0');
    const codigo = campo('tc0');
    nome.focus();
    nome.value = '';
    for (const ch of 'Fecha') tecla(nome, ch);
    sair(nome);
    expect(campo('tn0')).toBe(nome);
    expect(campo('tc0')).toBe(codigo);
    expect(codigo.value).toBe('F');
    expect(texto()).toContain('Fecha (F)');
  });

  it('hora: "1015" tecla por tecla fica 10:15 (antes virava 05:00)', () => {
    const entrada = campo('ti0');
    entrada.focus();
    // O campo de hora não tem cursor: cada tecla completa a hora, e o navegador manda "input" e "change".
    for (const valor of ['01:00', '10:00', '10:01', '10:15']) {
      entrada.value = valor;
      entrada.dispatchEvent(new Event('input', { bubbles: true }));
      sair(entrada);
      expect(campo('ti0')).toBe(entrada);
      expect(document.activeElement).toBe(entrada);
    }
    expect(entrada.value).toBe('10:15');
    expect(s.entrada).toBe('10:15');
  });

  it('número: "95" tecla por tecla fica 95 (antes virava 59)', () => {
    const pausa = campo('tp0');
    pausa.focus();
    pausa.value = '';
    for (const ch of '95') {
      tecla(pausa, ch);
      expect(campo('tp0')).toBe(pausa);
      expect(document.activeElement).toBe(pausa);
    }
    sair(pausa);
    expect(pausa.value).toBe('95');
    expect(campo('tp0')).toBe(pausa);
  });

  it('clicar em outro campo depois de digitar: o foco fica no campo clicado', async () => {
    const nome = campo('tn0');
    const pausa = campo('tp0');
    nome.focus();
    tecla(nome, 'Z');
    // Como no navegador: o "change" do campo que perde o foco vem antes de o foco chegar ao clicado.
    sair(nome);
    pausa.focus();
    await esperar();
    expect(document.activeElement).toBe(pausa);
    expect(campo('tp0')).toBe(pausa);
    expect(campo('tn0')).toBe(nome);
    expect(nome.value).toBe('AberturaZ');
  });

  it('saiu sem mudar o valor (sem change): desenha quando o foco chega ao próximo campo', async () => {
    const nome = campo('tn0');
    const codigo = campo('tc0');
    nome.focus();
    tecla(nome, 'Q');
    codigo.focus(); // Tab: focusout no nome
    await esperar();
    expect(document.activeElement).toBe(codigo);
    expect(texto()).toContain('AberturaQ (A)');
  });

  it('o banco avisa uma mudança enquanto a pessoa digita: o campo dela não é tocado, o resto atualiza', () => {
    const nome = campo('tn0');
    nome.focus();
    tecla(nome, '!');
    s.pausa = '120';
    s.aviso = true; // aparece um aviso no alto: a tela muda de estrutura
    s.nome = 'Outro valor vindo do banco';
    redesenhar(); // fora da digitação, como faz o observador do banco
    expect(campo('tn0')).toBe(nome);
    expect(document.activeElement).toBe(nome);
    expect(nome.value).toBe('Abertura!');
    expect(campo('tp0').value).toBe('120');
    expect(document.querySelector('.alert')).not.toBeNull();
  });

  it('busca (data-ao-vivo) filtra a cada tecla sem perder o campo', () => {
    const busca = campo('busca');
    busca.focus();
    for (const ch of 'ana') {
      tecla(busca, ch);
      expect(campo('busca')).toBe(busca);
      expect(document.activeElement).toBe(busca);
    }
    expect(texto()).toContain('busca ana');
  });
});
