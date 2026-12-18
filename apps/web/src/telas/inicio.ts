// Telas de passagem: carregando, convites, sem empresa, escolher empresa e escolher loja.
import { caminho, estado, ir, redesenhar, type Tela } from '../app/nucleo.js';
import { minhasEmpresas } from '../dados/empresas.js';
import { mensagemDeErro } from '../dados/erros.js';
import { aceitarConvite, recusarConvite } from '../dados/funcoes.js';
import { avisar } from '../ui/avisos.js';
import { LOGO, carregando, esc } from '../ui/html.js';

const caixa = (miolo: string) => `
  <div class="wrap narrow"><div class="logo" style="color:var(--pine)">${LOGO}EscalaFácil</div>${miolo}</div>`;

export const telaCarregando = (texto = 'Carregando...'): Tela => ({ desenhar: () => caixa(carregando(texto)) });

export const telaErroGeral = (texto: string): Tela => ({
  desenhar: () => caixa(`<div class="alert between" role="alert"><span>${esc(texto)}</span>
    <button type="button" class="btn clear" data-acao="recarregar">Tentar de novo</button></div>`),
});

const NOME_DO_PAPEL: Record<string, string> = { dono: 'dono', supervisor: 'supervisor', gerente: 'gerente', leitura: 'só consulta' };

/** Refaz a rota atual (mesmo endereço não dispara o hashchange sozinho). */
const rotearDeNovo = () => window.dispatchEvent(new HashChangeEvent('hashchange'));

/**
 * Convites que a pessoa ainda não respondeu. O acesso à empresa só começa quando ela aceita, com a
 * conta dela: quem convida não decide por ela (achados 3.1 e 1.5 da auditoria).
 */
export const telaConvites = (): Tela => {
  let ocupado = '';
  const responder = async (org: string, aceitar: boolean) => {
    if (ocupado || !estado.usuario) return;
    ocupado = org; redesenhar();
    try {
      await (aceitar ? aceitarConvite(org) : recusarConvite(org));
      const { vinculos, convites } = await minhasEmpresas(estado.usuario.uid);
      estado.vinculos = vinculos;
      estado.convites = convites;
      avisar(aceitar ? 'Convite aceito.' : 'Convite recusado.');
      ocupado = '';
      if (aceitar && !convites.length) { ir({ org, tela: 'inicio' }); return; }
      if (convites.length) redesenhar(); else rotearDeNovo();
    } catch (e) {
      ocupado = '';
      avisar(mensagemDeErro(e));
      redesenhar();
    }
  };
  return {
    desenhar: () => caixa(`
      <div class="stack">
        <h1>${(estado.convites ?? []).length === 1 ? 'Você recebeu um convite' : 'Você recebeu convites'}</h1>
        <p class="text">Aceite só se você conhece a empresa. Ao aceitar, ela passa a ver o seu nome e o seu e-mail na lista de pessoas.</p>
        ${(estado.convites ?? []).map(c => `
          <div class="card pad stack">
            <span><b>${esc(c.membro.convitePendente?.nomeEmpresa || 'Uma empresa')}</b> convidou <b>${esc(estado.usuario?.email)}</b>
              como <b>${esc(NOME_DO_PAPEL[c.membro.papel] ?? c.membro.papel)}</b>.</span>
            <div class="row">
              <button type="button" class="btn main" data-acao="aceitar-convite" data-org="${esc(c.org)}" ${ocupado ? 'disabled' : ''}>${ocupado === c.org ? 'Aguarde...' : 'Aceitar'}</button>
              <button type="button" class="btn" data-acao="recusar-convite" data-org="${esc(c.org)}" ${ocupado ? 'disabled' : ''}>Recusar</button>
            </div>
          </div>`).join('')}
        <button type="button" class="link" data-acao="convites-depois">Responder depois</button>
        <button type="button" class="link" data-acao="sair">Sair</button>
      </div>`),
    acoes: {
      'aceitar-convite': el => responder(el.dataset.org ?? '', true),
      'recusar-convite': el => responder(el.dataset.org ?? '', false),
      'convites-depois': () => { estado.convitesDepois = true; rotearDeNovo(); },
    },
  };
};

const botaoConvites = () => (estado.convites?.length
  ? `<button type="button" class="btn" data-acao="ver-convites">Ver ${estado.convites.length === 1 ? 'o convite' : `os ${estado.convites.length} convites`}</button>` : '');
const acoesDosConvites = { 'ver-convites': () => { estado.convitesDepois = false; rotearDeNovo(); } };

export const telaSemEmpresa = (): Tela => ({
  acoes: acoesDosConvites,
  desenhar: () => caixa(`
    <div class="card pad stack">
      <h1>Você ainda não faz parte de nenhuma empresa</h1>
      <p class="text">Peça ao dono da empresa para convidar o e-mail <b>${esc(estado.usuario?.email)}</b>.
        Depois do convite, saia e entre de novo para aceitar.</p>
      ${botaoConvites()}
      ${estado.usuario?.admin ? '<a class="btn main" href="#/admin">Cadastrar uma empresa</a>' : ''}
      <button type="button" class="btn" data-acao="sair">Sair</button>
    </div>`),
});

export const telaEmpresas = (): Tela => ({
  acoes: acoesDosConvites,
  desenhar: () => caixa(`
    <div class="stack">
      <h1>Escolha a empresa</h1>
      ${(estado.vinculos ?? []).map(v => `
        <a class="card pad between escolha" href="${caminho({ org: v.org, tela: 'inicio' })}">
          <span><b>${esc(v.empresa.nome)}</b><br><span class="muted">Seu papel: ${esc(v.membro.papel)}</span></span>
          <span aria-hidden="true">›</span>
        </a>`).join('')}
      ${botaoConvites()}
      ${estado.usuario?.admin ? '<a class="btn" href="#/admin">Painel do admin</a>' : ''}
      <button type="button" class="link" data-acao="sair">Sair</button>
    </div>`),
});

export const telaLojas = (): Tela => ({
  desenhar: () => {
    const lojas = estado.lojas;
    if (!lojas) return carregando('Carregando lojas...');
    if (!lojas.length) {
      return `<div class="card pad stack"><h1>Nenhuma loja para você</h1>
        <p class="text">${estado.membro?.papel === 'dono' ? 'Cadastre a primeira loja em Empresa.' : 'Peça ao dono da empresa para liberar uma loja no seu acesso.'}</p></div>`;
    }
    return `<div class="stack"><h1>Escolha a loja</h1>
      ${lojas.map(l => `
        <a class="card pad between escolha" href="${caminho({ org: estado.org, loja: l.id, tela: 'escala' })}">
          <span><b>${esc(l.nome)}</b><br><span class="muted">${esc(l.cidade)}${l.uf ? `, ${esc(l.uf)}` : ''}</span></span>
          ${['suspensa', 'cancelada'].includes(l.assinatura.status) ? `<span class="tag warn">Só consulta</span>` : '<span aria-hidden="true">›</span>'}
        </a>`).join('')}</div>`;
  },
});
