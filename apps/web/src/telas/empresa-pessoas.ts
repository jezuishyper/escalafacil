// Pessoas e acessos (só o dono): convidar por e-mail e mudar papel, lojas ou desligar.
// Quem grava é o servidor (convidarMembro, alterarAcesso), que também impede ficar sem dono.
import type { Membro, Papel } from '@escalafacil/tipos';
import { estado, redesenhar } from '../app/nucleo.js';
import { mensagemDeErro } from '../dados/erros.js';
import { alterarAcesso, convidarMembro } from '../dados/funcoes.js';
import { avisar, confirmar } from '../ui/avisos.js';
import { esc, se } from '../ui/html.js';
import type { Acao } from '../app/nucleo.js';

const PAPEIS: { v: Papel; rotulo: string; dica: string }[] = [
  { v: 'dono', rotulo: 'Dono', dica: 'Tudo da empresa, em todas as lojas.' },
  { v: 'supervisor', rotulo: 'Supervisor', dica: 'Monta, publica e aprova coberturas nas lojas dele.' },
  { v: 'gerente', rotulo: 'Gerente', dica: 'Cuida da equipe e da escala da loja dele.' },
  { v: 'leitura', rotulo: 'Só consulta', dica: 'Vê as escalas e baixa os PDFs.' },
];
export const nomeDoPapel = (p: Papel): string => PAPEIS.find(x => x.v === p)?.rotulo ?? p;
const COR_DO_PAPEL: Record<Papel, string> = { dono: 'escuro', supervisor: 'info', gerente: 'ok', leitura: 'neutro' };

type Form = { uid?: string; nome: string; email: string; papel: Papel; lojas: string[]; erro: string; enviando: boolean };

export function secaoPessoas(membros: () => Membro[] | undefined) {
  let form: Form | null = null;
  let enviado = '';
  const lojas = () => estado.lojas ?? [];
  const nomesDasLojas = (ids: string[]) => ids.map(id => lojas().find(l => l.id === id)?.nome ?? 'loja removida').join(', ');

  async function enviar(): Promise<void> {
    const f = form;
    if (!f) return;
    if (f.papel !== 'dono' && !f.lojas.length) { f.erro = 'Escolha pelo menos uma loja.'; redesenhar(); return; }
    f.enviando = true; f.erro = ''; redesenhar();
    try {
      if (f.uid) {
        await alterarAcesso(estado.org, f.uid, { papel: f.papel, lojas: f.papel === 'dono' ? [] : f.lojas });
        avisar('Acesso alterado. Vale na hora.');
      } else {
        const r = await convidarMembro(estado.org, { nome: f.nome.trim(), email: f.email.trim(), papel: f.papel, lojas: f.papel === 'dono' ? [] : f.lojas });
        enviado = r.enviadoPara;
        avisar('Convite enviado.');
      }
      form = null;
    } catch (e) { f.erro = mensagemDeErro(e); f.enviando = false; }
    redesenhar();
  }

  function formulario(f: Form): string {
    return `<form class="option stack" data-acao="p-enviar" aria-labelledby="pForm">
      <div class="between"><h3 id="pForm">${f.uid ? `Acesso de ${esc(f.nome)}` : 'Convidar pessoa'}</h3><button type="button" class="link" data-acao="p-fechar">Fechar</button></div>
      ${f.erro ? `<div class="alert" role="alert">${esc(f.erro)}</div>` : ''}
      ${f.uid ? '' : `<div class="two">
        <label class="field">Nome<input id="p-nome" class="in" required maxlength="120" value="${esc(f.nome)}" data-mudar="p-campo" data-campo="nome"/></label>
        <label class="field">E-mail<input id="p-email" class="in" type="email" required value="${esc(f.email)}" data-mudar="p-campo" data-campo="email"/></label>
      </div>`}
      <fieldset class="stack" style="gap:6px;border:0;padding:0;margin:0"><legend class="field">Papel</legend>
        ${PAPEIS.map(p => `<label class="check"><input type="radio" name="p-papel" value="${p.v}" data-mudar="p-papel" ${se(p.v === f.papel, 'checked')}/><span><b>${p.rotulo}.</b> ${p.dica}</span></label>`).join('')}
      </fieldset>
      ${f.papel === 'dono' ? '<p class="muted">O dono vê todas as lojas.</p>' : `<fieldset class="stack" style="gap:4px;border:0;padding:0;margin:0"><legend class="field">Lojas</legend>
        ${lojas().map(l => `<label class="check"><input type="checkbox" value="${esc(l.id)}" data-mudar="p-loja" ${se(f.lojas.includes(l.id), 'checked')}/><span>${esc(l.nome)} · ${esc(l.cidade)}</span></label>`).join('')}
      </fieldset>`}
      <button type="submit" class="btn main" style="align-self:flex-start" ${se(f.enviando, 'disabled')}>${f.enviando ? 'Enviando...' : f.uid ? 'Salvar acesso' : 'Convidar'}</button>
    </form>`;
  }

  return {
    desenhar(): string {
      const lista = membros();
      const eu = estado.usuario?.uid;
      return `<section class="card pad stack" aria-labelledby="sPessoas">
        <div class="between"><h2 id="sPessoas">Pessoas e acessos</h2>${form ? '' : '<button type="button" class="btn main" data-acao="p-novo">Convidar pessoa</button>'}</div>
        <p class="muted">Quem entra no sistema: donos, supervisores, gerentes e quem só consulta. A equipe das escalas fica em Equipe.</p>
        ${enviado ? `<div class="good stack" role="status"><span>Convite enviado para <b>${esc(enviado)}</b>. Se a pessoa ainda não tem conta, ela recebe por e-mail o link para criar a senha. O acesso começa quando ela entrar e aceitar o convite.</span>
          <div class="row"><button type="button" class="link" data-acao="p-fechar-link">Pronto</button></div></div>` : ''}
        ${form ? formulario(form) : ''}
        ${lista === undefined ? '<p class="muted">Carregando...</p>' : `<div class="scroll"><table class="people acessos">
          <thead><tr><th scope="col" class="c-nome">Pessoa</th><th scope="col" class="c-papel">Papel</th><th scope="col" class="c-lojas">Lojas</th><th scope="col" class="c-acoes"><span class="sr">Ações</span></th></tr></thead>
          <tbody>${[...lista].sort((a, b) => Number(b.ativo) - Number(a.ativo) || a.nome.localeCompare(b.nome, 'pt-BR')).map(m => `<tr>
            <th scope="row"><span class="nome-linha"><span class="who-name">${esc(m.nome)}</span>${m.uid === eu ? '<span class="tag">Você</span>' : ''}${m.convitePendente ? '<span class="tag">Convite pendente</span>' : m.ativo ? '' : '<span class="tag warn">Desligada</span>'}</span><span class="email" title="${esc(m.email)}">${esc(m.email)}</span></th>
            <td class="c-papel"><span class="tag ${COR_DO_PAPEL[m.papel]}">${esc(nomeDoPapel(m.papel))}</span></td>
            <td class="c-lojas">${m.papel === 'dono' ? 'Todas' : esc(nomesDasLojas(m.lojas)) || '<span class="muted">Nenhuma</span>'}</td>
            <td class="c-acoes">${m.uid === eu ? '' : `<div class="row" style="justify-content:flex-end">
              ${m.convitePendente ? `<button type="button" class="btn" data-acao="p-editar" data-uid="${esc(m.uid)}">Alterar</button>
                <button type="button" class="btn bare" data-acao="p-cancelar-convite" data-uid="${esc(m.uid)}">Cancelar convite</button>`
                : m.ativo ? `<button type="button" class="btn" data-acao="p-editar" data-uid="${esc(m.uid)}">Alterar</button>
                <button type="button" class="btn bare" data-acao="p-desligar" data-uid="${esc(m.uid)}">Desligar</button>`
                : `<button type="button" class="btn" data-acao="p-religar" data-uid="${esc(m.uid)}">Religar</button>`}</div>`}</td>
          </tr>`).join('')}</tbody></table></div>`}
      </section>`;
    },
    acoes: {
      'p-novo': () => { enviado = ''; form = { nome: '', email: '', papel: 'gerente', lojas: [], erro: '', enviando: false }; redesenhar(); document.getElementById('p-nome')?.focus(); },
      'p-editar': el => {
        const m = membros()?.find(x => x.uid === el.dataset.uid);
        if (m) { enviado = ''; form = { uid: m.uid, nome: m.nome, email: m.email, papel: m.papel, lojas: [...m.lojas], erro: '', enviando: false }; redesenhar(); }
      },
      'p-fechar': () => { form = null; redesenhar(); },
      'p-fechar-link': () => { enviado = ''; redesenhar(); },
      'p-campo': el => { if (form) (form as Record<'nome' | 'email', string>)[el.dataset.campo as 'nome' | 'email'] = (el as HTMLInputElement).value; },
      'p-papel': el => { if (form) { form.papel = (el as HTMLInputElement).value as Papel; redesenhar(); } },
      'p-loja': el => {
        if (!form) return;
        const id = (el as HTMLInputElement).value;
        form.lojas = (el as HTMLInputElement).checked ? [...new Set([...form.lojas, id])] : form.lojas.filter(x => x !== id);
      },
      'p-enviar': el => { if ((el as HTMLFormElement).reportValidity()) void enviar(); },
      'p-cancelar-convite': async el => {
        try { await alterarAcesso(estado.org, el.dataset.uid ?? '', { ativo: false }); avisar('Convite cancelado.'); } catch (e) { avisar(mensagemDeErro(e)); }
      },
      'p-desligar': el => {
        const m = membros()?.find(x => x.uid === el.dataset.uid);
        if (!m) return;
        confirmar({
          titulo: `Desligar o acesso de ${m.nome}?`,
          texto: 'A pessoa perde o acesso na hora, mesmo com o app aberto. O histórico do que ela fez fica guardado.',
          acoes: [{ rotulo: 'Desligar', executar: async () => { try { await alterarAcesso(estado.org, m.uid, { ativo: false }); avisar('Acesso desligado.'); } catch (e) { avisar(mensagemDeErro(e)); } } }],
        });
      },
      'p-religar': async el => {
        try { await alterarAcesso(estado.org, el.dataset.uid ?? '', { ativo: true }); avisar('Acesso religado.'); } catch (e) { avisar(mensagemDeErro(e)); }
      },
    } satisfies Record<string, Acao>,
  };
}
