// Admin da plataforma: cadastrar empresa (com a primeira loja e o dono). Fica até entrar o Asaas.
// A empresa nasce em teste, pelos dias de teste da tabela de preços.
import { mensagemDeErro } from '../dados/erros.js';
import { criarEmpresa } from '../dados/funcoes.js';
import { redesenhar, type Tela } from '../app/nucleo.js';
import { avisar } from '../ui/avisos.js';
import { esc } from '../ui/html.js';

export function telaAdmin(): Tela {
  const f = { empresa: '', cnpj: '', loja: '', cidade: '', uf: '', segmento: 'comercio', dono: '', email: '' };
  let aguarde = false;
  let erro = '';
  let feito: { org: string; nome: string; email: string; link?: string } | undefined;
  const campo = (id: keyof typeof f, rotulo: string, extra = '') =>
    `<label class="field">${rotulo}<input id="a-${id}" class="in" value="${esc(f[id])}" data-mudar="campo" data-campo="${id}" ${extra} /></label>`;
  return {
    desenhar: () => `
      <div class="stack">
        <h1>Cadastrar empresa</h1>
        ${feito ? `<div class="good stack" role="status">
            <span>Empresa <b>${esc(feito.nome)}</b> criada, em teste. O dono é ${esc(feito.email)}.</span>
            <a class="link" href="#/admin/empresa/${encodeURIComponent(feito.org)}">Abrir a ficha da empresa</a>
            ${feito.link ? `<span>Mande este link para o dono criar a senha. Ele vale uma vez só e expira em 1 hora:</span>
              <input class="in" readonly value="${esc(feito.link)}" id="linkConvite" />
              <button type="button" class="btn" data-acao="copiar">Copiar link</button>`
            : '<span>Esse e-mail já tinha conta: o dono entra com a senha que já usa.</span>'}
          </div>` : ''}
        ${erro ? `<div class="alert" role="alert">${esc(erro)}</div>` : ''}
        <form class="card pad stack" data-acao="criar">
          <h2>Empresa</h2>
          <div class="two">${campo('empresa', 'Nome da empresa', 'required maxlength="120"')}${campo('cnpj', 'CNPJ (raiz, 8 dígitos)', 'inputmode="numeric" maxlength="18"')}</div>
          <h2>Primeira loja</h2>
          <div class="two">${campo('loja', 'Nome da loja', 'required maxlength="80"')}${campo('cidade', 'Cidade', 'required maxlength="80"')}</div>
          <div class="two">${campo('uf', 'UF', 'required maxlength="2" autocapitalize="characters"')}
            <label class="field">Segmento<select id="a-segmento" class="in" data-mudar="campo" data-campo="segmento">
              <option value="comercio" ${f.segmento === 'comercio' ? 'selected' : ''}>Comércio</option>
              <option value="servicos" ${f.segmento === 'servicos' ? 'selected' : ''}>Serviços</option></select></label></div>
          <h2>Dono</h2>
          <div class="two">${campo('dono', 'Nome', 'required maxlength="120"')}${campo('email', 'E-mail', 'type="email" required')}</div>
          <button type="submit" class="btn main big" ${aguarde ? 'disabled' : ''}>${aguarde ? 'Criando...' : 'Criar empresa'}</button>
        </form>
      </div>`,
    acoes: {
      campo: el => { const k = el.dataset.campo as keyof typeof f; f[k] = (el as HTMLInputElement).value; },
      criar: async el => {
        if (!(el as HTMLFormElement).reportValidity()) return;
        aguarde = true; erro = ''; feito = undefined; redesenhar();
        try {
          const r = await criarEmpresa({
            nome: f.empresa, cnpjRaiz: f.cnpj,
            loja: { nome: f.loja, cidade: f.cidade, cidadeId: f.cidade.trim().toLowerCase(), uf: f.uf.toUpperCase(), segmento: f.segmento as 'comercio' | 'servicos' },
            dono: { nome: f.dono, email: f.email },
          });
          feito = { org: r.org, nome: f.empresa, email: f.email, ...(r.link ? { link: r.link } : {}) };
          Object.keys(f).forEach(k => { f[k as keyof typeof f] = k === 'segmento' ? 'comercio' : ''; });
        } catch (e) { erro = mensagemDeErro(e); }
        aguarde = false; redesenhar();
      },
      copiar: async () => {
        await navigator.clipboard.writeText(feito?.link ?? '').then(() => avisar('Link copiado.'), () => avisar('Não deu para copiar. Selecione o link e copie.'));
      },
    },
  };
}
