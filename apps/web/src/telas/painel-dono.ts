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
      r?.bloqueios ? `<li><b>${r.bloqueios} ${r.bloqueios === 1 ? 'problema impede' : 'problemas impedem'} publicar</b></li>` : '',
      r?.alertas ? `<li>${r.alertas} ${r.alertas === 1 ? 'ponto' : 'pontos'} de atenção</li>` : '',
      r && r.coberturas ? `<li>${r.coberturas} ${r.coberturas === 1 ? 'cobertura de outra loja' : 'coberturas de outras lojas'}</li>` : '',
      pedidas ? `<li>${pedidas} ${pedidas === 1 ? 'cobertura esperando resposta' : 'coberturas esperando resposta'}</li>` : '',
      !lojaGravavel(l) ? `<li><b>Assinatura ${l.assinatura.status === 'cancelada' ? 'cancelada' : 'suspensa'}</b>: só consulta</li>` : '',
    ].filter(Boolean);
    return `
      <article class="card pad stack" aria-labelledby="p-${esc(id)}" style="gap:10px">
        <div class="between"><div><h2 id="p-${esc(id)}">${esc(l.nome)}</h2><span class="muted">${esc(l.cidade)}</span></div>${tag}</div>
        ${status !== 'vazia' ? `<div class="muted">${pessoas} ${pessoas === 1 ? 'pessoa' : 'pessoas'} · ${formatarHoras(minutos)} na semana</div>` : ''}
        ${linhas.length ? `<ul style="margin:0;padding-left:18px">${linhas.join('')}</ul>` : status === 'publicada' ? `<span class="row" style="gap:6px">${ICONE.ok}Tudo certo</span>` : ''}
        <button type="button" class="btn ${se(status !== 'publicada', 'main')}" data-acao="abrir" data-loja="${esc(id)}">${status === 'vazia' ? 'Montar a escala' : status === 'rascunho' ? 'Revisar e publicar' : 'Ver a escala'}</button>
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
      return `
        <div class="between">
          <div class="week">
            <button type="button" class="btn icon" aria-label="Semana anterior" data-acao="semana" data-passo="-7">${ICONE.anterior}</button>
            <h1>${esc(nomeDaSemana(s.semana, estado.hoje))}</h1>
            <button type="button" class="btn icon" aria-label="Próxima semana" data-acao="semana" data-passo="7">${ICONE.proxima}</button>
          </div>
          ${estaSemana ? '' : '<button type="button" class="btn" data-acao="esta-semana">Esta semana</button>'}
        </div>
        <div class="state ${se(comBloqueio || publicadas < lojas.length, 'bad')}" role="status"><strong>${comBloqueio || publicadas < lojas.length ? ICONE.alerta : ICONE.ok}<span>
          ${publicadas} de ${lojas.length} ${lojas.length === 1 ? 'loja publicada' : 'lojas publicadas'}${comBloqueio ? ` · ${comBloqueio} com problema que impede publicar` : ''}${pedidas ? ` · ${pedidas} ${pedidas === 1 ? 'cobertura esperando' : 'coberturas esperando'} resposta` : ''}
        </span></strong>${pedidas ? '<button type="button" class="btn main" data-acao="coberturas">Ver coberturas</button>' : ''}</div>
        <div style="display:grid;gap:16px;grid-template-columns:repeat(auto-fill,minmax(280px,1fr))">${ordem.map(l => cartao(l.id)).join('')}</div>`;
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
