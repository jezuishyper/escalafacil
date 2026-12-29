// Histórico: escalas publicadas (com versão, motivo e conferência) e o registro de quem fez o quê.
// O dono vê todas as lojas; o supervisor, só as lojas dele (o banco só entrega essas).
import type { Membro } from '@escalafacil/tipos';
import { estado, redesenhar, type Tela } from '../app/nucleo.js';
import { lerAuditoria, observarMembros, type RegistroComId } from '../dados/empresas.js';
import { mensagemDeErro } from '../dados/erros.js';
import { lerPublicacoes, type PublicacaoComId } from '../dados/escala.js';
import { NOMES_DIAS_COMPLETOS, somarDias } from '@escalafacil/motor';
import { ICONE, carregando, esc, se, nomeDaSemana, quando } from '../ui/html.js';

/** O servidor grava a data em ISO; na tela ela aparece como 16/12/2026. */
const datasLegiveis = (t: string): string => t.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, '$3/$2/$1');

/** Tipo de cada registro, só para o desenho (ícone, etiqueta e filtro): sai do começo do texto gravado pelo servidor. */
const TIPOS = {
  escala: { rotulo: 'Escala', cor: 'ok', icone: ICONE.escala },
  cobertura: { rotulo: 'Cobertura', cor: 'info', icone: ICONE.troca },
  ferias: { rotulo: 'Férias', cor: 'warn', icone: ICONE.relogio },
  empresa: { rotulo: 'Empresa e acessos', cor: 'neutro', icone: ICONE.predio },
} as const;
type Tipo = keyof typeof TIPOS;
const tipoDe = (oQue: string): Tipo => (/semana/.test(oQue) ? 'escala' : /cobertura|pedido/.test(oQue) ? 'cobertura' : /férias/.test(oQue) ? 'ferias' : 'empresa');

/** "17/12/2026, 01:35" → { dia: "2026-12-17", hora: "01:35" } */
function partes(texto: string): { dia: string; hora: string } {
  const m = /^(\d{2})\/(\d{2})\/(\d{4}),?\s*(.*)$/.exec(texto);
  return m ? { dia: `${m[3]}-${m[2]}-${m[1]}`, hora: m[4] ?? '' } : { dia: '', hora: texto };
}

export function telaHistorico(): Tela {
  const org = estado.org;
  const dono = estado.membro?.papel === 'dono';
  const lojas = estado.lojas ?? [];
  const s = {
    loja: dono ? '' : lojas[0]?.id ?? '',
    max: 50,
    auditoria: undefined as RegistroComId[] | undefined,
    publicacoes: undefined as PublicacaoComId[] | undefined,
    membros: [] as Membro[],
    erro: '',
    /** Filtro da tela: só esconde linhas já carregadas. */
    tipo: '' as Tipo | '',
  };
  const nomeDoDia = (iso: string) => {
    if (!iso) return 'Agora';
    if (iso === estado.hoje) return 'Hoje';
    if (iso === somarDias(estado.hoje, -1)) return 'Ontem';
    return `${NOMES_DIAS_COMPLETOS[(new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7] ?? ''}, ${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
  };

  function linhaDoTempo(registros: RegistroComId[]): string {
    const contagem = (t: Tipo) => registros.filter(r => tipoDe(r.oQue) === t).length;
    const filtros = `<div class="filtros" role="group" aria-label="Mostrar">
      <button type="button" class="chip" data-acao="filtro" data-tipo="" aria-pressed="${!s.tipo}">Tudo <small>${registros.length}</small></button>
      ${(Object.keys(TIPOS) as Tipo[]).filter(t => contagem(t)).map(t => `<button type="button" class="chip" data-acao="filtro" data-tipo="${t}" aria-pressed="${s.tipo === t}">${TIPOS[t].rotulo} <small>${contagem(t)}</small></button>`).join('')}
    </div>`;
    const visiveis = registros.map(r => ({ r, tipo: tipoDe(r.oQue), ...partes(quando(r.quando)) })).filter(x => !s.tipo || x.tipo === s.tipo);
    const dias = [...new Set(visiveis.map(x => x.dia))];
    return filtros + (visiveis.length ? dias.map(dia => `<div class="dia-hist"><h3>${esc(nomeDoDia(dia))}</h3><ol class="tempo">
      ${visiveis.filter(x => x.dia === dia).map(({ r, tipo, hora }) => `<li>
        <span class="ic ${TIPOS[tipo].cor}" aria-hidden="true">${TIPOS[tipo].icone}</span>
        <div class="txt"><p><b>${esc(r.detalhes?.plataforma ? 'EscalaFácil' : quem(r.quem))}</b> ${esc(datasLegiveis(r.oQue))}${
          r.detalhes?.plataforma && typeof r.detalhes.motivo === 'string' ? `<br><span class="muted">Motivo: ${esc(r.detalhes.motivo)}</span>` : ''}</p>
          <span class="meta"><span class="tag ${TIPOS[tipo].cor}">${TIPOS[tipo].rotulo}</span>${!s.loja && nomeLoja(r.lojaId) ? `<span>${esc(nomeLoja(r.lojaId))}</span>` : ''}</span></div>
        <time>${esc(hora)}</time>
      </li>`).join('')}</ol></div>`).join('') : '<p class="muted">Nada deste tipo nos registros carregados.</p>');
  }
  const nomeLoja = (id?: string) => lojas.find(l => l.id === id)?.nome ?? '';
  // O dono lê os membros e vê nomes; o supervisor não lê a lista de pessoas (só a si mesmo).
  const quem = (uid: string) => uid === estado.usuario?.uid ? 'Você'
    : s.membros.find(m => m.uid === uid)?.nome ?? (uid === 'admin' || uid === 'servidor' ? 'EscalaFácil' : 'Outra pessoa da empresa');

  async function carregar(): Promise<void> {
    s.auditoria = undefined; s.publicacoes = undefined; s.erro = ''; redesenhar();
    try {
      const [a, p] = await Promise.all([
        lerAuditoria(org, s.loja || undefined, s.max),
        s.loja ? lerPublicacoes(org, s.loja, 30) : Promise.resolve([]),
      ]);
      s.auditoria = a; s.publicacoes = p;
    } catch (e) { s.erro = mensagemDeErro(e); }
    redesenhar();
  }

  return {
    larga: true,
    desenhar() {
      const opcoes = [...(dono ? [{ id: '', nome: 'Todas as lojas' }] : []), ...lojas];
      return `
        <div class="between"><h1>Histórico</h1>
          <label class="field" style="min-width:220px"><span class="sr">Loja</span>
            <select id="hLoja" class="in" data-mudar="loja">${opcoes.map(l => `<option value="${esc(l.id)}" ${se(l.id === s.loja, 'selected')}>${esc(l.nome)}</option>`).join('')}</select></label>
        </div>
        ${s.erro ? `<div class="alert" role="alert">${esc(s.erro)} <button type="button" class="btn clear" data-acao="recarregar-historico">Tentar de novo</button></div>` : ''}
        ${s.loja ? `<section class="card pad stack" aria-labelledby="hPub">
          <h2 id="hPub">Escalas publicadas</h2>
          ${s.publicacoes === undefined ? carregando('Carregando...') : s.publicacoes.length ? `<div class="scroll"><table class="people">
            <thead><tr><th scope="col">Semana</th><th scope="col">Versão</th><th scope="col">Publicada</th><th scope="col">Conferência</th></tr></thead>
            <tbody>${s.publicacoes.map(p => `<tr>
              <th scope="row">${esc(nomeDaSemana(p.semana, estado.hoje))}${p.motivo ? `<div class="muted">Motivo da mudança: ${esc(p.motivo)}</div>` : ''}</th>
              <td><span class="tag neutro">Versão ${p.versao}</span></td>
              <td>${esc(quando(p.publicadaEm))}<div class="muted">${esc(quem(p.publicadaPor))}</div></td>
              <td><span class="muted" title="Código de conferência: muda se qualquer dia da escala mudar">${esc(p.hash.slice(0, 10))}</span><div class="muted">Regras ${esc(p.pacote)}</div></td>
            </tr>`).join('')}</tbody></table></div>` : '<p class="muted">Nenhuma escala publicada nesta loja ainda.</p>'}
        </section>` : ''}
        <section class="card pad stack" aria-labelledby="hAud">
          <h2 id="hAud">Quem fez o quê</h2>
          ${s.auditoria === undefined ? carregando('Carregando...') : s.auditoria.length ? `${linhaDoTempo(s.auditoria)}
          ${s.auditoria.length >= s.max ? '<button type="button" class="btn" style="align-self:flex-start" data-acao="mais">Ver mais</button>' : ''}`
          : '<p class="muted">Nada registrado ainda.</p>'}
        </section>`;
    },
    ligar() {
      void carregar();
      return dono ? observarMembros(org, m => { s.membros = m; redesenhar(); }, () => undefined) : undefined;
    },
    acoes: {
      loja: el => { s.loja = (el as HTMLSelectElement).value; s.max = 50; void carregar(); },
      mais: () => { s.max += 100; void carregar(); },
      'recarregar-historico': () => carregar(),
      filtro: el => { s.tipo = (el.dataset.tipo ?? '') as Tipo | ''; redesenhar(); },
    },
  };
}
