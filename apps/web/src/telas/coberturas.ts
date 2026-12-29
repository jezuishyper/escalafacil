// Coberturas (só no modo de equipe compartilhada): pedir que alguém de outra loja do grupo cubra
// um turno, e aprovar ou recusar. Quem aprova é o servidor, rodando o motor nas duas lojas.
import type { ConfigLoja, LojaParaCobrir } from '@escalafacil/tipos';
import { estado, redesenhar, type Tela } from '../app/nucleo.js';
import { aprovarUmaAUma, tituloDoLote } from '../coberturas/em-lote.js';
import { observarCoberturas, type CoberturaComId } from '../dados/coberturas.js';
import { observarGrupos, type GrupoComId } from '../dados/empresas.js';
import { observarEquipe, type ColaboradorComId } from '../dados/equipe.js';
import { detalhesDoErro, mensagemDeErro } from '../dados/erros.js';
import { cancelarCobertura, disponiveisParaCobrir, pedirCobertura, responderCobertura, type ProblemaDoServidor } from '../dados/funcoes.js';
import { lojaGravavel, observarConfig } from '../dados/lojas.js';
import { enviarAvisoDeCobertura } from '../envio/fluxo.js';
import { turnosDoGerente } from '../escala/gerente-de-turno.js';
import { andamento, avisar, confirmar } from '../ui/avisos.js';
import { NOMES_DIAS_COMPLETOS } from '@escalafacil/motor';
import { ICONE, carregando, diaMes, esc, falhou, se, vazio } from '../ui/html.js';

const STATUS = { pedida: 'Esperando resposta', aprovada: 'Aprovada', recusada: 'Recusada', cancelada: 'Cancelada' } as const;
const COR_DO_STATUS = { pedida: 'warn', aprovada: 'ok', recusada: 'perigo', cancelada: 'neutro' } as const;
/** "Quinta, 17/12" */
const diaComNome = (iso: string) => `${NOMES_DIAS_COMPLETOS[(new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7] ?? ''}, ${diaMes(iso)}`;

export function telaCoberturas(): Tela {
  const org = estado.org;
  const papel = estado.membro?.papel ?? '';
  const lojas = estado.lojas ?? [];
  const s = {
    lista: undefined as CoberturaComId[] | undefined,
    grupos: [] as GrupoComId[],
    equipes: new Map<string, ColaboradorComId[]>(),
    configs: new Map<string, ConfigLoja | null>(),
    erro: '',
    form: { lojaDestino: lojas.find(l => lojaGravavel(l))?.id ?? '', dia: '', turnoId: '', setor: '', pessoa: '' },
    pedindo: false,
    /** Pedidos marcados para aprovar juntos. */
    marcadas: new Set<string>(),
    /** Quem pode vir, pela loja e pelo dia do formulário: vem do servidor, sem ler a equipe da outra loja (achado 1.1). */
    disponiveis: { chave: '', lojas: undefined as LojaParaCobrir[] | undefined, erro: '' },
  };
  const desligar: (() => void)[] = [];
  const nomeLoja = (id: string) => lojas.find(l => l.id === id)?.nome ?? 'Outra loja do grupo';
  // O nome, a loja e o turno vêm na própria cobertura: quem recebe não lê a equipe da outra loja.
  const nomePessoa = (c: CoberturaComId) => c.nome ?? s.equipes.get(c.lojaBase)?.find(x => x.id === c.colaboradorId)?.nome ?? 'Pessoa de outra loja';
  const nomeTurno = (c: CoberturaComId) => {
    const t = c.turno ?? s.configs.get(c.lojaDestino)?.turnos.find(x => x.id === c.turnoId);
    return t ? `${t.nome} (${t.inicio} às ${t.fim})` : 'turno';
  };
  const nomeSetor = (c: CoberturaComId) => s.configs.get(c.lojaDestino)?.setores.find(x => x.id === c.setor)?.nome ?? '';
  const acessa = (loja: string) => papel === 'dono' || (estado.membro?.lojas ?? []).includes(loja);
  /** Gerente de turno: pede e cancela só para os turnos dele. */
  const meuTurno = (loja: string, turnoId: string) => turnosDoGerente(estado.membro, loja)?.includes(turnoId) ?? true;
  const noGrupo = (destino: string) => s.grupos.some(g => g.lojas.includes(destino) && g.lojas.some(id => id !== destino));

  /** Busca no servidor quem das outras lojas do grupo pode vir no dia escolhido (só nome, função e o dia). */
  async function buscarDisponiveis(): Promise<void> {
    const { lojaDestino, dia } = s.form;
    const chave = lojaDestino && dia >= estado.hoje ? `${lojaDestino}|${dia}` : '';
    if (chave === s.disponiveis.chave) return;
    s.disponiveis = { chave, lojas: undefined, erro: '' };
    redesenhar();
    if (!chave) return;
    try {
      const r = await disponiveisParaCobrir(org, lojaDestino, dia);
      if (s.disponiveis.chave === chave) s.disponiveis = { chave, lojas: r.lojas, erro: '' };
    } catch (e) {
      if (s.disponiveis.chave === chave) s.disponiveis = { chave, lojas: undefined, erro: mensagemDeErro(e) };
    }
    redesenhar();
  }

  function acompanharLoja(id: string): void {
    if (s.equipes.has(id) || !acessa(id)) return;
    s.equipes.set(id, []);
    desligar.push(observarEquipe(org, id, e => { s.equipes.set(id, e.filter(c => c.ativo)); redesenhar(); }, () => undefined));
    desligar.push(observarConfig(org, id, c => { s.configs.set(id, c); redesenhar(); }, () => undefined));
  }

  async function pedir(): Promise<void> {
    const f = s.form;
    const [lojaBase, colaboradorId] = f.pessoa.split('|');
    if (!lojaBase || !colaboradorId) return;
    s.pedindo = true; redesenhar();
    try {
      await pedirCobertura(org, { lojaBase, lojaDestino: f.lojaDestino, colaboradorId, turnoId: f.turnoId, setor: f.setor, dia: f.dia });
      avisar('Pedido enviado. O dono ou o supervisor das duas lojas aprova.');
      s.form = { ...f, pessoa: '' };
    } catch (e) { avisar(mensagemDeErro(e)); }
    s.pedindo = false; redesenhar();
  }

  const problemasDoErro = (e: unknown) => (detalhesDoErro<{ problemas?: ProblemaDoServidor[] }>(e)?.problemas ?? []).map(p => p.mensagem);

  function responder(c: CoberturaComId, aprovar: boolean): void {
    const rodar = async (motivo: string) => {
      try {
        const r = await responderCobertura(org, c.id, aprovar, motivo || undefined);
        avisar(r.status === 'aprovada' ? 'Cobertura aprovada. As horas já contam nas duas lojas. Para avisar pelo WhatsApp, use "Enviar a aprovação".' : 'Cobertura recusada.');
      } catch (e) {
        const problemas = problemasDoErro(e);
        if (problemas.length) confirmar({ titulo: 'A cobertura deixaria a pessoa fora da regra', texto: mensagemDeErro(e), lista: problemas, acoes: [], cancelar: 'Entendi' });
        else avisar(mensagemDeErro(e));
      }
    };
    const quem = `${nomePessoa(c)} em ${nomeLoja(c.lojaDestino)}, ${diaMes(c.dia)}`;
    if (aprovar) {
      confirmar({ titulo: 'Aprovar a cobertura?', texto: `${quem}. O sistema confere a regra nas duas lojas antes de aprovar.`, acoes: [{ rotulo: 'Aprovar', espera: 'Aprovando...', executar: rodar }] });
    } else {
      confirmar({ titulo: 'Recusar a cobertura?', texto: quem, campo: { rotulo: 'Motivo', dica: 'Quem pediu vê este motivo.', max: 500 }, acoes: [{ rotulo: 'Recusar', espera: 'Recusando...', executar: rodar }] });
    }
  }

  const responde = (c: CoberturaComId) => c.status === 'pedida' && (papel === 'dono' || papel === 'supervisor') && acessa(c.lojaBase) && acessa(c.lojaDestino);
  const paraResponder = () => (s.lista ?? []).filter(responde);
  const marcadas = () => paraResponder().filter(c => s.marcadas.has(c.id));

  /** Aprova as marcadas, uma por vez no servidor, e conta o que entrou e o que não entrou. */
  function aprovarMarcadas(): void {
    const lista = marcadas();
    const unica = lista[0];
    if (!unica) return;
    if (lista.length === 1) { responder(unica, true); return; }
    const quem = (c: CoberturaComId) => `${nomePessoa(c)} em ${nomeLoja(c.lojaDestino)}, ${diaMes(c.dia)}`;
    confirmar({
      titulo: `Aprovar ${lista.length} coberturas?`,
      texto: 'O sistema confere a regra de cada uma nas duas lojas. A que não puder ser aprovada continua esperando resposta.',
      lista: lista.map(quem),
      acoes: [{
        rotulo: `Aprovar as ${lista.length}`, espera: `Aprovando 1 de ${lista.length}...`, executar: async () => {
          const r = await aprovarUmaAUma(lista, c => responderCobertura(org, c.id, true),
            e => { const p = problemasDoErro(e); return p.length ? p : [mensagemDeErro(e)]; }, (vez, total) => andamento(`Aprovando ${vez} de ${total}...`));
          s.marcadas = new Set(r.naoAprovadas.map(x => x.cobertura.id));
          redesenhar();
          if (!r.naoAprovadas.length) { avisar(`${tituloDoLote(r)} Para avisar pelo WhatsApp, use "Enviar a aprovação".`); return; }
          confirmar({ titulo: tituloDoLote(r), texto: 'O que não foi aprovado continua esperando resposta:', lista: r.naoAprovadas.map(x => `${quem(x.cobertura)}: ${x.motivos.join(' ')}`), acoes: [], cancelar: 'Entendi' });
        },
      }],
    });
  }

  /** Com 2 pedidos ou mais para responder: marcar e aprovar juntos. */
  function barraDoLote(): string {
    const todas = paraResponder().length;
    const n = marcadas().length;
    if (todas < 2) return '';
    return `<div class="cob-lote" role="group" aria-label="Aprovar várias coberturas">
      <label class="check"><input type="checkbox" id="cobTodas" data-mudar="marcar-todas" ${se(n === todas, 'checked')}/><span>Marcar as ${todas} que esperam resposta</span></label>
      ${n ? `<button type="button" class="btn main" data-acao="aprovar-marcadas">${n === 1 ? 'Aprovar 1 marcada' : `Aprovar ${n} marcadas`}</button>` : ''}
    </div>`;
  }

  /** As mesmas regras do servidor. Quem pode recusar o pedido não precisa também do cancelar. */
  const cancela = (c: CoberturaComId) => (c.status === 'aprovada' ? (papel === 'dono' || papel === 'supervisor') && acessa(c.lojaBase) && acessa(c.lojaDestino)
    : c.status === 'pedida' && papel !== 'leitura' && acessa(c.lojaDestino) && meuTurno(c.lojaDestino, c.turnoId) && !responde(c));

  function cancelar(c: CoberturaComId): void {
    const aprovada = c.status === 'aprovada';
    confirmar({
      titulo: aprovada ? 'Cancelar a cobertura?' : 'Cancelar o pedido?',
      texto: `${nomePessoa(c)} em ${c.nomeLojaDestino ?? nomeLoja(c.lojaDestino)}, ${diaMes(c.dia)}.${aprovada ? ' O dia sai das horas da pessoa e deixa de contar no mínimo do setor.' : ''} As duas lojas veem o aviso na Escala.`,
      campo: { rotulo: 'Motivo', dica: 'As duas lojas veem este motivo.', max: 500 },
      cancelar: 'Voltar',
      acoes: [{
        rotulo: aprovada ? 'Cancelar a cobertura' : 'Cancelar o pedido', espera: 'Cancelando...', executar: async motivo => {
          try {
            const { publicadas } = await cancelarCobertura(org, c.id, motivo);
            if (publicadas.length) {
              confirmar({
                titulo: 'Cobertura cancelada', texto: 'As duas lojas foram avisadas. Semana publicada não muda sozinha:',
                lista: publicadas.map(l => `Em ${l}, a semana já está publicada. Se a escala precisar mudar, reabra com um motivo.`), acoes: [], cancelar: 'Entendi',
              });
            } else avisar(`${aprovada ? 'Cobertura cancelada' : 'Pedido cancelado'}. As duas lojas foram avisadas.`);
          } catch (e) { avisar(mensagemDeErro(e)); }
        },
      }],
    });
  }

  /** Aviso pelo WhatsApp: quem gere uma das duas lojas envia; o registro fica na loja dele. */
  const lojaDoEnvio = (c: CoberturaComId) => (papel === 'leitura' ? undefined : acessa(c.lojaDestino) ? c.lojaDestino : acessa(c.lojaBase) ? c.lojaBase : undefined);
  const ROTULO_DO_AVISO = { pedida: 'Enviar o pedido', aprovada: 'Enviar a aprovação', recusada: 'Enviar a recusa', cancelada: 'Enviar o cancelamento' } as const;

  function formulario(): string {
    const f = s.form;
    const podem = lojas.filter(l => lojaGravavel(l) && acessa(l.id));
    if (!podem.length || papel === 'leitura') return '';
    const turnos = (s.configs.get(f.lojaDestino)?.turnos ?? []).filter(t => meuTurno(f.lojaDestino, t.id));
    const setores = s.configs.get(f.lojaDestino)?.setores ?? [];
    const d = s.disponiveis;
    const outras = (d.lojas ?? []).filter(l => l.pessoas.length);
    const dica = !noGrupo(f.lojaDestino) ? 'Esta loja ainda não está num grupo. O dono monta os grupos em Empresa.'
      : !d.chave ? 'Escolha o dia para ver quem das outras lojas do grupo pode vir.'
      : d.erro ? d.erro
      : !d.lojas ? 'Buscando quem pode vir...'
      : outras.length ? 'Aparecem só o nome, a função e como a pessoa está neste dia na loja dela.'
      : 'Ninguém das outras lojas do grupo pode vir neste dia.';
    return `
      <form class="card pad stack" data-acao="pedir" aria-labelledby="cPedir">
        <h2 id="cPedir">Pedir cobertura</h2>
        <div class="grade-pedido">
          <label class="field">Loja que precisa<select id="c-destino" class="in" data-mudar="campo" data-campo="lojaDestino">
            ${podem.map(l => `<option value="${esc(l.id)}" ${se(l.id === f.lojaDestino, 'selected')}>${esc(l.nome)}</option>`).join('')}</select></label>
          <label class="field">Dia<input id="c-dia" class="in" type="date" required min="${estado.hoje}" value="${esc(f.dia)}" data-mudar="campo" data-campo="dia"/></label>
          <label class="field">Turno<select id="c-turno" class="in" required data-mudar="campo" data-campo="turnoId">
            <option value="">Escolha</option>${turnos.map(t => `<option value="${esc(t.id)}" ${se(t.id === f.turnoId, 'selected')}>${esc(t.nome)} (${t.inicio} às ${t.fim})</option>`).join('')}</select></label>
          <label class="field">Setor<select id="c-setor" class="in" required data-mudar="campo" data-campo="setor">
            <option value="">Escolha</option>${setores.map(x => `<option value="${esc(x.id)}" ${se(x.id === f.setor, 'selected')}>${esc(x.nome)}</option>`).join('')}</select>
            <small>Aprovada, a pessoa conta no mínimo deste setor.</small></label>
          <label class="field quem">Quem vem cobrir<select id="c-pessoa" class="in" required data-mudar="campo" data-campo="pessoa" ${se(!outras.length, 'disabled')}>
            <option value="">Escolha</option>
            ${outras.map(l => `<optgroup label="${esc(l.nome)}">${l.pessoas.map(p => `<option value="${esc(`${l.id}|${p.colaboradorId}`)}" ${se(f.pessoa === `${l.id}|${p.colaboradorId}`, 'selected')}>${esc([p.nome, p.funcao, p.noDia].filter(Boolean).join(' · '))}</option>`).join('')}</optgroup>`).join('')}
          </select>
          <small>${esc(dica)}</small></label>
          <button type="submit" class="btn main" ${se(s.pedindo || !outras.length, 'disabled')}>${s.pedindo ? 'Enviando...' : 'Pedir cobertura'}</button>
        </div>
      </form>`;
  }

  /** Uma linha por cobertura, agrupadas por dia. */
  function porDia(lista: CoberturaComId[]): string {
    const emLote = paraResponder().length > 1;
    const dias = [...new Set(lista.map(c => c.dia))];
    return dias.map(dia => {
      const doDia = lista.filter(c => c.dia === dia);
      return `<div class="dia-cob"><h3>${diaComNome(dia)}<small>${doDia.length} ${doDia.length === 1 ? 'cobertura' : 'coberturas'}</small></h3>
        <ul class="lista-cob${emLote ? ' com-marca' : ''}">${doDia.map(c => {
          const turno = c.turno ?? s.configs.get(c.lojaDestino)?.turnos.find(x => x.id === c.turnoId);
          const acoes = [
            responde(c) ? `<button type="button" class="btn suave" data-acao="aprovar" data-id="${esc(c.id)}">Aprovar</button>
              <button type="button" class="btn bare" data-acao="recusar" data-id="${esc(c.id)}">Recusar</button>` : '',
            lojaDoEnvio(c) ? `<button type="button" class="btn zap" data-acao="enviar-aviso" data-id="${esc(c.id)}" title="${ROTULO_DO_AVISO[c.status]} pelo WhatsApp" aria-label="${ROTULO_DO_AVISO[c.status]} de ${esc(nomePessoa(c))} pelo WhatsApp">${ICONE.enviar}<span>${ROTULO_DO_AVISO[c.status]}</span></button>` : '',
            cancela(c) ? `<button type="button" class="btn bare" data-acao="cancelar" data-id="${esc(c.id)}">${c.status === 'aprovada' ? 'Cancelar' : 'Cancelar o pedido'}</button>` : '',
          ].join('');
          return `<li>
            <div class="cob-quem">${emLote && responde(c) ? `<label class="cob-marca"><input type="checkbox" id="cob-${esc(c.id)}" data-mudar="marcar" data-id="${esc(c.id)}" aria-label="Marcar ${esc(nomePessoa(c))}, ${esc(diaMes(c.dia))}" ${se(s.marcadas.has(c.id), 'checked')}/></label>` : ''}<b>${esc(nomePessoa(c))}</b><span>${c.funcao ? `${esc(c.funcao)} · ` : ''}de ${esc(c.nomeLojaBase ?? nomeLoja(c.lojaBase))}</span></div>
            <span class="cob-seta" aria-hidden="true">→</span>
            <div class="cob-onde"><b>${esc(c.nomeLojaDestino ?? nomeLoja(c.lojaDestino))}</b><span>${esc([nomeSetor(c), turno ? `${turno.nome}, ${turno.inicio} às ${turno.fim}` : nomeTurno(c)].filter(Boolean).join(' · '))}</span></div>
            <div class="cob-status"><span class="tag ${COR_DO_STATUS[c.status]}">${STATUS[c.status]}</span>${c.motivo ? `<small>${esc(c.motivo)}</small>` : ''}</div>
            <div class="cob-acoes">${acoes}</div>
          </li>`;
        }).join('')}</ul></div>`;
    }).join('');
  }

  return {
    larga: true,
    desenhar() {
      if (estado.empresa?.modoEquipe !== 'compartilhada') {
        return vazio('Coberturas entre lojas estão desligadas', 'Elas existem no modo de equipe compartilhada, que o dono liga em Empresa.');
      }
      if (s.erro) return falhou(s.erro);
      const lista = s.lista;
      return `
        <div><h1>Coberturas</h1>
          <p class="muted">Alguém de outra loja do grupo cobre um turno aqui. As horas contam para a pessoa nas duas lojas.</p></div>
        ${formulario()}
        <section class="card pad stack" aria-labelledby="cLista">
          <h2 id="cLista">De hoje em diante</h2>
          ${lista === undefined ? carregando() : lista.length ? barraDoLote() + porDia(lista) : '<p class="muted">Nenhuma cobertura de hoje em diante.</p>'}
        </section>`;
    },
    ligar() {
      const m = estado.membro;
      if (estado.empresa?.modoEquipe !== 'compartilhada' || !m) return undefined;
      desligar.push(observarCoberturas(org, m, estado.hoje, c => {
        s.lista = c;
        c.forEach(x => { acompanharLoja(x.lojaBase); acompanharLoja(x.lojaDestino); });
        redesenhar();
      }, e => { s.erro = mensagemDeErro(e); redesenhar(); }));
      desligar.push(observarGrupos(org, g => {
        s.grupos = g;
        if (s.form.lojaDestino) acompanharLoja(s.form.lojaDestino);
        redesenhar();
      }, () => undefined));
      return () => desligar.forEach(f => f());
    },
    acoes: {
      campo: el => {
        const k = el.dataset.campo as keyof typeof s.form;
        s.form[k] = (el as HTMLInputElement).value;
        if (k === 'lojaDestino') { s.form.turnoId = ''; s.form.setor = ''; acompanharLoja(s.form.lojaDestino); }
        if (k === 'lojaDestino' || k === 'dia') { s.form.pessoa = ''; void buscarDisponiveis(); }
        if (k !== 'dia') redesenhar();
      },
      pedir: el => { if ((el as HTMLFormElement).reportValidity()) void pedir(); },
      marcar: el => { const id = el.dataset.id ?? ''; if ((el as HTMLInputElement).checked) s.marcadas.add(id); else s.marcadas.delete(id); redesenhar(); },
      'marcar-todas': el => { s.marcadas = new Set((el as HTMLInputElement).checked ? paraResponder().map(c => c.id) : []); redesenhar(); },
      'aprovar-marcadas': aprovarMarcadas,
      aprovar: el => { const c = s.lista?.find(x => x.id === el.dataset.id); if (c) responder(c, true); },
      cancelar: el => { const c = s.lista?.find(x => x.id === el.dataset.id); if (c) cancelar(c); },
      'enviar-aviso': el => { const c = s.lista?.find(x => x.id === el.dataset.id); const l = c && lojaDoEnvio(c); if (c && l) enviarAvisoDeCobertura(org, l, c); },
      recusar: el => { const c = s.lista?.find(x => x.id === el.dataset.id); if (c) responder(c, false); },
    },
  };
}
