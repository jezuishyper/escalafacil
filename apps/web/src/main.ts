// Entrada do app: conecta ao Firebase, acompanha a sessão e leva cada rota à sua tela.
import './estilo.css';
import type { Unsubscribe } from 'firebase/firestore';
import { minhasEmpresas, observarEmpresa, observarMeuAcesso } from './dados/empresas.js';
import { conferirGuardadas } from './dados/escala.js';
import { conectar } from './dados/firebase.js';
import { lojasVisiveis } from './dados/lojas.js';
import { observarSessao, sair } from './dados/sessao.js';
import { abrirTela, baixarDepois } from './app/abrir-tela.js';
import { itensDoMenu, moldura, precisaDuasEtapas, rotaDoAdmin } from './app/moldura.js';
import { acaoGlobal, definirMoldura, estado, hojeEmSaoPaulo, ir, lerRota, ligarEventos, mostrar, redesenhar, type Tela } from './app/nucleo.js';
import { avisar, fecharJanela, janelaAberta } from './ui/avisos.js';
import { telaEntrar } from './telas/entrar.js';
import { telaEscala } from './telas/escala.js';
import { telaCarregando, telaConvites, telaEmpresas, telaErroGeral, telaLojas, telaSemEmpresa } from './telas/inicio.js';
import { telaPainel } from './telas/painel-dono.js';

/**
 * Entrada, Escala e Painel vêm com o app; as outras telas o navegador baixa quando a pessoa abre (ou logo depois da
 * primeira tela, para abrirem também se a internet cair). As do admin, só para o admin.
 */
const TELAS = {
  equipe: () => import('./telas/equipe.js'),
  loja: () => import('./telas/loja.js'),
  coberturas: () => import('./telas/coberturas.js'),
  empresa: () => import('./telas/empresa.js'),
  historico: () => import('./telas/historico.js'),
};
const ADMIN = {
  painel: () => import('./telas/admin-painel.js'),
  cadastrar: () => import('./telas/admin.js'),
  seguranca: () => import('./telas/admin-seguranca.js'),
  duasEtapas: () => import('./telas/admin-duas-etapas.js'),
};

let desligarEmpresa: Unsubscribe[] = [];

function fecharEmpresa(): void {
  desligarEmpresa.forEach(f => f());
  desligarEmpresa = [];
  Object.assign(estado, { org: '', empresa: null, membro: null, lojas: undefined });
}

async function abrirEmpresa(org: string): Promise<boolean> {
  fecharEmpresa();
  const v = estado.vinculos?.find(x => x.org === org);
  if (!v || !estado.usuario) return false;
  Object.assign(estado, { org, empresa: v.empresa, membro: v.membro });
  estado.lojas = await lojasVisiveis(org, v.membro).catch(() => []);
  const uid = estado.usuario.uid;
  desligarEmpresa.push(observarMeuAcesso(org, uid, async m => {
    if (!m?.ativo) {
      // Desativado pelo dono: perde o acesso na hora.
      estado.vinculos = estado.vinculos?.filter(x => x.org !== org);
      fecharEmpresa();
      avisar('Seu acesso a esta empresa foi desligado.');
      ir({ tela: '' });
      void rotear();
      return;
    }
    const lojasMudaram = JSON.stringify(m.lojas) !== JSON.stringify(estado.membro?.lojas) || m.papel !== estado.membro?.papel;
    estado.membro = m;
    if (lojasMudaram) estado.lojas = await lojasVisiveis(org, m).catch(() => []);
    void rotear();
  }));
  desligarEmpresa.push(observarEmpresa(org, e => { estado.empresa = e; redesenhar(); }));
  return true;
}

/** Tela inicial de cada papel. */
function inicial(): string {
  const p = estado.membro?.papel;
  return p === 'dono' || p === 'supervisor' ? 'painel' : 'escala';
}

let ultimaChave = '';
async function rotear(): Promise<void> {
  estado.hoje = hojeEmSaoPaulo();
  if (estado.usuario === undefined) { mostrar(telaCarregando()); return; }
  if (!estado.usuario) { ultimaChave = ''; mostrar(telaEntrar()); return; }
  const r = lerRota();
  if (r.tela === 'admin') { rotearAdmin(); return; }
  const vinculos = estado.vinculos ?? [];
  // Convite pendente: a pessoa aceita ou recusa antes de escolher a empresa (o acesso só vale depois de aceitar).
  if (estado.convites?.length && !estado.convitesDepois && !r.org) { ultimaChave = ''; mostrar(telaConvites()); return; }
  // O admin da plataforma normalmente não é membro de empresa nenhuma: vai direto para o painel dele.
  if (!vinculos.length) { if (estado.usuario.admin) { ir({ tela: 'admin' }); return; } ultimaChave = ''; mostrar(telaSemEmpresa()); return; }
  if (!r.org) {
    const unica = vinculos[0];
    if (vinculos.length === 1 && unica && r.tela !== 'empresas') { ir({ org: unica.org, tela: 'inicio' }); return; }
    ultimaChave = ''; fecharEmpresa(); mostrar(telaEmpresas()); return;
  }
  if (r.org !== estado.org) {
    mostrar(telaCarregando('Abrindo a empresa...'));
    if (!await abrirEmpresa(r.org)) { ir({ tela: '' }); return; }
  }
  const lojas = estado.lojas ?? [];
  const permitidas = itensDoMenu();
  const tela = !r.tela || r.tela === 'inicio' ? inicial() : r.tela;
  const item = permitidas.find(i => i.tela === tela);
  if (!item) { ir({ org: r.org, tela: inicial() }); return; }
  if (item.daLoja && !lojas.some(l => l.id === r.loja)) {
    if (r.loja) avisar('Você não tem acesso a essa loja.');
    const unica = lojas[0];
    if (lojas.length === 1 && unica) { ir({ org: r.org, loja: unica.id, tela }); return; }
    ultimaChave = `${r.org}/lojas`; mostrar(telaLojas()); return;
  }
  // Mesma tela com os mesmos dados: só redesenha (ex.: o próprio acesso mudou um detalhe).
  const chave = `${r.org}/${r.loja}/${tela}/${r.semana}`;
  if (chave === ultimaChave) { redesenhar(); return; }
  ultimaChave = chave;
  const fabricas: Record<string, () => Promise<Tela>> = {
    equipe: () => TELAS.equipe().then(m => m.telaEquipe(r.loja)),
    loja: () => TELAS.loja().then(m => m.telaLoja(r.loja)),
    empresa: () => TELAS.empresa().then(m => m.telaEmpresa()),
    historico: () => TELAS.historico().then(m => m.telaHistorico()),
    coberturas: () => TELAS.coberturas().then(m => m.telaCoberturas()),
  };
  const baixar = fabricas[tela];
  if (baixar) await abrir(chave, baixar);
  else mostrar(tela === 'painel' ? telaPainel() : tela === 'escala' ? telaEscala(r.loja, r.semana) : telaLojas());
  baixarAsOutras();
}

const abrir = (chave: string, baixar: () => Promise<Tela>): Promise<void> => abrirTela({
  baixar, valeAinda: () => ultimaChave === chave, abrir: mostrar, esperando: () => mostrar(telaCarregando()),
  // Sem internet, ou o app foi atualizado com esta aba aberta e o arquivo antigo não existe mais.
  falhou: () => { ultimaChave = ''; mostrar(telaErroGeral('Não deu para abrir esta tela. Confira a internet e recarregue a página: o sistema pode ter sido atualizado.')); },
});

let baixou = false;
/** Uma vez, com o navegador parado: as telas do menu desta pessoa. */
function baixarAsOutras(): void {
  if (baixou) return;
  baixou = true;
  const doMenu = itensDoMenu().map(i => i.tela);
  void baixarDepois(Object.entries(TELAS).filter(([t]) => doMenu.includes(t)).map(([, f]) => f), () => new Promise(ok => { setTimeout(ok, 1500); }));
}

/** Área do admin da plataforma (#/admin/...): só com a verificação em duas etapas. */
function rotearAdmin(): void {
  if (!estado.usuario?.admin) { ir({ tela: '' }); return; }
  const { parte, id } = rotaDoAdmin();
  const chave = `admin/${parte}/${id}/${precisaDuasEtapas()}`;
  if (chave === ultimaChave) { redesenhar(); return; }
  ultimaChave = chave;
  fecharEmpresa();
  if (precisaDuasEtapas()) { void abrir(chave, () => ADMIN.duasEtapas().then(m => m.telaDuasEtapas())); return; }
  const telas: Record<string, () => Promise<Tela>> = {
    '': () => ADMIN.painel().then(m => m.telaVisaoGeral()),
    empresas: () => ADMIN.painel().then(m => m.telaEmpresasAdmin()),
    empresa: () => ADMIN.painel().then(m => m.telaFichaAdmin(id)),
    saude: () => ADMIN.painel().then(m => m.telaSaude()),
    cadastrar: () => ADMIN.cadastrar().then(m => m.telaAdmin()),
    seguranca: () => ADMIN.seguranca().then(m => m.telaSeguranca()),
  };
  void abrir(chave, telas[parte] ?? (() => ADMIN.painel().then(m => m.telaVisaoGeral())));
}

async function iniciar(): Promise<void> {
  ligarEventos();
  definirMoldura(moldura);
  acaoGlobal('sair', async () => { fecharEmpresa(); await sair(); ir({ tela: '' }); });
  acaoGlobal('recarregar', () => location.reload());
  acaoGlobal('trocar-loja', el => { const r = lerRota(); ir({ ...r, loja: (el as HTMLSelectElement).value }); });
  // Menus do topo (conta e "Mais"): fecham com um toque fora ou com Esc.
  const fecharMenus = (fora?: Node | null) => document.querySelectorAll<HTMLDetailsElement>('.top details[open]')
    .forEach(d => { if (!fora || !d.contains(fora)) d.open = false; });
  document.addEventListener('click', ev => fecharMenus(ev.target as Node | null));
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape') fecharMenus(); });
  mostrar(telaCarregando());
  try {
    await conectar();
  } catch {
    mostrar(telaErroGeral('Não foi possível conectar. Confira a internet e tente de novo.'));
    return;
  }
  // Mudou de tela (ex.: botão Voltar do celular): a janela aberta era da tela anterior.
  window.addEventListener('hashchange', () => { if (janelaAberta()) fecharJanela(); void rotear(); });
  observarSessao(async u => {
    fecharEmpresa();
    estado.usuario = u;
    estado.vinculos = undefined;
    ultimaChave = '';
    if (u) {
      mostrar(telaCarregando('Entrando...'));
      try {
        const { vinculos, convites } = await minhasEmpresas(u.uid);
        estado.vinculos = vinculos;
        estado.convites = convites;
        estado.convitesDepois = false;
      } catch { mostrar(telaErroGeral('Não foi possível carregar suas empresas.')); return; }
    }
    await rotear();
    if (u) conferir();
  });
  // Mudanças feitas sem internet: quando a conexão volta, confere o que entrou e o que não entrou.
  window.addEventListener('online', conferir);
}

function conferir(): void {
  conferirGuardadas().then(lista => {
    if (lista.length) avisar(lista.length === 1 ? 'Uma mudança sua na escala não entrou: outra pessoa mudou antes. Ela ficou guardada: abra a semana para ver e refazer.' : `${lista.length} mudanças suas na escala não entraram. Elas ficaram guardadas: abra a semana para ver e refazer.`);
  }, () => undefined);
}

void iniciar();
