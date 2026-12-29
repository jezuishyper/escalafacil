// Barra de cima com o menu (visual do legado). Mostra só o que o papel da pessoa pode usar.
// Computador: uma linha só (marca, loja, menu e conta). Celular: marca, loja e conta em cima; menu embaixo,
// com até 5 botões (quem tem mais vê os 4 primeiros e "Mais").
import { estado, lerRota, caminho, type Tela } from './nucleo.js';
import { fb } from '../dados/firebase.js';
import { LOGO, ICONE, esc, iniciais } from '../ui/html.js';

type Item = { tela: string; rotulo: string; icone: string; daLoja: boolean };

export function itensDoMenu(): Item[] {
  const papel = estado.membro?.papel;
  const itens: Item[] = [];
  if (papel === 'dono' || papel === 'supervisor') itens.push({ tela: 'painel', rotulo: 'Painel', icone: ICONE.ok, daLoja: false });
  itens.push({ tela: 'escala', rotulo: 'Escala', icone: ICONE.escala, daLoja: true });
  if (papel !== 'leitura') itens.push({ tela: 'equipe', rotulo: 'Equipe', icone: ICONE.equipe, daLoja: true });
  if (papel === 'dono' || papel === 'supervisor') itens.push({ tela: 'loja', rotulo: 'Loja', icone: ICONE.ajustes, daLoja: true });
  if (estado.empresa?.modoEquipe === 'compartilhada' && papel !== 'leitura') itens.push({ tela: 'coberturas', rotulo: 'Coberturas', icone: ICONE.troca, daLoja: false });
  if (papel === 'dono' || papel === 'supervisor') itens.push({ tela: 'historico', rotulo: 'Histórico', icone: ICONE.relogio, daLoja: false });
  if (papel === 'dono') itens.push({ tela: 'empresa', rotulo: 'Empresa', icone: ICONE.predio, daLoja: false });
  return itens;
}

/** No celular cabem 5 botões embaixo: com mais itens, os 4 primeiros ficam e o resto vai para "Mais". */
const CABEM = 5;

/**
 * Área do admin: pede a verificação em duas etapas nesta sessão. No emulador local ela é dispensada,
 * porque o emulador de Auth não faz a verificação por aplicativo (o servidor também dispensa lá).
 */
export const precisaDuasEtapas = (): boolean => !!estado.usuario?.admin && !estado.usuario.duasEtapas && !fb().emulador;

/** Partes da rota do admin: #/admin/{parte}/{id}. */
export function rotaDoAdmin(hash = location.hash): { parte: string; id: string } {
  const p = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  return { parte: p[1] ?? '', id: p[2] ?? '' };
}

const ITENS_ADMIN = [
  { parte: '', rotulo: 'Visão geral', icone: ICONE.ok },
  { parte: 'empresas', rotulo: 'Empresas', icone: ICONE.predio },
  { parte: 'saude', rotulo: 'Saúde', icone: ICONE.alerta },
  { parte: 'cadastrar', rotulo: 'Cadastrar', icone: '<svg width="22" height="22" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="10" r="8.5"/><path d="M10 6v8M6 10h8"/></svg>' },
];

/** Barra de cima da área do admin: mesma cara do app, com o menu do admin. */
function molduraAdmin(tela: Tela): string {
  const { parte } = rotaDoAdmin();
  const atual = parte === 'empresa' ? 'empresas' : parte;
  const nome = estado.usuario?.nome || estado.usuario?.email || '';
  const menu = !precisaDuasEtapas();
  return `
    <header class="top admin-top"><div>
      <div class="logo">${LOGO}<span>EscalaFácil</span></div>
      <span class="empresa-nome">Admin da plataforma</span>
      ${menu ? `<nav class="nav" aria-label="Admin">
        ${ITENS_ADMIN.map(i => `<a class="navlink" href="#/admin${i.parte ? `/${i.parte}` : ''}" ${i.parte === atual ? 'aria-current="page"' : ''}>${i.icone}${esc(i.rotulo)}</a>`).join('')}
      </nav>` : ''}
      <details class="conta">
        <summary aria-label="${esc(iniciais(nome))}, sua conta"><span aria-hidden="true">${esc(iniciais(nome))}</span></summary>
        <div class="folha">
          <p><b>${esc(nome)}</b><small>Admin da plataforma</small></p>
          <a href="#/admin/seguranca">Segurança e códigos</a>
          ${(estado.vinculos?.length ?? 0) ? '<a href="#/">Ir para as empresas</a>' : ''}
          <button type="button" data-acao="sair">Sair</button>
        </div>
      </details>
    </div></header>
    <main class="wrap ${tela.larga ? '' : 'narrow'}">${tela.desenhar()}</main>`;
}

export function moldura(tela: Tela): string {
  if (estado.usuario?.admin && lerRota().tela === 'admin') return molduraAdmin(tela);
  if (!estado.usuario || !estado.org || !estado.membro) return tela.desenhar();
  const r = lerRota();
  const lojas = estado.lojas ?? [];
  const lojaAtual = r.loja || lojas[0]?.id || '';
  const link = (i: Item) => caminho({ org: estado.org, tela: i.tela, ...(i.daLoja ? { loja: lojaAtual } : {}) });
  const varias = (estado.vinculos?.length ?? 0) > 1;
  const itens = itensDoMenu();
  const extras = itens.length > CABEM ? itens.slice(CABEM - 1) : [];
  const atual = (i: Item) => (i.tela === r.tela ? 'aria-current="page"' : '');
  const loja = lojas.find(l => l.id === r.loja);
  const nome = estado.membro.nome || estado.usuario.email || '';

  // A loja da tela: botão de trocar quando há mais de uma (o seletor do aparelho fica por cima, invisível).
  const blocoLoja = !loja ? `<span class="empresa-nome">${esc(estado.empresa?.nome ?? '')}</span>` : `
    <div class="loja-atual${lojas.length > 1 ? ' troca' : ''}">
      <span class="loja-txt"><small>${esc(loja.cidade)}</small><b>${esc(loja.nome)}</b></span>
      ${lojas.length > 1 ? `${ICONE.abrir}<label class="sr" for="trocarLoja">Trocar de loja</label>
        <select id="trocarLoja" data-mudar="trocar-loja">
          ${lojas.map(l => `<option value="${esc(l.id)}" ${l.id === r.loja ? 'selected' : ''}>${esc(l.nome)}</option>`).join('')}
        </select>` : ''}
    </div>`;

  return `
    <header class="top"><div>
      <div class="logo">${LOGO}<span>EscalaFácil</span></div>
      ${blocoLoja}
      <nav class="nav" aria-label="Principal">
        ${itens.map(i => `<a class="navlink${extras.includes(i) ? ' extra' : ''}" href="${link(i)}" ${atual(i)}>${i.icone}${esc(i.rotulo)}</a>`).join('')}
        ${extras.length ? `<details class="mais">
          <summary class="navlink" ${extras.some(i => i.tela === r.tela) ? 'aria-current="page"' : ''}>${ICONE.mais}Mais</summary>
          <div class="folha">${extras.map(i => `<a href="${link(i)}" ${atual(i)}>${i.icone}${esc(i.rotulo)}</a>`).join('')}</div>
        </details>` : ''}
      </nav>
      <details class="conta">
        <summary aria-label="${esc(iniciais(nome))}, sua conta"><span aria-hidden="true">${esc(iniciais(nome))}</span></summary>
        <div class="folha">
          <p><b>${esc(nome)}</b><small>${esc(estado.empresa?.nome ?? '')}</small></p>
          ${varias ? '<a href="#/empresas">Trocar de empresa</a>' : ''}
          <button type="button" data-acao="sair">Sair</button>
        </div>
      </details>
    </div></header>
    <main class="wrap ${tela.larga ? '' : 'narrow'}">${tela.desenhar()}</main>`;
}
