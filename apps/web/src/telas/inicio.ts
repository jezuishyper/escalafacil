// Telas de passagem: carregando, sem empresa, escolher empresa e escolher loja.
import { caminho, estado, type Tela } from '../app/nucleo.js';
import { LOGO, carregando, esc } from '../ui/html.js';

const caixa = (miolo: string) => `
  <div class="wrap narrow"><div class="logo" style="color:var(--pine)">${LOGO}EscalaFácil</div>${miolo}</div>`;

export const telaCarregando = (texto = 'Carregando...'): Tela => ({ desenhar: () => caixa(carregando(texto)) });

export const telaErroGeral = (texto: string): Tela => ({
  desenhar: () => caixa(`<div class="alert between" role="alert"><span>${esc(texto)}</span>
    <button type="button" class="btn clear" data-acao="recarregar">Tentar de novo</button></div>`),
});

export const telaSemEmpresa = (): Tela => ({
  desenhar: () => caixa(`
    <div class="card pad stack">
      <h1>Você ainda não faz parte de nenhuma empresa</h1>
      <p class="text">Peça ao dono da empresa para convidar o e-mail <b>${esc(estado.usuario?.email)}</b>.
        Depois do convite, saia e entre de novo.</p>
      ${estado.usuario?.admin ? '<a class="btn main" href="#/admin">Cadastrar uma empresa</a>' : ''}
      <button type="button" class="btn" data-acao="sair">Sair</button>
    </div>`),
});

export const telaEmpresas = (): Tela => ({
  desenhar: () => caixa(`
    <div class="stack">
      <h1>Escolha a empresa</h1>
      ${(estado.vinculos ?? []).map(v => `
        <a class="card pad between escolha" href="${caminho({ org: v.org, tela: 'inicio' })}">
          <span><b>${esc(v.empresa.nome)}</b><br><span class="muted">Seu papel: ${esc(v.membro.papel)}</span></span>
          <span aria-hidden="true">›</span>
        </a>`).join('')}
      ${estado.usuario?.admin ? '<a class="btn" href="#/admin">Cadastrar uma empresa</a>' : ''}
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
