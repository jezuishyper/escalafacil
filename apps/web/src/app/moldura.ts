// Barra de cima com o menu (visual do legado). Mostra só o que o papel da pessoa pode usar.
import { estado, lerRota, caminho, type Tela } from './nucleo.js';
import { LOGO, ICONE, esc } from '../ui/html.js';

type Item = { tela: string; rotulo: string; icone: string; daLoja: boolean };

export function itensDoMenu(): Item[] {
  const papel = estado.membro?.papel;
  const itens: Item[] = [];
  if (papel === 'dono' || papel === 'supervisor') itens.push({ tela: 'painel', rotulo: 'Painel', icone: ICONE.ok, daLoja: false });
  itens.push({ tela: 'escala', rotulo: 'Escala', icone: ICONE.escala, daLoja: true });
  if (papel !== 'leitura') itens.push({ tela: 'equipe', rotulo: 'Equipe', icone: ICONE.equipe, daLoja: true });
  if (papel === 'dono' || papel === 'supervisor') itens.push({ tela: 'loja', rotulo: 'Loja', icone: ICONE.ajustes, daLoja: true });
  if (estado.empresa?.modoEquipe === 'compartilhada' && papel !== 'leitura') itens.push({ tela: 'coberturas', rotulo: 'Coberturas', icone: ICONE.equipe, daLoja: false });
  if (papel === 'dono' || papel === 'supervisor') itens.push({ tela: 'historico', rotulo: 'Histórico', icone: ICONE.escala, daLoja: false });
  if (papel === 'dono') itens.push({ tela: 'empresa', rotulo: 'Empresa', icone: ICONE.ajustes, daLoja: false });
  return itens;
}

export function moldura(tela: Tela): string {
  if (!estado.usuario || !estado.org || !estado.membro) return tela.desenhar();
  const r = lerRota();
  const lojas = estado.lojas ?? [];
  const lojaAtual = r.loja || lojas[0]?.id || '';
  const link = (i: Item) => caminho({ org: estado.org, tela: i.tela, ...(i.daLoja ? { loja: lojaAtual } : {}) });
  const varias = (estado.vinculos?.length ?? 0) > 1;
  return `
    <header class="top"><div>
      <div class="logo">${LOGO}EscalaFácil</div>
      <nav class="nav" aria-label="Principal">
        ${itensDoMenu().map(i => `<a class="navlink" href="${link(i)}" ${i.tela === r.tela ? 'aria-current="page"' : ''}>${i.icone}${esc(i.rotulo)}</a>`).join('')}
      </nav>
      ${r.loja && lojas.length > 1 ? `<label class="sr" for="trocarLoja">Loja</label>
        <select id="trocarLoja" class="in loja-sel" data-mudar="trocar-loja">
          ${lojas.map(l => `<option value="${esc(l.id)}" ${l.id === r.loja ? 'selected' : ''}>${esc(l.nome)}</option>`).join('')}
        </select>` : ''}
      <span class="muted quem">${esc(estado.empresa?.nome ?? '')}${varias ? ` · <a href="#/empresas">trocar</a>` : ''}</span>
      <button type="button" class="link" data-acao="sair">Sair</button>
    </div></header>
    <main class="wrap ${tela.larga ? '' : 'narrow'}">${tela.desenhar()}</main>`;
}
