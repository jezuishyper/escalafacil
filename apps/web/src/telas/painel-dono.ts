// Painel do dono (e do supervisor): situação da semana em cada loja, alertas e pendências.
// Os números vêm dos Resumos, que o servidor calcula com o motor a cada mudança na escala.
import { formatarHoras, segundaDaSemana, somarDias } from '@escalafacil/motor';
import type { Resumo } from '@escalafacil/tipos';
import { estado, ir, redesenhar, type Tela } from '../app/nucleo.js';
import { observarCoberturas, type CoberturaComId } from '../dados/coberturas.js';
import { observarResumo } from '../dados/escala.js';
import { lojaGravavel } from '../dados/lojas.js';
import { ICONE, esc, nomeDaSemana, se, vazio } from '../ui/html.js';

export function telaPainel(): Tela {
  const org = estado.org;
  const lojas = estado.lojas ?? [];
  const s = {
    semana: segundaDaSemana(estado.hoje),
    resumos: new Map<string, Resumo | null>(),
    coberturas: [] as CoberturaComId[],
  };
  let desligarResumos: (() => void)[] = [];

  function ligarResumos(): void {
    desligarResumos.forEach(f => f());
    s.resumos = new Map();
    desligarResumos = lojas.map(l => observarResumo(org, l.id, s.semana, r => { s.resumos.set(l.id, r); redesenhar(); }));
  }

  function cartao(id: string): string {
    const l = lojas.find(x => x.id === id);
    if (!l) return '';
    const carregou = s.resumos.has(id);
    const r = s.resumos.get(id);
    const status = r?.status ?? 'vazia';
    const pessoas = r ? Object.keys(r.minutosPorColaborador).length : 0;
    const minutos = r ? Object.values(r.minutosPorColaborador).reduce((a, b) => a + b, 0) : 0;
    const tag = !carregou ? '<span class="tag">...</span>' : status === 'publicada' ? '<span class="tag">Publicada</span>'
      : status === 'rascunho' ? '<span class="tag warn">Rascunho</span>' : '<span class="tag warn">Não montada</span>';
    const pedidas = s.coberturas.filter(c => c.status === 'pedida' && (c.lojaDestino === id || c.lojaBase === id)).length;
    const linhas = [
      r?.bloqueios ? `<li class="ruim">${r.bloqueios} ${r.bloqueios === 1 ? 'problema impede' : 'problemas impedem'} publicar</li>` : '',
      r?.alertas ? `<li>${r.alertas} ${r.alertas === 1 ? 'ponto' : 'pontos'} de atenção</li>` : '',
      r && r.coberturas ? `<li>${r.coberturas} ${r.coberturas === 1 ? 'cobertura de outra loja' : 'coberturas de outras lojas'}</li>` : '',
      pedidas ? `<li>${pedidas} ${pedidas === 1 ? 'cobertura esperando resposta' : 'coberturas esperando resposta'}</li>` : '',
      !lojaGravavel(l) ? `<li class="ruim">Assinatura ${l.assinatura.status === 'cancelada' ? 'cancelada' : 'suspensa'}: só consulta</li>` : '',
    ].filter(Boolean);
    // No celular o cartão vira uma linha: nome, o mais importante numa frase curta, a etiqueta e a seta.
    const curta = [
      !carregou ? 'carregando' : status === 'vazia' ? 'ainda não montada'
        : r?.bloqueios ? `${r.bloqueios} ${r.bloqueios === 1 ? 'problema' : 'problemas'}` : pedidas ? `${pedidas} esperando` : status === 'publicada' ? 'nada a apontar' : '',
      status !== 'vazia' && carregou ? `${pessoas} ${pessoas === 1 ? 'pessoa' : 'pessoas'}` : '',
    ].filter(Boolean).join(' · ');
    return `
      <article class="card loja-card" aria-labelledby="p-${esc(id)}">
        <div class="lc-head"><div><h2 id="p-${esc(id)}">${esc(l.nome)}</h2><span class="muted">${esc(l.cidade)}</span></div>${tag}</div>
        <p class="lc-curta${se(r?.bloqueios, ' ruim')}">${esc(curta)}</p>
        ${status !== 'vazia' ? `<div class="lc-num"><span><b>${pessoas}</b>${pessoas === 1 ? 'pessoa' : 'pessoas'}</span><span><b>${formatarHoras(minutos)}</b>na semana</span></div>` : ''}
        ${linhas.length ? `<ul class="lc-info">${linhas.join('')}</ul>` : status === 'publicada' ? `<span class="lc-ok">${ICONE.ok}Nada a apontar</span>` : ''}
        <button type="button" class="btn ${se(status !== 'publicada', 'main')}" data-acao="abrir" data-loja="${esc(id)}">${status === 'vazia' ? 'Montar a escala' : status === 'rascunho' ? 'Revisar e publicar' : 'Ver a escala'}</button>
        <span class="lc-seta" aria-hidden="true">${ICONE.seguir}</span>
      </article>`;
  }

  return {
    larga: true,
    desenhar() {
      if (!lojas.length) return vazio('Nenhuma loja para mostrar', 'Peça ao dono da empresa para incluir você em uma loja.');
      const resumos = lojas.map(l => s.resumos.get(l.id));
      const publicadas = resumos.filter(r => r?.status === 'publicada').length;
      const comBloqueio = resumos.filter(r => (r?.bloqueios ?? 0) > 0).length;
      const pedidas = s.coberturas.filter(c => c.status === 'pedida').length;
      const estaSemana = s.semana === segundaDaSemana(estado.hoje);
      // Lojas com bloqueio primeiro, depois rascunho, vazia e publicada.
      const peso = (id: string) => { const r = s.resumos.get(id); return (r?.bloqueios ?? 0) > 0 ? 0 : r?.status === 'rascunho' ? 1 : !r || r.status === 'vazia' ? 2 : 3; };
      const ordem = [...lojas].sort((a, b) => peso(a.id) - peso(b.id) || a.nome.localeCompare(b.nome, 'pt-BR'));
      const grupo = (titulo: string, ids: string[]) => !ids.length ? '' : `
        <section class="grupo-lojas" aria-label="${esc(titulo)}"><h2>${esc(titulo)}</h2>
          <div class="cartoes">${ids.map(cartao).join('')}</div></section>`;
      const compartilhada = estado.empresa?.modoEquipe === 'compartilhada';
      const pct = lojas.length ? Math.round(publicadas / lojas.length * 100) : 0;
      return `
        <div class="between">
          <div class="week">
            <button type="button" class="btn icon" aria-label="Semana anterior" data-acao="semana" data-passo="-7">${ICONE.anterior}</button>
            <h1>${esc(nomeDaSemana(s.semana, estado.hoje))}</h1>
            <button type="button" class="btn icon" aria-label="Próxima semana" data-acao="semana" data-passo="7">${ICONE.proxima}</button>
          </div>
          ${estaSemana ? '' : '<button type="button" class="btn" data-acao="esta-semana">Esta semana</button>'}
        </div>
        <div class="tiles" role="status">
          <div class="tile"><p><b class="num">${publicadas} de ${lojas.length}</b>${lojas.length === 1 ? 'loja publicada' : 'lojas publicadas'}</p>
            <span class="meter" aria-hidden="true"><i style="width:${pct}%"></i></span></div>
          <div class="tile ${se(comBloqueio, 'warn')}">${comBloqueio
            ? `<p><b class="num">${comBloqueio}</b>${comBloqueio === 1 ? 'loja com problema' : 'lojas com problema'}</p><small>que impede publicar</small>`
            : '<p><b class="num">0</b>lojas com problema</p><small>nada impede publicar</small>'}</div>
          ${compartilhada ? `<div class="tile"><p><b class="num">${pedidas}</b>${pedidas === 1 ? 'cobertura esperando resposta' : 'coberturas esperando resposta'}</p>
            ${pedidas ? '<button type="button" class="link" data-acao="coberturas">Ver coberturas</button>' : ''}</div>` : ''}
        </div>
        ${grupo('Precisam de você', ordem.filter(l => peso(l.id) < 3).map(l => l.id))}
        ${grupo('Publicadas', ordem.filter(l => peso(l.id) === 3).map(l => l.id))}`;
    },
    ligar() {
      ligarResumos();
      const membro = estado.membro;
      const cob = estado.empresa?.modoEquipe === 'compartilhada' && membro
        ? observarCoberturas(org, membro, estado.hoje, c => { s.coberturas = c; redesenhar(); }, () => undefined) : undefined;
      return () => { desligarResumos.forEach(f => f()); cob?.(); };
    },
    acoes: {
      semana: el => { s.semana = somarDias(s.semana, Number(el.dataset.passo)); ligarResumos(); redesenhar(); },
      'esta-semana': () => { s.semana = segundaDaSemana(estado.hoje); ligarResumos(); redesenhar(); },
      abrir: el => ir({ org, loja: el.dataset.loja ?? '', tela: 'escala', semana: s.semana }),
      coberturas: () => ir({ org, tela: 'coberturas' }),
    },
  };
}
