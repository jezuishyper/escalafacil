// Entrar. Não há "criar conta": empresas são cadastradas pelo admin da plataforma e as
// pessoas chegam por convite (link para definir a senha). Visual da tela de entrada do legado.
import { NOMES_DIAS } from '@escalafacil/motor';
import { mensagemDeErro } from '../dados/erros.js';
import { confirmarCodigo, entrar, esqueciSenha } from '../dados/sessao.js';
import type { Tela } from '../app/nucleo.js';
import { redesenhar } from '../app/nucleo.js';
import { LOGO, esc } from '../ui/html.js';

let animou = false;

export function telaEntrar(): Tela {
  const t = { email: '', erro: '', info: '', aguarde: false, codigo: false };
  // Uma semana de exemplo: cinco dias de barra, dois de folga, todos os dias cobertos.
  const demo: [string, number[], number][] = [['Ana', [1, 2], 0], ['Bruno', [0, 5], 1], ['Daniela', [3, 4], 0], ['Eduardo', [4, 6], 1], ['Gabriela', [5, 6], 0]];
  return {
    desenhar() {
      const tocar = animou ? '' : 'play';
      animou = true;
      return `
        <div class="enter">
          <header class="rail hero">
            <div class="logo">${LOGO}EscalaFácil</div>
            <b>A escala da semana pronta, dentro da lei.</b>
            <div class="demo ${tocar}" aria-hidden="true">
              <span></span>${NOMES_DIAS.map(d => `<span class="d">${d}</span>`).join('')}
              ${demo.map(([nome, folgas, tarde], r) => `<span>${nome}</span>${NOMES_DIAS.map((_, d) => folgas.includes(d)
                ? `<span class="f" style="--n:${r + d}">Folga</span>`
                : `<span class="w"><span class="bar"><i style="left:${tarde ? 33 : 0}%;width:67%"></i></span></span>`).join('')}`).join('')}
            </div>
          </header>
          <main>
            ${t.codigo ? `<form data-acao="codigo" novalidate>
              <h1>Verificação em duas etapas</h1>
              ${t.erro ? `<div role="alert" class="alert">${esc(t.erro)}</div>` : ''}
              <p class="text">Abra o aplicativo autenticador do seu celular e digite o código de 6 números do EscalaFácil.</p>
              <label class="field">Código
                <input id="codigo" class="in codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="7" pattern="[0-9 ]{6,7}" required />
              </label>
              <button type="submit" class="btn main big" ${t.aguarde ? 'disabled' : ''}>${t.aguarde ? 'Conferindo...' : 'Entrar'}</button>
              <button type="button" class="link" data-acao="voltar">Voltar</button>
            </form>` : `<form data-acao="entrar" novalidate>
              <h1>Entrar</h1>
              ${t.erro ? `<div role="alert" class="alert">${esc(t.erro)}</div>` : ''}
              ${t.info ? `<div role="status" class="good">${esc(t.info)}</div>` : ''}
              <label class="field">E-mail
                <input id="email" class="in" type="email" autocomplete="email" required value="${esc(t.email)}" data-mudar="email" />
              </label>
              <div class="field">
                <label for="senha">Senha</label>
                <div class="pass">
                  <input id="senha" class="in" type="password" required minlength="6" autocomplete="current-password" />
                  <button type="button" class="link" aria-label="Mostrar senha" data-acao="ver-senha">Mostrar</button>
                </div>
              </div>
              <button type="submit" class="btn main big" ${t.aguarde ? 'disabled' : ''}>${t.aguarde ? 'Aguarde...' : 'Entrar'}</button>
              <div class="between" style="gap:0 16px">
                <button type="button" class="link" data-acao="esqueci">Esqueci a senha</button>
              </div>
              <p class="muted">Recebeu um convite? Abra o link do convite para criar sua senha e depois entre aqui.</p>
            </form>`}
          </main>
        </div>`;
    },
    acoes: {
      email: el => { t.email = (el as HTMLInputElement).value; },
      'ver-senha': el => {
        const campo = document.getElementById('senha') as HTMLInputElement;
        const ver = campo.type === 'password';
        campo.type = ver ? 'text' : 'password';
        el.textContent = ver ? 'Ocultar' : 'Mostrar';
        el.setAttribute('aria-label', ver ? 'Ocultar senha' : 'Mostrar senha');
      },
      entrar: async () => {
        const senha = (document.getElementById('senha') as HTMLInputElement).value;
        if (!t.email.trim() || !senha) { t.erro = 'Preencha o e-mail e a senha.'; t.info = ''; redesenhar(); return; }
        t.aguarde = true; t.erro = ''; t.info = ''; redesenhar();
        try {
          // A sessão muda e o app troca de tela sozinho. Com as duas etapas ligadas, ainda pede o código.
          if (await entrar(t.email, senha) === 'codigo') { t.aguarde = false; t.codigo = true; redesenhar(); document.getElementById('codigo')?.focus(); }
        } catch (e) {
          t.aguarde = false; t.erro = mensagemDeErro(e); redesenhar();
        }
      },
      codigo: async () => {
        const codigo = (document.getElementById('codigo') as HTMLInputElement).value;
        if (codigo.replace(/\D/g, '').length !== 6) { t.erro = 'Digite o código de 6 números do aplicativo.'; redesenhar(); return; }
        t.aguarde = true; t.erro = ''; redesenhar();
        try { await confirmarCodigo(codigo); } catch (e) { t.aguarde = false; t.erro = mensagemDeErro(e); redesenhar(); }
      },
      voltar: () => { Object.assign(t, { codigo: false, erro: '', aguarde: false }); redesenhar(); },
      esqueci: async () => {
        if (!t.email.trim()) { t.erro = 'Escreva o seu e-mail acima e toque de novo em "Esqueci a senha".'; t.info = ''; redesenhar(); return; }
        try {
          await esqueciSenha(t.email);
          t.erro = ''; t.info = 'Se esse e-mail tiver conta, enviamos um link para criar uma senha nova.';
        } catch (e) {
          // Não diz se o e-mail existe: só erros de formato ou de conexão aparecem.
          const msg = mensagemDeErro(e);
          t.info = ''; t.erro = msg === 'E-mail ou senha incorretos.' ? '' : msg;
          if (!t.erro) t.info = 'Se esse e-mail tiver conta, enviamos um link para criar uma senha nova.';
        }
        redesenhar();
      },
    },
  };
}
