// Empresa (só o dono): dados, lojas, modo de equipe, pessoas e acessos, grupos de lojas; renomear a empresa e as lojas.
import type { ModoEquipe, Membro } from '@escalafacil/tipos';
import { estado, redesenhar, type Tela } from '../app/nucleo.js';
import { observarGrupos, observarMembros, type GrupoComId } from '../dados/empresas.js';
import { mensagemDeErro } from '../dados/erros.js';
import { alterarModoEquipe, criarLoja, renomear } from '../dados/funcoes.js';
import { lojasVisiveis } from '../dados/lojas.js';
import { avisar, confirmar } from '../ui/avisos.js';
import { esc, se, vazio } from '../ui/html.js';
import { secaoGrupos } from './empresa-grupos.js';
import { secaoPessoas } from './empresa-pessoas.js';

export function telaEmpresa(): Tela {
  const org = estado.org;
  const s = {
    membros: undefined as Membro[] | undefined,
    grupos: undefined as GrupoComId[] | undefined,
    novaLoja: null as null | { nome: string; cidade: string; uf: string; segmento: 'comercio' | 'servicos'; erro: string; enviando: boolean },
    mudandoModo: false,
  };
  const pessoas = secaoPessoas(() => s.membros);
  const grupos = secaoGrupos(() => s.grupos);

  function lojasHtml(): string {
    const lojas = estado.lojas ?? [];
    const n = s.novaLoja;
    const status = { teste: 'Em teste', ativa: 'Ativa', suspensa: 'Suspensa', cancelada: 'Cancelada' } as const;
    return `<section class="card pad stack" aria-labelledby="sLojas">
      <div class="between"><h2 id="sLojas">Lojas</h2>${n ? '' : '<button type="button" class="btn" data-acao="nova-loja">Nova loja</button>'}</div>
      ${n ? `<form class="option stack" data-acao="criar-loja">
        ${n.erro ? `<div class="alert" role="alert">${esc(n.erro)}</div>` : ''}
        <div class="two"><label class="field">Nome<input id="l-nome" class="in" required maxlength="80" value="${esc(n.nome)}" data-mudar="l-campo" data-campo="nome"/></label>
          <label class="field">Cidade<input id="l-cidade" class="in" required maxlength="80" value="${esc(n.cidade)}" data-mudar="l-campo" data-campo="cidade"/></label></div>
        <div class="two"><label class="field">UF<input id="l-uf" class="in" required maxlength="2" value="${esc(n.uf)}" data-mudar="l-campo" data-campo="uf"/></label>
          <label class="field">Segmento<select id="l-seg" class="in" data-mudar="l-campo" data-campo="segmento">
            <option value="comercio" ${se(n.segmento === 'comercio', 'selected')}>Comércio</option><option value="servicos" ${se(n.segmento === 'servicos', 'selected')}>Serviços</option></select></label></div>
        <p class="muted">A loja nova começa em teste, com horário e turnos padrão: ajuste em Loja.</p>
        <div class="row"><button type="submit" class="btn main" ${se(n.enviando, 'disabled')}>${n.enviando ? 'Criando...' : 'Criar loja'}</button><button type="button" class="btn bare" data-acao="fechar-loja">Cancelar</button></div>
      </form>` : ''}
      <div class="linhas">${lojas.map(l => {
        const funciona = ['teste', 'ativa'].includes(l.assinatura.status);
        return `<div class="line loja-linha"><div><b>${esc(l.nome)}</b><div class="muted">${esc(l.cidade)}/${esc(l.uf)}${funciona ? ` · ${status[l.assinatura.status]}` : ''}</div></div>
          ${funciona ? `<button type="button" class="link" data-acao="renomear-loja" data-loja="${esc(l.id)}" aria-label="Renomear a loja ${esc(l.nome)}">Renomear</button>` : `<span class="tag warn">${status[l.assinatura.status]}</span>`}</div>`;
      }).join('')}</div>
    </section>`;
  }

  function modoHtml(): string {
    const modo = estado.empresa?.modoEquipe ?? 'independentes';
    return `<section class="card pad stack" aria-labelledby="sModo">
      <h2 id="sModo">Modo de equipe</h2>
      <div class="seg" role="radiogroup" aria-label="Modo de equipe">
        <label><input type="radio" name="modo" value="independentes" data-mudar="modo" ${se(modo === 'independentes', 'checked')} ${se(s.mudandoModo, 'disabled')}/>Equipes independentes<small>Cada pessoa trabalha só na loja dela</small></label>
        <label><input type="radio" name="modo" value="compartilhada" data-mudar="modo" ${se(modo === 'compartilhada', 'checked')} ${se(s.mudandoModo, 'disabled')}/>Equipe compartilhada<small>Pode cobrir outras lojas do mesmo grupo</small></label>
      </div>
      ${modo === 'compartilhada' ? '<p class="muted">As horas e os dias da pessoa em outras lojas entram na conta da regra, nas duas lojas.</p>' : ''}
    </section>`;
  }

  /** Janela com o nome atual para trocar. Escritas, PDFs e coberturas já feitos guardam o nome antigo. */
  function pedirNome(oQue: string, atual: string, max: number, gravar: (nome: string) => Promise<void>): void {
    confirmar({
      titulo: `Renomear ${oQue}`,
      texto: 'O nome novo aparece no app e nas próximas escalas e PDFs. As escalas já publicadas continuam com o nome de quando foram publicadas.',
      miolo: `<label class="field">Nome<input name="nome" class="in" required maxlength="${max}" value="${esc(atual)}"/></label>`,
      acoes: [{
        rotulo: 'Salvar o nome', espera: 'Salvando...', executar: async (_, dados) => {
          const nome = String(dados.get('nome') ?? '').trim();
          if (!nome) { avisar('Escreva o nome.'); return; }
          if (nome === atual) return;
          try { await gravar(nome); } catch (e) { avisar(mensagemDeErro(e)); }
        },
      }],
    });
  }

  return {
    larga: true,
    desenhar() {
      if (estado.membro?.papel !== 'dono') return vazio('Só o dono vê esta parte', 'Aqui ficam as pessoas com acesso, as lojas e os grupos da empresa.');
      const e = estado.empresa;
      return `
        <div><div class="row"><h1>${esc(e?.nome ?? 'Empresa')}</h1><button type="button" class="link" data-acao="renomear-empresa">Renomear</button></div>${e?.cnpjRaiz ? `<p class="muted">CNPJ (raiz) ${esc(e.cnpjRaiz)}</p>` : ''}</div>
        <div class="empresa-grade">
          <div class="stack">${pessoas.desenhar()}${grupos.desenhar()}</div>
          <aside class="stack">${lojasHtml()}${modoHtml()}</aside>
        </div>`;
    },
    ligar() {
      if (estado.membro?.papel !== 'dono') return undefined;
      const a = observarMembros(org, m => { s.membros = m; redesenhar(); }, () => { s.membros = []; redesenhar(); });
      const b = observarGrupos(org, g => { s.grupos = g; redesenhar(); }, () => { s.grupos = []; redesenhar(); });
      return () => { a(); b(); };
    },
    acoes: {
      ...pessoas.acoes,
      ...grupos.acoes,
      'nova-loja': () => { s.novaLoja = { nome: '', cidade: '', uf: '', segmento: 'comercio', erro: '', enviando: false }; redesenhar(); document.getElementById('l-nome')?.focus(); },
      'fechar-loja': () => { s.novaLoja = null; redesenhar(); },
      'renomear-empresa': () => pedirNome('a empresa', estado.empresa?.nome ?? '', 120, async nome => {
        await renomear(org, nome);
        avisar('Nome da empresa alterado.');
      }),
      'renomear-loja': el => {
        const loja = (estado.lojas ?? []).find(l => l.id === el.dataset.loja);
        if (!loja) return;
        pedirNome('a loja', loja.nome, 80, async nome => {
          await renomear(org, nome, loja.id);
          if (estado.membro) estado.lojas = await lojasVisiveis(org, estado.membro);
          avisar('Nome da loja alterado.');
          redesenhar();
        });
      },
      'l-campo': el => { if (s.novaLoja) (s.novaLoja as Record<string, unknown>)[el.dataset.campo ?? ''] = (el as HTMLInputElement).value; },
      'criar-loja': async el => {
        const n = s.novaLoja;
        if (!n || !(el as HTMLFormElement).reportValidity()) return;
        n.enviando = true; n.erro = ''; redesenhar();
        try {
          await criarLoja(org, { nome: n.nome.trim(), cidade: n.cidade.trim(), cidadeId: n.cidade.trim().toLowerCase(), uf: n.uf.trim().toUpperCase(), segmento: n.segmento });
          if (estado.membro) estado.lojas = await lojasVisiveis(org, estado.membro);
          avisar('Loja criada. Ajuste horário, turnos e setores em Loja.');
          s.novaLoja = null;
        } catch (e) { n.erro = mensagemDeErro(e); n.enviando = false; }
        redesenhar();
      },
      modo: el => {
        const modo = (el as HTMLInputElement).value as ModoEquipe;
        if (modo === estado.empresa?.modoEquipe) return;
        const texto = modo === 'compartilhada'
          ? 'Quem trabalha numa loja poderá cobrir outras do mesmo grupo. As horas em outras lojas passam a contar na regra.'
          : 'Cada pessoa volta a trabalhar só na loja dela. Só dá para voltar se não houver cobertura de hoje em diante.';
        confirmar({
          titulo: modo === 'compartilhada' ? 'Ligar a equipe compartilhada?' : 'Voltar para equipes independentes?',
          texto,
          aoCancelar: () => redesenhar(),
          acoes: [{
            rotulo: 'Mudar', espera: 'Mudando...', executar: async () => {
              s.mudandoModo = true; redesenhar();
              try { await alterarModoEquipe(org, modo); avisar('Modo de equipe alterado.'); } catch (e) { avisar(mensagemDeErro(e)); }
              s.mudandoModo = false; redesenhar();
            },
          }],
        });
      },
    },
  };
}
