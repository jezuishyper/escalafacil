// Verificação em duas etapas do admin da plataforma: ativar com um aplicativo autenticador
// (Google Authenticator, Microsoft Authenticator, 1Password...). Sem ela, a área do admin não abre.
import type { TotpSecret } from 'firebase/auth';
import { renderSVG } from 'uqr';
import { estado, redesenhar, type Tela } from '../app/nucleo.js';
import { mensagemDeErro } from '../dados/erros.js';
import { ativarDuasEtapas, prepararDuasEtapas, sair } from '../dados/sessao.js';
import { avisar } from '../ui/avisos.js';
import { ICONE, esc } from '../ui/html.js';

export function telaDuasEtapas(): Tela {
  const s = {
    preparo: undefined as { segredo: TotpSecret; chave: string; endereco: string } | undefined,
    aguarde: false,
    erro: '',
  };
  const ativou = estado.usuario?.temDuasEtapas === true;
  // Chave em grupos de 4 letras, mais fácil de digitar no celular.
  const grupos = (chave: string) => chave.match(/.{1,4}/g)?.join(' ') ?? chave;

  return {
    desenhar() {
      if (ativou) {
        return `<section class="card pad stack" aria-labelledby="t2">
          <span class="ic-grande" aria-hidden="true">${ICONE.alerta}</span>
          <h1 id="t2">Entre com o código</h1>
          <p class="text">Sua conta já tem a verificação em duas etapas, mas esta sessão entrou só com a senha. Saia e entre de novo: depois da senha, o app pede o código do aplicativo autenticador.</p>
          <button type="button" class="btn main big" data-acao="sair">Sair e entrar de novo</button>
        </section>`;
      }
      const p = s.preparo;
      return `<section class="card pad stack" aria-labelledby="t2">
        <h1 id="t2">Ative a verificação em duas etapas</h1>
        <p class="text">A área do admin vê todas as empresas. Por isso, além da senha, ela pede um código que muda a cada 30 segundos, gerado por um aplicativo no seu celular.</p>
        ${s.erro ? `<div class="alert" role="alert">${esc(s.erro)}</div>` : ''}
        ${!p ? `<ol class="passos">
            <li>Instale um aplicativo autenticador no celular (Google Authenticator, Microsoft Authenticator ou outro).</li>
            <li>Toque em <b>Começar</b> e aponte a câmera do aplicativo para o código que vai aparecer.</li>
            <li>Digite o código de 6 números que o aplicativo mostrar.</li>
          </ol>
          <button type="button" class="btn main big" data-acao="comecar" ${s.aguarde ? 'disabled' : ''}>${s.aguarde ? 'Preparando...' : 'Começar'}</button>`
        : `<div class="qr-bloco">
            <div class="qr" role="img" aria-label="Código QR para o aplicativo autenticador">${renderSVG(p.endereco, { border: 2 })}</div>
            <div class="stack">
              <p class="text">Aponte a câmera do aplicativo para o código. Se não der, digite esta chave no aplicativo:</p>
              <code class="chave">${esc(grupos(p.chave))}</code>
            </div>
          </div>
          <form class="stack" data-acao="ativar" novalidate>
            <label class="field">Código de 6 números do aplicativo
              <input id="codigo2" class="in codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required />
            </label>
            <button type="submit" class="btn main big" ${s.aguarde ? 'disabled' : ''}>${s.aguarde ? 'Ativando...' : 'Ativar'}</button>
          </form>`}
        <button type="button" class="link" data-acao="sair">Sair</button>
      </section>`;
    },
    acoes: {
      comecar: async () => {
        s.aguarde = true; s.erro = ''; redesenhar();
        try { s.preparo = await prepararDuasEtapas(); } catch (e) { s.erro = mensagemDeErro(e); }
        s.aguarde = false; redesenhar();
        document.getElementById('codigo2')?.focus();
      },
      ativar: async () => {
        const codigo = (document.getElementById('codigo2') as HTMLInputElement).value;
        if (!s.preparo) return;
        if (codigo.replace(/\D/g, '').length !== 6) { s.erro = 'Digite o código de 6 números do aplicativo.'; redesenhar(); return; }
        s.aguarde = true; s.erro = ''; redesenhar();
        try {
          await ativarDuasEtapas(s.preparo.segredo, codigo);
          // A sessão de agora entrou sem o código: sai para entrar de novo já com as duas etapas.
          await sair();
          avisar('Verificação em duas etapas ativada. Entre de novo: depois da senha, digite o código do aplicativo.');
        } catch (e) { s.aguarde = false; s.erro = mensagemDeErro(e); redesenhar(); }
      },
    },
  };
}
