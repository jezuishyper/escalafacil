// Segurança do admin: códigos de recuperação da verificação em duas etapas.
// Os códigos aparecem uma vez só, logo depois de gerar; o servidor guarda apenas o hash.
import type { CodigosDeRecuperacao } from '@escalafacil/tipos';
import { redesenhar, type Tela } from '../app/nucleo.js';
import { gerarCodigos, lerCodigos } from '../dados/admin.js';
import { mensagemDeErro } from '../dados/erros.js';
import { avisar, confirmar } from '../ui/avisos.js';
import { carregando, esc, falhou } from '../ui/html.js';

const data = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** Aviso para a visão geral quando faltam códigos (vazio quando está tudo certo). */
export function avisoDosCodigos(c: CodigosDeRecuperacao | undefined): string {
  if (!c || (c.total && c.restantes > 2)) return '';
  const texto = !c.total
    ? 'Você ainda não tem códigos de recuperação. Sem eles, perder o celular do aplicativo tranca a sua entrada.'
    : `${c.restantes === 1 ? 'Só resta 1 código' : c.restantes ? `Só restam ${c.restantes} códigos` : 'Acabaram os códigos'} de recuperação.`;
  return `<div role="status" class="alert between">${esc(texto)} <a class="btn" href="#/admin/seguranca">Gerar códigos</a></div>`;
}

export function telaSeguranca(): Tela {
  const s = { dados: undefined as CodigosDeRecuperacao | undefined, erro: '', gerando: false, novos: [] as string[] };
  const carregar = async () => {
    s.erro = ''; redesenhar();
    try { s.dados = await lerCodigos(); } catch (e) { s.erro = mensagemDeErro(e); }
    redesenhar();
  };
  const texto = () => [
    'EscalaFácil — códigos de recuperação da verificação em duas etapas',
    `Gerados em ${new Date().toLocaleString('pt-BR')}. Cada código vale uma vez.`,
    'Use em "Entrar" → depois da senha → "Perdi o celular".', '',
    ...s.novos.map((c, i) => `${String(i + 1).padStart(2, ' ')}. ${c}`), '',
  ].join('\n');

  function codigos(): string {
    const c = s.dados;
    if (s.erro) return falhou(s.erro, 'recarregar-admin');
    if (!c) return carregando('Lendo os códigos...');
    if (s.novos.length) {
      return `<div class="alert">Guarde estes códigos agora, num lugar seguro e fora do celular (impresso ou num cofre de senhas). Eles não aparecem de novo.</div>
        <ol class="codigos-rec">${s.novos.map(x => `<li><code>${esc(x)}</code></li>`).join('')}</ol>
        <div class="row">
          <button type="button" class="btn" data-acao="copiar-codigos">Copiar</button>
          <button type="button" class="btn" data-acao="baixar-codigos">Baixar arquivo</button>
          <button type="button" class="btn main" data-acao="guardei">Já guardei</button>
        </div>`;
    }
    const situacao = c.total
      ? `<p><b class="num">${c.restantes}</b> de ${c.total} códigos ainda valem${c.geradosEm ? ` · gerados em ${data(c.geradosEm)}` : ''}.</p>`
      : '<p>Você ainda não tem códigos de recuperação.</p>';
    return `${situacao}
      <p class="muted">Cada código vale uma vez. Gerar de novo troca todos: os antigos deixam de valer.</p>
      <div class="row"><button type="button" class="btn main" data-acao="gerar-codigos" ${s.gerando ? 'disabled' : ''}>${s.gerando ? 'Gerando...' : c.total ? 'Gerar códigos novos' : 'Gerar códigos'}</button></div>`;
  }

  async function gerar(): Promise<void> {
    s.gerando = true; redesenhar();
    try {
      const r = await gerarCodigos();
      s.novos = r.codigos ?? [];
      s.dados = { restantes: r.restantes, total: r.total, ...(r.geradosEm ? { geradosEm: r.geradosEm } : {}) };
    } catch (e) { avisar(mensagemDeErro(e)); }
    s.gerando = false; redesenhar();
  }

  return {
    desenhar() {
      return `<h1>Segurança</h1>
        <section class="card pad stack" aria-labelledby="duas">
          <h2 id="duas">Verificação em duas etapas</h2>
          <p><span class="tag ok">Ligada</span> Você entra com a senha e o código do aplicativo autenticador.</p>
        </section>
        <section class="card pad stack" aria-labelledby="rec">
          <h2 id="rec">Códigos de recuperação</h2>
          <p class="text">Se perder o celular do aplicativo, use um destes códigos na tela de entrar (depois da senha, em "Perdi o celular"). O aplicativo antigo sai da conta e você ativa outro.</p>
          ${codigos()}
        </section>
        <section class="card pad stack" aria-labelledby="sem">
          <h2 id="sem">Sem o celular e sem os códigos</h2>
          <p class="text">Quem tem acesso ao projeto no Google Cloud roda <code>npm run admin:recuperar -w scripts -- --destino dev --email ... --motivo "..."</code> (no prod, com <code>--confirmo-producao</code>), depois de confirmar por telefone ou pessoalmente que é você pedindo.</p>
        </section>`;
    },
    ligar() { void carregar(); return undefined; },
    acoes: {
      'recarregar-admin': () => carregar(),
      'gerar-codigos': () => {
        if (!s.dados?.total) { void gerar(); return; }
        confirmar({
          titulo: 'Gerar códigos novos?',
          texto: `Os ${s.dados.restantes} códigos que ainda valem deixam de valer na hora.`,
          acoes: [{ rotulo: 'Gerar códigos novos', executar: gerar }],
        });
      },
      'copiar-codigos': async () => {
        try { await navigator.clipboard.writeText(texto()); avisar('Códigos copiados.'); } catch { avisar('Não deu para copiar. Use "Baixar arquivo".'); }
      },
      'baixar-codigos': () => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([texto()], { type: 'text/plain;charset=utf-8' }));
        a.download = 'escalafacil-codigos-de-recuperacao.txt';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      },
      guardei: () => { s.novos = []; redesenhar(); },
    },
  };
}
