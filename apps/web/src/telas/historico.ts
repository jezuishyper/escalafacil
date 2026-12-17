// Histórico: escalas publicadas (com versão, motivo e conferência) e o registro de quem fez o quê.
// O dono vê todas as lojas; o supervisor, só as lojas dele (o banco só entrega essas).
import type { Membro } from '@escalafacil/tipos';
import { estado, redesenhar, type Tela } from '../app/nucleo.js';
import { lerAuditoria, observarMembros, type RegistroComId } from '../dados/empresas.js';
import { mensagemDeErro } from '../dados/erros.js';
import { lerPublicacoes, type PublicacaoComId } from '../dados/escala.js';
import { carregando, esc, se, nomeDaSemana, quando } from '../ui/html.js';

/** O servidor grava a data em ISO; na tela ela aparece como 16/12/2026. */
const datasLegiveis = (t: string): string => t.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, '$3/$2/$1');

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
  };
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
              <td>${p.versao}</td>
              <td>${esc(quando(p.publicadaEm))}<div class="muted">${esc(quem(p.publicadaPor))}</div></td>
              <td><span class="muted" title="Código de conferência: muda se qualquer dia da escala mudar">${esc(p.hash.slice(0, 10))}</span><div class="muted">Regras ${esc(p.pacote)}</div></td>
            </tr>`).join('')}</tbody></table></div>` : '<p class="muted">Nenhuma escala publicada nesta loja ainda.</p>'}
        </section>` : ''}
        <section class="card pad stack" aria-labelledby="hAud">
          <h2 id="hAud">Quem fez o quê</h2>
          ${s.auditoria === undefined ? carregando('Carregando...') : s.auditoria.length ? `<div class="scroll"><table class="people">
            <thead><tr><th scope="col">Quando</th><th scope="col">Quem</th><th scope="col">O quê</th>${s.loja ? '' : '<th scope="col">Loja</th>'}</tr></thead>
            <tbody>${s.auditoria.map(r => `<tr><td>${esc(quando(r.quando))}</td><td>${esc(quem(r.quem))}</td><td>${esc(datasLegiveis(r.oQue))}</td>${s.loja ? '' : `<td>${esc(nomeLoja(r.lojaId) || '—')}</td>`}</tr>`).join('')}</tbody>
          </table></div>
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
    },
  };
}
