// Painel do dono (e do supervisor): situação da semana em cada loja, alertas e pendências.
// Os números vêm dos Resumos, que o servidor calcula com o motor a cada mudança na escala.
import { formatarHoras, segundaDaSemana } from '@escalafacil/motor';
import type { Resumo } from '@escalafacil/tipos';
import { estado, ir, redesenhar, type Tela } from '../app/nucleo.js';
import { observarCoberturas, type CoberturaComId } from '../dados/coberturas.js';
import { observarResumo } from '../dados/escala.js';
import { lojaGravavel } from '../dados/lojas.js';
import { nomeDoTrecho, semanaInteira, trechoAnterior, trechoCurto, trechoDoDia, trechoSeguinte, type Trecho } from '../escala/mes-da-semana.js';
import { ICONE, esc, nomeDaSemana, se, vazio } from '../ui/html.js';

export function telaPainel(): Tela {
  const org = estado.org;
  const lojas = estado.lojas ?? [];
  const s = {
    semana: segundaDaSemana(estado.hoje),
    /** Os dias do título: na semana que atravessa o mês, os de um mês só. Os números são sempre da semana inteira. */
    trecho: trechoDoDia(estado.hoje),
    resumos: new Map<string, Resumo | null>(),
    coberturas: [] as CoberturaComId[],
  };
  let desligarResumos: (() => void)[] = [];

  function ligarResumos(): void {
    desligarResumos.forEach(f => f());
    s.resumos = new Map();
    desligarResumos = lojas.map(l => observarResumo(org, l.id, s.semana, r => { s.resumos.set(l.id, r); redesenhar(); }));
  }

  /** Vai para a página do trecho. Na outra metade da mesma semana, os números são os mesmos: não busca de novo. */
  function mostrarTrecho(t: Trecho): void {
    const semana = segundaDaSemana(t.inicio);
    s.trecho = t;
    if (semana !== s.semana) { s.semana = semana; ligarResumos(); }
    redesenhar();
  }

  function cartao(id: string): string {
    const l = lojas.find(x => x.id === id);
    if (!l) return '';
    const carregou = s.resumos.has(id);
    const r = s.resumos.get(id);
    const status = r?.status ?? 'vazia';
    const pessoas = r ? Object.keys(r.minutosPorColaborador).length : 0;
    const minutos = r ? Object.values(r.minutosPorColaborador).reduce((a, b) => a + b, 0) : 0;
    const tag = !carregou ? '<span class="tag" aria-label="Carregando">...</span>' : status === 'publicada' ? '<span class="tag">Publicada</span>'
      : status === 'rascunho' ? '<span class="tag neutro">Rascunho</span>' : '<span class="tag warn">Não montada</span>';
    // O mesmo pedido aparece nas duas lojas: cada cartão diz de que lado está, para 6 pedidos não parecerem 12.
    const pedidas = s.coberturas.filter(c => c.status === 'pedida');
    const receber = pedidas.filter(c => c.lojaDestino === id).length;
    const ceder = pedidas.filter(c => c.lojaBase === id).length;
    const coberturas = (n: number) => `${n} ${n === 1 ? 'cobertura' : 'coberturas'}`;
    const linhas = [
      r?.bloqueios ? `<li class="ruim">${r.bloqueios} ${r.bloqueios === 1 ? 'problema impede' : 'problemas impedem'} publicar</li>` : '',
      r?.alertas ? `<li>${r.alertas} ${r.alertas === 1 ? 'ponto' : 'pontos'} de atenção</li>` : '',
      r && r.coberturas ? `<li>${r.coberturas} ${r.coberturas === 1 ? 'cobertura de outra loja' : 'coberturas de outras lojas'}</li>` : '',
      receber ? `<li>Pediu ${coberturas(receber)}, sem resposta ainda</li>` : '',
      ceder ? `<li>${coberturas(ceder)} de gente daqui em outra loja, sem resposta ainda</li>` : '',
      !lojaGravavel(l) ? `<li class="ruim">Assinatura ${l.assinatura.status === 'cancelada' ? 'cancelada' : 'suspensa'}: só consulta</li>` : '',
    ].filter(Boolean);
    // No celular o cartão vira uma linha: nome, o mais importante numa frase curta, a etiqueta e a seta.
    const curta = [
      !carregou ? 'carregando' : status === 'vazia' ? 'ainda não montada'
        : r?.bloqueios ? `${r.bloqueios} ${r.bloqueios === 1 ? 'problema' : 'problemas'}` : receber ? `pediu ${coberturas(receber)}` : ceder ? `${coberturas(ceder)} para responder` : status === 'publicada' ? 'nada a apontar' : '',
      status !== 'vazia' && carregou ? `${pessoas} ${pessoas === 1 ? 'pessoa' : 'pessoas'}` : '',
    ].filter(Boolean).join(' · ');
    return `
      <article class="card loja-card${se(!carregou, ' carregando')}" aria-labelledby="p-${esc(id)}">
        <div class="lc-head"><div><h2 id="p-${esc(id)}">${esc(l.nome)}</h2><span class="muted">${esc(l.cidade)}</span></div>${tag}</div>
        <p class="lc-curta${se(r?.bloqueios, ' ruim')}">${esc(curta)}</p>
        <dl class="lc-num">
          <div><dt>Pessoas</dt><dd${se(status === 'vazia', ' class="vazio"')}>${status === 'vazia' ? '—' : pessoas}</dd></div>
          <div><dt>Horas na semana</dt><dd${se(status === 'vazia', ' class="vazio"')}>${status === 'vazia' ? '—' : formatarHoras(minutos)}</dd></div>
        </dl>
        ${linhas.length ? `<ul class="lc-info">${linhas.join('')}</ul>` : status !== 'vazia' ? `<span class="lc-ok">${ICONE.ok}Nada a apontar</span>` : ''}
        <button type="button" class="btn" data-acao="abrir" data-loja="${esc(id)}">${!carregou ? 'Ver a escala' : status === 'vazia' ? 'Montar a escala' : status === 'rascunho' ? 'Revisar e publicar' : 'Ver a escala'}</button>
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
            <button type="button" class="btn icon" aria-label="Semana anterior" data-acao="semana" data-passo="-1">${ICONE.anterior}</button>
            <h1><span class="no-pc">${esc(nomeDoTrecho(s.trecho, estado.hoje))}</span><span class="no-celular">${esc(trechoCurto(s.trecho, estado.hoje))}</span></h1>
            <button type="button" class="btn icon" aria-label="Próxima semana" data-acao="semana" data-passo="1">${ICONE.proxima}</button>
          </div>
          ${estaSemana ? '' : '<button type="button" class="btn" data-acao="esta-semana">Esta semana</button>'}
        </div>
        ${semanaInteira(s.trecho) ? '' : `<p class="muted" style="margin:0">Os números são da semana inteira, de ${esc(nomeDaSemana(s.semana, estado.hoje))}.</p>`}
        <div class="tiles" role="status">
          <div class="tile"><p>Lojas publicadas</p><b class="num">${publicadas} <span>de ${lojas.length}</span></b>
            <span class="meter" aria-hidden="true"><i style="width:${pct}%"></i></span></div>
          <div class="tile ${se(comBloqueio, 'warn')}"><p>Lojas com problema</p><b class="num">${comBloqueio}</b>
            <small>${comBloqueio ? 'com algo que impede publicar' : 'nada impede publicar'}</small></div>
          ${compartilhada ? `<div class="tile"><p>Coberturas esperando resposta</p><b class="num">${pedidas}</b>
            ${pedidas ? '<button type="button" class="link" data-acao="coberturas">Ver coberturas</button>' : '<small>nenhum pedido em aberto</small>'}</div>` : ''}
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
      semana: el => mostrarTrecho(Number(el.dataset.passo) > 0 ? trechoSeguinte(s.trecho) : trechoAnterior(s.trecho)),
      'esta-semana': () => mostrarTrecho(trechoDoDia(estado.hoje)),
      abrir: el => ir({ org, loja: el.dataset.loja ?? '', tela: 'escala', semana: s.trecho.inicio }),
      coberturas: () => ir({ org, tela: 'coberturas' }),
    },
  };
}
