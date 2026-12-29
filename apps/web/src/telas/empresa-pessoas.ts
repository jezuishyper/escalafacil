// Pessoas e acessos (só o dono): convidar por e-mail e mudar papel, lojas, turnos do gerente ou desligar.
// Quem grava é o servidor (convidarMembro, alterarAcesso), que também impede ficar sem dono.
import type { Membro, Papel, Turno } from '@escalafacil/tipos';
import { estado, redesenhar } from '../app/nucleo.js';
import { mensagemDeErro } from '../dados/erros.js';
import { alterarAcesso, convidarMembro } from '../dados/funcoes.js';
import { lerConfig } from '../dados/lojas.js';
import { avisar, confirmar } from '../ui/avisos.js';
import { agruparPessoas, buscarPessoas } from '../empresa/pessoas.js';
import { ICONE, esc, se } from '../ui/html.js';
import type { Acao } from '../app/nucleo.js';

const PAPEIS: { v: Papel; rotulo: string; dica: string }[] = [
  { v: 'dono', rotulo: 'Dono', dica: 'Tudo da empresa, em todas as lojas.' },
  { v: 'supervisor', rotulo: 'Supervisor', dica: 'Cuida da equipe (sem ver CPF e celular), monta, publica e aprova coberturas nas lojas dele.' },
  { v: 'gerente', rotulo: 'Gerente', dica: 'Cuida da equipe e da escala da loja dele, inteira ou só de alguns turnos.' },
  { v: 'leitura', rotulo: 'Só consulta', dica: 'Vê as escalas e baixa os PDFs.' },
];
export const nomeDoPapel = (p: Papel): string => PAPEIS.find(x => x.v === p)?.rotulo ?? p;
const COR_DO_PAPEL: Record<Papel, string> = { dono: 'escuro', supervisor: 'info', gerente: 'ok', leitura: 'neutro' };

/** Até este número de pessoas, a lista vai corrida, sem busca nem grupos. */
const POUCAS = 6;

type Form = { uid?: string; nome: string; email: string; papel: Papel; lojas: string[]; /** Só do gerente: loja → a escolha (sem a loja aqui = ainda não escolheu). */ turnos: Record<string, 'inteira' | string[]>; erro: string; enviando: boolean };

export function secaoPessoas(membros: () => Membro[] | undefined) {
  let form: Form | null = null;
  let enviado = '';
  let busca = '';
  /** Pessoa com um pedido no servidor (cancelar convite, religar): os botões dela esperam a resposta. */
  let esperando = '';
  async function mudarAtivo(uid: string, ativo: boolean, feito: string): Promise<void> {
    if (esperando) return;
    esperando = uid; redesenhar();
    try { await alterarAcesso(estado.org, uid, { ativo }); avisar(feito); } catch (e) { avisar(mensagemDeErro(e)); }
    esperando = ''; redesenhar();
  }
  const lojas = () => estado.lojas ?? [];
  /** Turnos de cada loja, lidos quando a tela precisa mostrar ou escolher. undefined = lendo; null = não deu. */
  const turnosDaLoja = new Map<string, Turno[] | null | undefined>();
  function lerTurnos(loja: string, deNovo = false): void {
    if (turnosDaLoja.has(loja) && !deNovo) return;
    if (!turnosDaLoja.get(loja)) turnosDaLoja.set(loja, undefined);
    lerConfig(estado.org, loja).then(c => turnosDaLoja.set(loja, c?.turnos ?? []), () => { if (!turnosDaLoja.get(loja)) turnosDaLoja.set(loja, null); }).finally(redesenhar);
  }
  const nomesDosTurnos = (m: Membro, loja: string): string => {
    const ids = m.papel === 'gerente' ? m.turnosPorLoja?.[loja] : undefined;
    if (!ids) return '';
    lerTurnos(loja);
    const turnos = turnosDaLoja.get(loja);
    return ` (${turnos ? ids.map(id => turnos.find(t => t.id === id)?.nome ?? 'turno que saiu da loja').join(', ') : 'só alguns turnos'})`;
  };
  const nomesDasLojas = (m: Membro) => m.lojas.map(id => `${lojas().find(l => l.id === id)?.nome ?? 'loja removida'}${nomesDosTurnos(m, id)}`).join(', ');

  async function enviar(): Promise<void> {
    const f = form;
    if (!f) return;
    if (f.papel !== 'dono' && !f.lojas.length) { f.erro = 'Escolha pelo menos uma loja.'; redesenhar(); return; }
    let turnosPorLoja: Record<string, string[]> = {};
    if (f.papel === 'gerente') {
      const nome = (id: string) => lojas().find(l => l.id === id)?.nome ?? 'loja';
      const sem = f.lojas.find(id => !f.turnos[id]);
      if (sem) { f.erro = `Escolha em ${nome(sem)}: a loja inteira ou só alguns turnos.`; redesenhar(); return; }
      // Turno que saiu da loja não aparece na lista para desmarcar: sai da escolha aqui.
      for (const id of f.lojas) {
        const t = f.turnos[id];
        const daLoja = turnosDaLoja.get(id);
        if (Array.isArray(t) && daLoja) f.turnos[id] = t.filter(x => daLoja.some(y => y.id === x));
      }
      const vazia = f.lojas.find(id => f.turnos[id] !== 'inteira' && !f.turnos[id]?.length);
      if (vazia) { f.erro = `Marque pelo menos um turno em ${nome(vazia)}, ou deixe a loja inteira.`; redesenhar(); return; }
      turnosPorLoja = Object.fromEntries(f.lojas.flatMap(id => { const t = f.turnos[id]; return t && t !== 'inteira' ? [[id, t] as const] : []; }));
    }
    f.enviando = true; f.erro = ''; redesenhar();
    try {
      if (f.uid) {
        await alterarAcesso(estado.org, f.uid, { papel: f.papel, lojas: f.papel === 'dono' ? [] : f.lojas, turnosPorLoja });
        avisar('Acesso alterado. Vale na hora.');
      } else {
        const r = await convidarMembro(estado.org, { nome: f.nome.trim(), email: f.email.trim(), papel: f.papel, lojas: f.papel === 'dono' ? [] : f.lojas, turnosPorLoja });
        enviado = r.enviadoPara;
        avisar('Convite enviado.');
      }
      form = null;
    } catch (e) { f.erro = mensagemDeErro(e); f.enviando = false; }
    redesenhar();
  }

  /** Gerente: a loja inteira ou só alguns turnos dela. Sem escolha pronta para a loja nova: o dono decide. */
  function escolhaDeTurnos(f: Form, loja: string): string {
    const escolha = f.turnos[loja];
    const turnos = turnosDaLoja.get(loja);
    const radio = (v: 'inteira' | 'turnos', rotulo: string, marcado: boolean) =>
      `<label class="check"><input type="radio" name="p-turnos-${esc(loja)}" id="p-${v}-${esc(loja)}" value="${v}" data-mudar="p-escopo" data-loja="${esc(loja)}" ${se(marcado, 'checked')}/><span>${rotulo}</span></label>`;
    return `<div class="stack" style="gap:4px;padding-left:30px" role="group" aria-label="${esc(`O que cuida em ${lojas().find(l => l.id === loja)?.nome ?? 'loja'}`)}">
      <div class="row">${radio('inteira', 'Loja inteira', escolha === 'inteira')}${radio('turnos', 'Só estes turnos', Array.isArray(escolha))}</div>
      ${!Array.isArray(escolha) ? '' : turnos === undefined ? '<span class="muted">Lendo os turnos...</span>'
        : turnos === null ? '<span class="muted">Não deu para ler os turnos desta loja. Feche e abra de novo.</span>'
          : `<div class="row">${turnos.map(t => `<label class="check"><input type="checkbox" id="p-turno-${esc(loja)}-${esc(t.id)}" value="${esc(t.id)}" data-mudar="p-turno" data-loja="${esc(loja)}" ${se(escolha.includes(t.id), 'checked')}/><span>${esc(t.nome)} <small class="muted">${esc(t.inicio)} às ${esc(t.fim)}</small></span></label>`).join('')}</div>
            <small class="muted">Mexe só nas pessoas e nos dias destes turnos, e avisa quando o turno está pronto. Não publica nem reabre a semana.</small>`}
    </div>`;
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
        ${lojas().map(l => `<label class="check"><input type="checkbox" value="${esc(l.id)}" data-mudar="p-loja" ${se(f.lojas.includes(l.id), 'checked')}/><span>${esc(l.nome)} · ${esc(l.cidade)}</span></label>${f.papel === 'gerente' && f.lojas.includes(l.id) ? escolhaDeTurnos(f, l.id) : ''}`).join('')}
      </fieldset>`}
      <button type="submit" class="btn main" style="align-self:flex-start" ${se(f.enviando, 'disabled')}>${f.enviando ? 'Enviando...' : f.uid ? 'Salvar acesso' : 'Convidar'}</button>
    </form>`;
  }

  const linhaDaPessoa = (m: Membro): string => {
    const eu = estado.usuario?.uid;
    return `<tr>
      <th scope="row"><span class="nome-linha"><span class="who-name">${esc(m.nome)}</span>${m.uid === eu ? '<span class="tag">Você</span>' : ''}${m.convitePendente ? '<span class="tag">Convite pendente</span>' : m.ativo ? '' : '<span class="tag warn">Desligada</span>'}</span><span class="email" title="${esc(m.email)}">${esc(m.email)}</span></th>
      <td class="c-papel"><span class="tag ${COR_DO_PAPEL[m.papel]}">${esc(nomeDoPapel(m.papel))}</span></td>
      <td class="c-lojas">${m.papel === 'dono' ? 'Todas' : esc(nomesDasLojas(m)) || '<span class="muted">Nenhuma</span>'}</td>
      <td class="c-acoes">${m.uid === eu ? '' : `<div class="row" style="justify-content:flex-end">
        ${m.convitePendente ? `<button type="button" class="btn" data-acao="p-editar" data-uid="${esc(m.uid)}">Alterar</button>
          <button type="button" class="btn bare" data-acao="p-cancelar-convite" data-uid="${esc(m.uid)}" ${se(esperando === m.uid, 'disabled')}>${esperando === m.uid ? 'Cancelando...' : 'Cancelar convite'}</button>`
          : m.ativo ? `<button type="button" class="btn" data-acao="p-editar" data-uid="${esc(m.uid)}">Alterar</button>
          <button type="button" class="btn bare" data-acao="p-desligar" data-uid="${esc(m.uid)}">Desligar</button>`
          : `<button type="button" class="btn" data-acao="p-religar" data-uid="${esc(m.uid)}" ${se(esperando === m.uid, 'disabled')}>${esperando === m.uid ? 'Religando...' : 'Religar'}</button>`}</div>`}</td>
    </tr>`;
  };

  return {
    desenhar(): string {
      const lista = membros();
      // Poucas pessoas cabem numa olhada: a busca e os grupos só aparecem quando ajudam.
      const emGrupos = (lista?.length ?? 0) > POUCAS;
      const achadas = lista && emGrupos ? buscarPessoas(lista, busca, { papel: m => nomeDoPapel(m.papel), lojas: nomesDasLojas }) : lista ?? [];
      const grupos = emGrupos ? agruparPessoas(achadas, lojas()) : [{ titulo: '', pessoas: [...achadas].sort((a, b) => Number(b.ativo) - Number(a.ativo) || a.nome.localeCompare(b.nome, 'pt-BR')) }];
      return `<section class="card pad stack" aria-labelledby="sPessoas">
        <div class="between"><h2 id="sPessoas">Pessoas e acessos</h2>${form ? '' : '<button type="button" class="btn main" data-acao="p-novo">Convidar pessoa</button>'}</div>
        <p class="muted">Quem entra no sistema: donos, supervisores, gerentes e quem só consulta. A equipe das escalas fica em Equipe.</p>
        ${enviado ? `<div class="good stack" role="status"><span>Convite enviado para <b>${esc(enviado)}</b>. Se a pessoa ainda não tem conta, ela recebe por e-mail o link para criar a senha. O acesso começa quando ela entrar e aceitar o convite.</span>
          <div class="row"><button type="button" class="link" data-acao="p-fechar-link">Pronto</button></div></div>` : ''}
        ${form ? formulario(form) : ''}
        ${emGrupos ? `<label class="field busca"><span class="sr">Buscar pessoa</span>${ICONE.busca}
          <input id="p-busca" class="in" type="search" placeholder="Buscar por nome, e-mail, papel ou loja" value="${esc(busca)}" data-mudar="p-busca" data-ao-vivo autocomplete="off"/></label>` : ''}
        ${lista === undefined ? '<p class="muted">Carregando...</p>' : !achadas.length ? `<p class="muted" role="status">Ninguém com "${esc(busca)}". Confira o nome ou apague a busca.</p>` : `<div class="scroll"><table class="people acessos">
          <thead><tr><th scope="col" class="c-nome">Pessoa</th><th scope="col" class="c-papel">Papel</th><th scope="col" class="c-lojas">Lojas</th><th scope="col" class="c-acoes"><span class="sr">Ações</span></th></tr></thead>
          <tbody>${grupos.map(g => `${emGrupos ? `<tr class="grupo"><th colspan="4" scope="rowgroup">${esc(g.titulo)} <small>${g.pessoas.length}</small></th></tr>` : ''}${g.pessoas.map(linhaDaPessoa).join('')}`).join('')}</tbody></table></div>`}
      </section>`;
    },
    acoes: {
      'p-busca': el => { busca = (el as HTMLInputElement).value; redesenhar(); },
      'p-novo': () => { enviado = ''; form = { nome: '', email: '', papel: 'gerente', lojas: [], turnos: {}, erro: '', enviando: false }; redesenhar(); document.getElementById('p-nome')?.focus(); },
      'p-editar': el => {
        const m = membros()?.find(x => x.uid === el.dataset.uid);
        if (!m) return;
        m.lojas.forEach(id => lerTurnos(id, true));
        // Gerente que já existia sem turnos = a loja inteira, como sempre foi. Trocar de papel pede a escolha de novo.
        const turnos: Form['turnos'] = m.papel !== 'gerente' ? {} : Object.fromEntries(m.lojas.map((id): [string, 'inteira' | string[]] => { const t = m.turnosPorLoja?.[id]; return [id, t ? [...t] : 'inteira']; }));
        enviado = ''; form = { uid: m.uid, nome: m.nome, email: m.email, papel: m.papel, lojas: [...m.lojas], turnos, erro: '', enviando: false };
        redesenhar();
      },
      'p-fechar': () => { form = null; redesenhar(); },
      'p-fechar-link': () => { enviado = ''; redesenhar(); },
      'p-campo': el => { if (form) (form as Record<'nome' | 'email', string>)[el.dataset.campo as 'nome' | 'email'] = (el as HTMLInputElement).value; },
      'p-papel': el => { if (form) { form.papel = (el as HTMLInputElement).value as Papel; redesenhar(); } },
      'p-loja': el => {
        if (!form) return;
        const id = (el as HTMLInputElement).value;
        form.lojas = (el as HTMLInputElement).checked ? [...new Set([...form.lojas, id])] : form.lojas.filter(x => x !== id);
        form.turnos = Object.fromEntries(Object.entries(form.turnos).filter(([l]) => l !== id)); // loja de volta: escolhe de novo
        if (form.papel === 'gerente') redesenhar();
      },
      'p-escopo': el => {
        const loja = el.dataset.loja ?? '';
        if (!form) return;
        if ((el as HTMLInputElement).value === 'inteira') form.turnos[loja] = 'inteira';
        else { form.turnos[loja] = []; lerTurnos(loja, true); }
        redesenhar();
      },
      'p-turno': el => {
        const loja = el.dataset.loja ?? '';
        const agora = form?.turnos[loja];
        const id = (el as HTMLInputElement).value;
        if (form && Array.isArray(agora)) form.turnos[loja] = (el as HTMLInputElement).checked ? [...new Set([...agora, id])] : agora.filter(x => x !== id);
      },
      'p-enviar': el => { if ((el as HTMLFormElement).reportValidity()) void enviar(); },
      'p-cancelar-convite': el => mudarAtivo(el.dataset.uid ?? '', false, 'Convite cancelado.'),
      'p-desligar': el => {
        const m = membros()?.find(x => x.uid === el.dataset.uid);
        if (!m) return;
        confirmar({
          titulo: `Desligar o acesso de ${m.nome}?`,
          texto: 'A pessoa perde o acesso na hora, mesmo com o app aberto. O histórico do que ela fez fica guardado.',
          acoes: [{ rotulo: 'Desligar', espera: 'Desligando...', executar: async () => { try { await alterarAcesso(estado.org, m.uid, { ativo: false }); avisar('Acesso desligado.'); } catch (e) { avisar(mensagemDeErro(e)); } } }],
        });
      },
      'p-religar': el => mudarAtivo(el.dataset.uid ?? '', true, 'Acesso religado.'),
    } satisfies Record<string, Acao>,
  };
}
