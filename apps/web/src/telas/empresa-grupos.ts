// Grupos de lojas (só o dono): no modo compartilhada, a equipe de uma loja pode cobrir as outras do mesmo grupo.
import { estado, redesenhar, type Acao } from '../app/nucleo.js';
import { apagarGrupo, salvarGrupo, type GrupoComId } from '../dados/empresas.js';
import { mensagemDeErro } from '../dados/erros.js';
import { avisar, confirmar } from '../ui/avisos.js';
import { esc, se } from '../ui/html.js';

type Form = { id?: string; nome: string; lojas: string[]; erro: string };

export function secaoGrupos(grupos: () => GrupoComId[] | undefined) {
  let form: Form | null = null;
  const lojas = () => estado.lojas ?? [];

  async function salvar(): Promise<void> {
    const f = form;
    if (!f) return;
    if (f.lojas.length < 2) { f.erro = 'Um grupo precisa de pelo menos duas lojas.'; redesenhar(); return; }
    try {
      await salvarGrupo(estado.org, f.id, { nome: f.nome.trim(), lojas: f.lojas });
      avisar('Grupo salvo.');
      form = null;
    } catch (e) { f.erro = mensagemDeErro(e); }
    redesenhar();
  }

  return {
    desenhar(): string {
      const lista = grupos();
      const compartilhada = estado.empresa?.modoEquipe === 'compartilhada';
      return `<section class="card pad stack" aria-labelledby="sGrupos">
        <div class="between"><h2 id="sGrupos">Grupos de lojas</h2>${form ? '' : '<button type="button" class="btn" data-acao="g-novo">Novo grupo</button>'}</div>
        <p class="muted">${compartilhada ? 'Quem trabalha numa loja pode cobrir as outras do mesmo grupo.' : 'Os grupos valem quando a equipe é compartilhada (veja Modo de equipe).'}</p>
        ${form ? `<form class="option stack" data-acao="g-salvar">
          ${form.erro ? `<div class="alert" role="alert">${esc(form.erro)}</div>` : ''}
          <label class="field">Nome do grupo<input id="g-nome" class="in" required maxlength="80" value="${esc(form.nome)}" data-mudar="g-nome" placeholder="Ex.: Lojas de Campinas"/></label>
          <fieldset class="stack" style="gap:4px;border:0;padding:0;margin:0"><legend class="field">Lojas</legend>
            ${lojas().map(l => `<label class="check"><input type="checkbox" value="${esc(l.id)}" data-mudar="g-loja" ${se(form?.lojas.includes(l.id), 'checked')}/><span>${esc(l.nome)} · ${esc(l.cidade)}</span></label>`).join('')}
          </fieldset>
          <div class="row"><button type="submit" class="btn main">Salvar grupo</button><button type="button" class="btn bare" data-acao="g-fechar">Cancelar</button></div>
        </form>` : ''}
        ${lista === undefined ? '<p class="muted">Carregando...</p>' : lista.length ? lista.map(g => `<div class="line between">
          <div><b>${esc(g.nome)}</b><div class="muted">${esc(g.lojas.map(id => lojas().find(l => l.id === id)?.nome ?? 'loja removida').join(', '))}</div></div>
          <div class="row"><button type="button" class="btn" data-acao="g-editar" data-id="${esc(g.id)}">Alterar</button>
          <button type="button" class="btn bare" data-acao="g-apagar" data-id="${esc(g.id)}" aria-label="Apagar o grupo ${esc(g.nome)}">Apagar</button></div>
        </div>`).join('') : '<p class="muted">Nenhum grupo ainda.</p>'}
      </section>`;
    },
    acoes: {
      'g-novo': () => { form = { nome: '', lojas: [], erro: '' }; redesenhar(); document.getElementById('g-nome')?.focus(); },
      'g-editar': el => { const g = grupos()?.find(x => x.id === el.dataset.id); if (g) { form = { id: g.id, nome: g.nome, lojas: [...g.lojas], erro: '' }; redesenhar(); } },
      'g-fechar': () => { form = null; redesenhar(); },
      'g-nome': el => { if (form) form.nome = (el as HTMLInputElement).value; },
      'g-loja': el => {
        if (!form) return;
        const id = (el as HTMLInputElement).value;
        form.lojas = (el as HTMLInputElement).checked ? [...new Set([...form.lojas, id])] : form.lojas.filter(x => x !== id);
      },
      'g-salvar': el => { if ((el as HTMLFormElement).reportValidity()) void salvar(); },
      'g-apagar': el => {
        const g = grupos()?.find(x => x.id === el.dataset.id);
        if (!g) return;
        confirmar({
          titulo: `Apagar o grupo ${g.nome}?`,
          texto: 'As coberturas já aprovadas continuam valendo. Novos pedidos entre estas lojas deixam de ser possíveis.',
          acoes: [{ rotulo: 'Apagar', executar: async () => { try { await apagarGrupo(estado.org, g.id); avisar('Grupo apagado.'); } catch (e) { avisar(mensagemDeErro(e)); } } }],
        });
      },
    } satisfies Record<string, Acao>,
  };
}
