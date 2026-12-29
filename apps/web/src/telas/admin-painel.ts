// Painel do admin da plataforma: visão geral, empresas, ficha da empresa (com as ações) e saúde.
// Tudo vem das funções do servidor, só com números agregados, status e dados da empresa e do dono:
// o admin nunca vê nome, CPF, telefone ou escala de funcionário.
import type { AcaoDoAdmin, CodigosDeRecuperacao, EmpresaNaLista, FichaDaEmpresa, SaudeDasFuncoes, StatusEmpresa, VisaoGeralDaPlataforma } from '@escalafacil/tipos';
import { somarDias } from '@escalafacil/motor';
import { estado, redesenhar, type Tela } from '../app/nucleo.js';
import { executarAcao, lerCodigos, lerEmpresas, lerFicha, lerSaude, lerVisaoGeral } from '../dados/admin.js';
import { avisoDosCodigos } from './admin-seguranca.js';
import { mensagemDeErro } from '../dados/erros.js';
import { fb } from '../dados/firebase.js';
import { avisar, confirmar } from '../ui/avisos.js';
import { ICONE, carregando, diaMes, esc, falhou, se, vazio } from '../ui/html.js';

// ---------- peças ----------
export const STATUS: Record<StatusEmpresa, { rotulo: string; cor: string }> = {
  teste: { rotulo: 'Em teste', cor: 'info' },
  ativa: { rotulo: 'Ativa', cor: 'ok' },
  atrasada: { rotulo: 'Atrasada', cor: 'warn' },
  suspensa: { rotulo: 'Suspensa', cor: 'perigo' },
  cancelada: { rotulo: 'Cancelada', cor: 'neutro' },
  isenta: { rotulo: 'Isenta', cor: 'escuro' },
};
const ORDEM: StatusEmpresa[] = ['teste', 'ativa', 'atrasada', 'suspensa', 'cancelada', 'isenta'];
const etiqueta = (s: StatusEmpresa) => `<span class="tag ${STATUS[s].cor}">${STATUS[s].rotulo}</span>`;

const MOEDA = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const reais = (v: number): string => MOEDA.format(v);
/** "2026-12-17" ou ISO completo → "17/12/2026". */
export const data = (iso: string | undefined): string => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
/** Último acesso em palavras: "hoje", "ontem", "há 5 dias", ou a data. */
function acesso(iso: string | undefined): string {
  if (!iso) return 'nunca entrou';
  const dias = Math.floor((Date.parse(`${estado.hoje}T12:00:00-03:00`) - Date.parse(iso)) / 86400e3);
  return dias <= 0 ? 'hoje' : dias === 1 ? 'ontem' : dias < 31 ? `há ${dias} dias` : data(iso);
}
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
/** Legenda do valor: quem não paga mostra o valor da tabela, mas avisa que não é cobrado. */
const legendaDoValor = (s: StatusEmpresa): string =>
  s === 'ativa' || s === 'atrasada' ? 'por mês' : s === 'teste' ? 'após o teste' : 'não cobrado';

/** Carrega uma vez ao abrir; "Atualizar" carrega de novo. */
function carregador<T>(ler: () => Promise<T>) {
  const s = { dados: undefined as T | undefined, erro: '', quando: '' };
  const carregar = async () => {
    s.erro = ''; redesenhar();
    try { s.dados = await ler(); s.quando = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); } catch (e) { s.erro = mensagemDeErro(e); }
    redesenhar();
  };
  return { s, carregar };
}
const atualizado = (quando: string) => quando ? `<div class="row"><span class="muted">Atualizado às ${esc(quando)}</span>
  <button type="button" class="btn" data-acao="recarregar-admin">Atualizar</button></div>` : '';

// ---------- visão geral ----------
export function telaVisaoGeral(): Tela {
  const { s, carregar } = carregador<VisaoGeralDaPlataforma>(lerVisaoGeral);
  let codigos: CodigosDeRecuperacao | undefined;
  return {
    larga: true,
    desenhar() {
      const v = s.dados;
      const topo = `<div class="between"><h1>Visão geral</h1>${atualizado(s.quando)}</div>${avisoDosCodigos(codigos)}`;
      if (s.erro) return topo + falhou(s.erro, 'recarregar-admin');
      if (!v) return topo + carregando('Somando as empresas...');
      if (!v.empresas) return topo + vazio('Nenhuma empresa ainda', 'Cadastre a primeira empresa para ver os números aqui.', '<a class="btn main" href="#/admin/cadastrar">Cadastrar empresa</a>');
      const emTeste = v.porStatus.teste;
      const maior = Math.max(1, ...ORDEM.map(x => v.porStatus[x]));
      return `${topo}
        <div class="tiles" role="status">
          <div class="tile"><p>Empresas</p><b class="num">${v.empresas}</b><small>${plural(v.lojas, 'loja', 'lojas')} no total</small></div>
          <div class="tile"><p>Funcionários ativos</p><b class="num">${v.pessoasAtivas}</b><small>somando todas as lojas</small></div>
          <div class="tile"><p>Receita prevista por mês</p><b class="num">${esc(reais(v.receitaPrevista))}</b><small>empresas ativas e atrasadas</small></div>
          <div class="tile"><p>Receita em teste por mês</p><b class="num">${esc(reais(v.receitaEmTeste))}</b><small>se ${plural(emTeste, 'empresa em teste virar cliente', 'empresas em teste virarem clientes')}</small></div>
        </div>
        ${v.testeVencido ? `<div class="alert" role="status">${v.testeVencido === 1 ? '1 empresa está' : `${v.testeVencido} empresas estão`} com o teste vencido e continua${v.testeVencido === 1 ? '' : 'm'} funcionando. Na ficha, estenda o teste, mude o plano ou suspenda.</div>` : ''}
        <section class="card pad stack" aria-labelledby="porStatus">
          <div class="between"><h2 id="porStatus">Empresas por situação</h2><a class="link" href="#/admin/empresas">Ver todas</a></div>
          <ul class="por-status">${ORDEM.map(x => `<li><a href="#/admin/empresas" data-acao="filtrar-status" data-status="${x}">
            <span class="sit ${STATUS[x].cor}">${STATUS[x].rotulo}</span><span class="meter" aria-hidden="true"><i style="width:${Math.round(v.porStatus[x] / maior * 100)}%"></i></span>
            <b>${v.porStatus[x]}</b></a></li>`).join('')}</ul>
          <p class="muted">Receita pela tabela de preços, com os descontos em vigor. Isentas, suspensas e canceladas não entram na receita.</p>
        </section>`;
    },
    ligar() {
      void carregar();
      lerCodigos().then(c => { codigos = c; redesenhar(); }, () => undefined); // o aviso é só um lembrete
      return undefined;
    },
    acoes: {
      'recarregar-admin': () => carregar(),
      'filtrar-status': el => { filtroDaLista = el.dataset.status as StatusEmpresa; location.hash = '#/admin/empresas'; },
    },
  };
}

// ---------- lista de empresas ----------
/** Filtro escolhido na visão geral, que a lista abre já aplicado. */
let filtroDaLista: StatusEmpresa | '' = '';

export function telaEmpresasAdmin(): Tela {
  const { s, carregar } = carregador(lerEmpresas);
  const f = { busca: '', status: filtroDaLista };
  filtroDaLista = '';
  const normal = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

  function linha(e: EmpresaNaLista): string {
    return `<li><a class="adm-linha" href="#/admin/empresa/${encodeURIComponent(e.org)}">
      <span class="adm-nome"><b>${esc(e.nome)}</b><small>${plural(e.lojas, 'loja', 'lojas')} · ${esc(e.nomePlano)}</small></span>
      <span class="adm-status">${etiqueta(e.status)}${e.testeVencido ? ' <span class="tag warn">Teste vencido</span>' : ''}</span>
      <span class="adm-valor"><b>${esc(reais(e.valor))}</b><small>${legendaDoValor(e.status)}</small></span>
      <span class="adm-data"><small>Entrou em</small>${esc(data(e.entrouEm))}</span>
      <span class="adm-data adm-acesso"><small>Acesso do dono</small><span class="v">${esc(acesso(e.ultimoAcessoDono))}</span></span>
      <span class="lc-seta" aria-hidden="true">${ICONE.seguir}</span>
    </a></li>`;
  }

  return {
    larga: true,
    desenhar() {
      const topo = `<div class="between"><h1>Empresas</h1><div class="row">${atualizado(s.quando)}<a class="btn main so-computador" href="#/admin/cadastrar">Cadastrar empresa</a></div></div>`;
      if (s.erro) return topo + falhou(s.erro, 'recarregar-admin');
      const todas = s.dados?.empresas;
      if (!todas) return topo + carregando('Carregando as empresas...');
      if (!todas.length) return topo + vazio('Nenhuma empresa ainda', 'As empresas cadastradas aparecem aqui.');
      const conta = (x: StatusEmpresa) => todas.filter(e => e.status === x).length;
      const busca = normal(f.busca.trim());
      const lista = todas.filter(e => (!f.status || e.status === f.status) && (!busca || normal(e.nome).includes(busca)));
      return `${topo}
        <div class="stack">
          <label class="field busca">${ICONE.busca}<span class="sr">Buscar empresa</span>
            <input id="buscaEmpresa" data-ao-vivo class="in" type="search" placeholder="Buscar pelo nome" value="${esc(f.busca)}" data-mudar="buscar" autocomplete="off" /></label>
          <div class="filtros" role="group" aria-label="Filtrar por situação">
            <button type="button" class="chip" aria-pressed="${!f.status}" data-acao="status" data-status="">Todas <small>${todas.length}</small></button>
            ${ORDEM.filter(x => conta(x)).map(x => `<button type="button" class="chip" aria-pressed="${f.status === x}" data-acao="status" data-status="${x}">${STATUS[x].rotulo} <small>${conta(x)}</small></button>`).join('')}
          </div>
          ${lista.length ? `<div class="card adm-lista"><div class="adm-linha adm-cab" aria-hidden="true"><span>Empresa</span><span>Situação</span><span>Valor</span><span>Entrou em</span><span>Acesso do dono</span></div>
            <ul aria-label="Empresas">${lista.map(linha).join('')}</ul></div>`
            : `<p class="muted" role="status">Nenhuma empresa ${f.busca ? `com "${esc(f.busca)}" no nome` : ''}${f.status ? ` ${STATUS[f.status].rotulo.toLowerCase()}` : ''}.</p>`}
        </div>`;
    },
    ligar() { void carregar(); return undefined; },
    acoes: {
      'recarregar-admin': () => carregar(),
      buscar: el => { f.busca = (el as HTMLInputElement).value; redesenhar(); },
      status: el => { f.status = (el.dataset.status ?? '') as StatusEmpresa | ''; redesenhar(); },
    },
  };
}

// ---------- ficha da empresa ----------
/** De quais situações cada ação parte (o servidor confere de novo). */
const PODE: Record<AcaoDoAdmin, StatusEmpresa[]> = {
  suspender: ['teste', 'ativa', 'atrasada', 'isenta'],
  reativar: ['atrasada', 'suspensa', 'cancelada'],
  cancelar: ['teste', 'ativa', 'atrasada', 'suspensa', 'isenta'],
  isentar: ['teste', 'ativa', 'atrasada', 'suspensa'],
  desconto: ['teste', 'ativa', 'atrasada', 'suspensa', 'isenta'],
  estenderTeste: ['teste'],
  trocarPlano: ['teste', 'ativa', 'atrasada', 'suspensa', 'isenta'],
  reenviarConvite: ['teste', 'ativa', 'atrasada', 'suspensa', 'cancelada', 'isenta'],
};
const BOTAO: Record<AcaoDoAdmin, string> = {
  reativar: 'Reativar', estenderTeste: 'Estender o teste', desconto: 'Dar desconto', trocarPlano: 'Trocar o plano',
  isentar: 'Isentar', reenviarConvite: 'Reenviar convite do dono', suspender: 'Suspender', cancelar: 'Cancelar empresa',
};

export function telaFichaAdmin(org: string): Tela {
  const { s, carregar } = carregador(() => lerFicha(org));
  let planos: Record<string, string> = {};
  let enviando = false;

  function usoHtml(f: FichaDaEmpresa): string {
    const lojas = Math.max(1, f.lojas);
    return `<section class="card pad stack" aria-labelledby="fUso">
      <h2 id="fUso">Uso nas últimas 8 semanas</h2>
      <div class="scroll"><table class="people adm-uso">
        <thead><tr><th scope="col">Semana</th><th scope="col">Escalas publicadas</th><th scope="col">Bloqueios por lei</th><th scope="col">PDFs enviados</th></tr></thead>
        <tbody>${[...f.uso].reverse().map(u => `<tr>
          <th scope="row">${esc(diaMes(u.semana))} a ${esc(diaMes(somarDias(u.semana, 6)))}</th>
          <td data-rotulo="Publicadas"><span class="uso-pub"><span class="meter" aria-hidden="true"><i style="width:${Math.round(u.publicadas / lojas * 100)}%"></i></span>${u.publicadas} de ${f.lojas}</span></td>
          <td data-rotulo="Bloqueios por lei">${u.bloqueios ? `<span class="tag warn">${u.bloqueios}</span>` : '0'}</td>
          <td data-rotulo="PDFs enviados">${u.pdfsEnviados}</td></tr>`).join('')}</tbody>
      </table></div>
      <p class="muted">Publicadas: lojas com a escala da semana publicada. Bloqueios: problemas que impedem publicar, no resumo de cada semana. PDFs: envios feitos pelo app.</p>
    </section>`;
  }

  function historicoHtml(f: FichaDaEmpresa): string {
    const origem = { admin: 'Admin', asaas: 'Pagamento (Asaas)', sistema: 'Sistema' };
    return `<section class="card pad stack" aria-labelledby="fHist">
      <h2 id="fHist">Histórico da situação</h2>
      ${f.historico.length ? `<ol class="tempo">${f.historico.map(h => `<li>
        <span class="ic ${h.para === 'suspensa' || h.para === 'cancelada' || h.para === 'atrasada' ? 'warn' : h.para === 'teste' ? 'info' : 'ok'}" aria-hidden="true">${ICONE.relogio}</span>
        <div class="txt"><p>${h.de ? `${STATUS[h.de].rotulo} → ` : ''}<b>${STATUS[h.para].rotulo}</b></p>
          <span class="meta"><span class="tag neutro">${origem[h.origem]}</span><span>${esc(h.motivo)}</span></span></div>
        <time>${esc(data(h.quando))}</time></li>`).join('')}</ol>`
      : '<p class="muted">Sem mudanças registradas desde o cadastro.</p>'}
    </section>`;
  }

  function lateralHtml(f: FichaDaEmpresa): string {
    const acoes = (Object.keys(BOTAO) as AcaoDoAdmin[]).filter(a => PODE[a].includes(f.status));
    const perigo = (a: AcaoDoAdmin) => a === 'suspender' || a === 'cancelar';
    return `
      <section class="card pad stack" aria-labelledby="fDono">
        <h2 id="fDono">Dono e contato</h2>
        ${f.dono ? `<div class="line"><b>${esc(f.dono.nome)}</b><div><a class="link" href="mailto:${esc(f.dono.email)}">${esc(f.dono.email)}</a></div>
          <div class="muted">Último acesso: ${esc(acesso(f.ultimoAcessoDono))}</div></div>` : '<p class="muted">Sem dono ativo.</p>'}
      </section>
      <section class="card pad stack adm-lojas" aria-labelledby="fCond">
        <h2 id="fCond">Condições</h2>
        <div class="line between"><span>Plano</span><b>${esc(f.nomePlano)}</b></div>
        ${f.testeAte ? `<div class="line between"><span>Teste até</span><b>${esc(data(f.testeAte))}${f.testeVencido ? ' (vencido)' : ''}</b></div>` : ''}
        <div class="line between"><span>Desconto</span><b>${f.desconto ? `${f.desconto.percentual}% até ${esc(data(f.desconto.ate))}${f.desconto.emVigor ? '' : ' (vencido)'}` : 'nenhum'}</b></div>
        ${f.desconto?.motivo ? `<p class="muted">${esc(f.desconto.motivo)}</p>` : ''}
      </section>
      <section class="card pad stack" aria-labelledby="fAcoes">
        <h2 id="fAcoes">Ações</h2>
        <p class="muted">Cada ação pede o motivo e fica no histórico da empresa.</p>

        <div class="adm-acoes">${acoes.map(a => `<button type="button" class="btn ${se(perigo(a), 'perigo')}" data-acao="acao" data-qual="${a}" ${se(enviando, 'disabled')}>${BOTAO[a]}</button>`).join('')}</div>
      </section>`;
  }

  function lojasHtml(f: FichaDaEmpresa): string {
    return `<section class="card pad stack adm-lojas" aria-labelledby="fLojas">
      <h2 id="fLojas">Lojas</h2>
      ${f.lojasDetalhe.map(l => `<div class="line adm-loja">
        <div><b>${esc(l.nome)}</b><div class="muted">${esc(l.cidade)}/${esc(l.uf)}</div></div>
        <span class="tag neutro">${esc(l.faixa)}</span>
        <span class="adm-valor"><b>${esc(reais(l.valor))}</b></span>
        <span class="tag ${l.status === 'ativa' ? 'ok' : l.status === 'teste' ? 'info' : 'perigo'}">${{ teste: 'Em teste', ativa: 'Funcionando', suspensa: 'Só consulta', cancelada: 'Só consulta' }[l.status]}</span>
      </div>`).join('')}
    </section>`;
  }

  /** Janela da ação: explica o efeito, pede o motivo e, quando precisa, o percentual, a data ou o plano. */
  function abrir(acao: AcaoDoAdmin, f: FichaDaEmpresa): void {
    const amanha = somarDias(estado.hoje, 1);
    const textos: Record<AcaoDoAdmin, [string, string]> = {
      suspender: ['Suspender a empresa?', `As ${plural(f.lojas, 'loja fica', 'lojas ficam')} só para consulta: ninguém monta nem publica escala. Nenhum dado é apagado.`],
      reativar: ['Reativar a empresa?', 'As lojas voltam a funcionar normalmente e a empresa volta para a receita.'],
      cancelar: ['Cancelar a empresa?', 'As lojas ficam só para consulta e a empresa sai da receita. Os dados ficam guardados e dá para reativar depois.'],
      isentar: ['Isentar a empresa da mensalidade?', 'As lojas funcionam normalmente e a empresa não entra na receita prevista.'],
      desconto: ['Dar desconto?', 'O desconto vale sobre a mensalidade de todas as lojas até o dia escolhido.'],
      estenderTeste: ['Estender o teste?', `Hoje o teste vai até ${data(f.testeAte) || 'hoje'}.`],
      trocarPlano: ['Trocar o plano?', `Hoje: ${f.nomePlano}. O valor muda nas próximas cobranças.`],
      reenviarConvite: ['Reenviar o convite do dono?', f.dono?.jaEntrou
        ? `O dono já entrou no sistema. O Firebase manda para ${f.dono.email} um e-mail para criar uma senha nova; você não recebe o link.`
        : `O dono ainda não entrou. O Firebase manda de novo para ${f.dono?.email ?? 'ele'} o e-mail para criar a senha; você não recebe o link. Depois de entrar, ele aceita o convite.`],
    };
    const miolo = acao === 'desconto' ? `<div class="two">
        <label class="field">Desconto (%)<input class="in" name="percentual" type="number" min="1" max="100" step="1" required value="${f.desconto?.percentual ?? 10}" /></label>
        <label class="field">Vale até<input class="in" name="ate" type="date" min="${estado.hoje}" required value="${f.desconto?.ate ?? somarDias(estado.hoje, 90)}" /></label></div>`
      : acao === 'estenderTeste' ? `<label class="field">Novo fim do teste<input class="in" name="ate" type="date" min="${f.testeAte && f.testeAte >= estado.hoje ? somarDias(f.testeAte, 1) : amanha}" max="${somarDias(estado.hoje, 180)}" required value="${somarDias(f.testeAte && f.testeAte > estado.hoje ? f.testeAte : estado.hoje, 15)}" /></label>`
        : acao === 'trocarPlano' ? `<label class="field">Plano novo<select class="in" name="plano" required>${Object.entries(planos).filter(([id]) => id !== f.plano)
          .map(([id, nome]) => `<option value="${esc(id)}">${esc(nome)}</option>`).join('')}</select></label>` : '';
    const [titulo, texto] = textos[acao];
    confirmar({
      titulo, texto, miolo,
      campo: { rotulo: 'Motivo', dica: 'Fica no histórico da empresa e o dono vê no Histórico dele.', max: 500 },
      acoes: [{
        rotulo: BOTAO[acao], espera: 'Aguarde...',
        executar: async (motivo, d) => {
          enviando = true; redesenhar();
          try {
            const extra = {
              ...(d.get('percentual') ? { percentual: Number(d.get('percentual')) } : {}),
              ...(d.get('ate') ? { ate: String(d.get('ate')) } : {}),
              ...(d.get('plano') ? { plano: String(d.get('plano')) } : {}),
            };
            const r = await executarAcao(org, acao, motivo, extra);
            s.dados = r.ficha;
            avisar(r.enviadoPara ? `E-mail enviado para ${r.enviadoPara}.` : 'Feito. A mudança está no histórico.');
          } catch (e) { avisar(mensagemDeErro(e)); }
          enviando = false; redesenhar();
        },
      }],
    });
  }

  return {
    larga: true,
    desenhar() {
      const voltar = '<a class="link voltar" href="#/admin/empresas">← Empresas</a>';
      if (s.erro) return voltar + falhou(s.erro, 'recarregar-admin');
      const f = s.dados;
      if (!f) return voltar + carregando('Carregando a empresa...');
      return `${voltar}
        <div class="between">
          <div><h1>${esc(f.nome)}</h1>
            <p class="muted">${f.cnpjRaiz ? `CNPJ (raiz) ${esc(f.cnpjRaiz)} · ` : ''}Entrou em ${esc(data(f.entrouEm))} · ${f.modoEquipe === 'compartilhada' ? 'equipe compartilhada' : 'equipes independentes'}</p></div>
          ${etiqueta(f.status)}
        </div>
        <div class="tiles" role="status">
          <div class="tile"><p>Mensalidade <span class="muted">(${legendaDoValor(f.status)})</span></p><b class="num">${esc(reais(f.valor))}</b><small>${esc(f.nomePlano)}${f.desconto?.emVigor ? ` · ${f.desconto.percentual}% de desconto` : ''}</small></div>
          <div class="tile"><p>Lojas</p><b class="num">${f.lojas}</b><small>${esc(f.lojasDetalhe.filter(l => l.status === 'suspensa' || l.status === 'cancelada').length ? 'só para consulta' : 'funcionando')}</small></div>
          <div class="tile ${se(!f.ultimoAcessoDono, 'warn')}"><p>Último acesso do dono</p><b class="num">${esc(acesso(f.ultimoAcessoDono))}</b></div>
        </div>
        <div class="empresa-grade">
          <div class="stack">${lojasHtml(f)}${usoHtml(f)}${historicoHtml(f)}</div>
          <aside class="stack">${lateralHtml(f)}</aside>
        </div>`;
    },
    ligar() {
      void carregar();
      lerEmpresas().then(r => { planos = r.planos; }, () => undefined);
      return undefined;
    },
    acoes: {
      'recarregar-admin': () => carregar(),
      acao: el => { if (s.dados) abrir(el.dataset.qual as AcaoDoAdmin, s.dados); },
    },
  };
}

// ---------- saúde ----------
export function telaSaude(): Tela {
  const { s, carregar } = carregador<SaudeDasFuncoes>(lerSaude);
  return {
    larga: true,
    desenhar() {
      const topo = `<div class="between"><h1>Saúde do sistema</h1>${atualizado(s.quando)}</div>`;
      if (s.erro) return topo + falhou(s.erro, 'recarregar-admin');
      const h = s.dados;
      if (!h) return topo + carregando('Lendo os registros de erro...');
      if (!h.disponivel) return topo + vazio('Registros de erro indisponíveis', h.mensagem ?? 'Tente de novo em instantes.');
      const soma = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);
      const dia = soma(h.ultimas24h);
      const semana = soma(h.ultimos7dias);
      const nomes = Object.keys(h.ultimos7dias).sort((a, b) => (h.ultimos7dias[b] ?? 0) - (h.ultimos7dias[a] ?? 0));
      const projeto = fb().auth.app.options.projectId ?? '';
      return `${topo}
        <div class="tiles" role="status">
          <div class="tile ${se(dia, 'warn')}"><p>Erros nas últimas 24 horas</p><b class="num">${dia}</b></div>
          <div class="tile ${se(semana, 'warn')}"><p>Erros nos últimos 7 dias</p><b class="num">${semana}</b></div>
        </div>
        <section class="card pad stack" aria-labelledby="sFuncoes">
          <h2 id="sFuncoes">Por função</h2>
          ${nomes.length ? `<div class="scroll"><table class="people">
            <thead><tr><th scope="col">Função</th><th scope="col">24 horas</th><th scope="col">7 dias</th></tr></thead>
            <tbody>${nomes.map(n => `<tr><th scope="row"><code>${esc(n)}</code></th><td data-rotulo="24 horas">${h.ultimas24h[n] ?? 0}</td><td data-rotulo="7 dias">${h.ultimos7dias[n] ?? 0}</td></tr>`).join('')}</tbody>
          </table></div>` : `<p class="lc-ok">${ICONE.ok}Nenhuma função registrou erro nos últimos 7 dias.</p>`}
          ${projeto ? `<a class="link" href="https://console.cloud.google.com/errors?project=${encodeURIComponent(projeto)}" target="_blank" rel="noopener">Ver os detalhes no Google Cloud</a>` : ''}
        </section>`;
    },
    ligar() { void carregar(); return undefined; },
    acoes: { 'recarregar-admin': () => carregar() },
  };
}
