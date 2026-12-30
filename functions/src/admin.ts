// Painel do admin da plataforma: visão geral, lista e ficha das empresas, ações e saúde.
// Só números agregados, status e dados da empresa e do dono. Nunca nome, CPF, telefone ou escala de
// funcionário: as contagens usam count() e as leituras de uso pedem só os campos de data e número
// (select), então esses dados nem saem do banco.
import type { UserRecord } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { inicioDaSemana, semanaVizinha, somarDias } from '@escalafacil/motor';
import type {
  AcaoDoAdmin, Assinatura, Carimbo, Empresa, EmpresaNaLista, FichaDaEmpresa, Loja, Membro, SaudeDasFuncoes, StatusEmpresa,
  VisaoGeralDaPlataforma,
} from '@escalafacil/tipos';
import { alterarAssinatura, lerAssinaturaDe, NOME_DO_STATUS, STATUS_EMPRESA, type Mudanca } from './assinaturas.js';
import { registrar } from './auditoria.js';
import { erro, exigirAdmin, exigirData, exigirTexto, hojeNoFuso, type Contexto } from './comum.js';
import { descontoEmVigor, faixaDe, nomeDoPlano, pagante, PRECOS, valorDaEmpresa, valorDaLoja } from './precos.js';

type LojaLida = { id: string; dados: Loja; pessoas: number };
type EmpresaLida = { org: string; empresa: Empresa; assinatura: Assinatura; lojas: LojaLida[]; dono?: Membro };

const iso = (c: Carimbo | undefined): string => (c?.toDate ? c.toDate().toISOString() : '');

async function lerEmpresa(db: Firestore, org: string): Promise<EmpresaLida | undefined> {
  const [empresaSnap, assSnap, lojasSnap, donos] = await Promise.all([
    db.doc(`orgs/${org}`).get(),
    db.doc(`assinaturas/${org}`).get(),
    db.collection(`orgs/${org}/lojas`).get(),
    db.collection(`orgs/${org}/members`).where('papel', '==', 'dono').limit(20).get(),
  ]);
  if (!empresaSnap.exists) return undefined;
  const empresa = empresaSnap.data() as Empresa;
  const lojas = await Promise.all(lojasSnap.docs.map(async d => {
    // Só a quantidade de pessoas ativas: nenhum documento de colaborador é lido.
    const n = await d.ref.collection('colaboradores').where('ativo', '==', true).count().get();
    return { id: d.id, dados: d.data() as Loja, pessoas: n.data().count };
  }));
  // O dono ativo; sem ele, o dono que ainda não aceitou o convite do cadastro.
  const todosDonos = donos.docs.map(d => d.data() as Membro);
  const dono = todosDonos.find(m => m.ativo) ?? todosDonos.find(m => m.convitePendente);
  return { org, empresa, assinatura: lerAssinaturaDe(assSnap, empresa, lojas.map(l => l.dados)), lojas, ...(dono ? { dono } : {}) };
}

async function lerTodas(db: Firestore): Promise<EmpresaLida[]> {
  const orgs = await db.collection('orgs').select().get();
  const todas = await Promise.all(orgs.docs.map(d => lerEmpresa(db, d.id)));
  return todas.filter((e): e is EmpresaLida => !!e);
}

const valorDe = (e: EmpresaLida, hoje: string): number =>
  valorDaEmpresa(e.assinatura.plano, e.lojas.map(l => l.pessoas), e.assinatura.desconto, hoje);

/**
 * Último acesso da conta (ISO), ou undefined se ela nunca entrou. A data do login igual à da criação
 * não conta: é a conta recém-criada (o emulador de Auth marca assim).
 */
export function ultimoAcesso(u: UserRecord): string | undefined {
  const { lastRefreshTime, lastSignInTime, creationTime } = u.metadata;
  const t = lastRefreshTime ?? (lastSignInTime && lastSignInTime !== creationTime ? lastSignInTime : undefined);
  return t ? new Date(t).toISOString() : undefined;
}

/** Último acesso de cada dono (Firebase Auth), de 100 em 100. */
async function ultimosAcessos(ctx: Contexto, uids: string[]): Promise<Map<string, string>> {
  const mapa = new Map<string, string>();
  for (let i = 0; i < uids.length; i += 100) {
    const r = await ctx.auth.getUsers(uids.slice(i, i + 100).map(uid => ({ uid })));
    r.users.forEach(u => { const t = ultimoAcesso(u); if (t) mapa.set(u.uid, t); });
  }
  return mapa;
}

/**
 * Em teste com o "teste até" no passado. O fim do teste não suspende nada sozinho (achado 3.4): o cliente
 * piloto fica em teste de propósito. O painel só destaca, para o admin estender, cobrar ou suspender.
 */
const testeVencido = (a: EmpresaLida['assinatura'], hoje: string): boolean => a.status === 'teste' && !!a.testeAte && a.testeAte < hoje;

function naLista(e: EmpresaLida, hoje: string, acessos: Map<string, string>): EmpresaNaLista {
  const acesso = e.dono ? acessos.get(e.dono.uid) : undefined;
  return {
    org: e.org, nome: e.empresa.nome, status: e.assinatura.status, plano: e.assinatura.plano, nomePlano: nomeDoPlano(e.assinatura.plano),
    lojas: e.lojas.length, valor: valorDe(e, hoje), entrouEm: iso(e.assinatura.entrouEm),
    ...(acesso ? { ultimoAcessoDono: acesso } : {}),
    ...(testeVencido(e.assinatura, hoje) ? { testeVencido: true } : {}),
  };
}

export async function visaoGeral(ctx: Contexto): Promise<VisaoGeralDaPlataforma> {
  exigirAdmin(ctx);
  const hoje = hojeNoFuso(ctx.agora);
  const todas = await lerTodas(ctx.db);
  const porStatus = Object.fromEntries(STATUS_EMPRESA.map(s => [s, 0])) as Record<StatusEmpresa, number>;
  todas.forEach(e => { porStatus[e.assinatura.status] += 1; });
  const soma = (f: (e: EmpresaLida) => boolean) => Math.round(todas.filter(f).reduce((t, e) => t + valorDe(e, hoje), 0) * 100) / 100;
  return {
    empresas: todas.length,
    lojas: todas.reduce((t, e) => t + e.lojas.length, 0),
    pessoasAtivas: todas.reduce((t, e) => t + e.lojas.reduce((u, l) => u + l.pessoas, 0), 0),
    porStatus,
    receitaPrevista: soma(e => pagante(e.assinatura.status)),
    receitaEmTeste: soma(e => e.assinatura.status === 'teste'),
    testeVencido: todas.filter(e => testeVencido(e.assinatura, hoje)).length,
  };
}

export async function listarEmpresas(ctx: Contexto): Promise<{ empresas: EmpresaNaLista[]; planos: Record<string, string> }> {
  exigirAdmin(ctx);
  const hoje = hojeNoFuso(ctx.agora);
  const todas = await lerTodas(ctx.db);
  const acessos = await ultimosAcessos(ctx, todas.flatMap(e => (e.dono ? [e.dono.uid] : [])));
  const empresas = todas.map(e => naLista(e, hoje, acessos)).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return { empresas, planos: Object.fromEntries(Object.entries(PRECOS.planos).map(([id, p]) => [id, p.nome])) };
}

/** Últimas 8 semanas: lojas com a semana publicada, bloqueios por lei (resumos) e PDFs enviados pelo app. */
async function usoDaEmpresa(db: Firestore, e: EmpresaLida, hoje: string): Promise<FichaDaEmpresa['uso']> {
  const atual = inicioDaSemana(hoje);
  const semanas = Array.from({ length: 8 }, (_, i) => semanaVizinha(atual, i - 7));
  const primeira = semanas[0] ?? atual;
  const uso = new Map(semanas.map(s => [s, { semana: s, publicadas: 0, bloqueios: 0, pdfsEnviados: 0 }]));
  const desde = new Date(`${primeira}T03:00:00Z`); // meia-noite de São Paulo
  await Promise.all(e.lojas.map(async l => {
    const loja = db.doc(`orgs/${e.org}/lojas/${l.id}`);
    const [pubs, resumos, envios] = await Promise.all([
      loja.collection('publicacoes').where('semana', '>=', primeira).select('semana').get(),
      loja.collection('resumos').where('semana', '>=', primeira).select('semana', 'bloqueios').get(),
      loja.collection('envios').where('quando', '>=', desde).select('quando').get(),
    ]);
    // Publicação de quando a semana começava na segunda conta na semana de agora que tem essa data.
    new Set(pubs.docs.map(d => inicioDaSemana(d.get('semana') as string))).forEach(s => { const u = uso.get(s); if (u) u.publicadas += 1; });
    resumos.docs.forEach(d => { const u = uso.get(d.get('semana') as string); if (u) u.bloqueios += Number(d.get('bloqueios') ?? 0); });
    envios.docs.forEach(d => {
      const quando = (d.get('quando') as Carimbo | undefined)?.toDate?.();
      const u = quando ? uso.get(inicioDaSemana(hojeNoFuso(quando))) : undefined;
      if (u) u.pdfsEnviados += 1;
    });
  }));
  return semanas.map(s => uso.get(s) ?? { semana: s, publicadas: 0, bloqueios: 0, pdfsEnviados: 0 });
}

export async function fichaDaEmpresa(ctx: Contexto, dados: { org?: unknown }): Promise<FichaDaEmpresa> {
  exigirAdmin(ctx);
  const org = exigirTexto(dados.org, 'a empresa', 60);
  const e = await lerEmpresa(ctx.db, org);
  if (!e) throw erro('not-found', 'Empresa não encontrada.');
  const hoje = hojeNoFuso(ctx.agora);
  const acessos = await ultimosAcessos(ctx, e.dono ? [e.dono.uid] : []);
  const a = e.assinatura;
  return {
    ...naLista(e, hoje, acessos),
    cnpjRaiz: e.empresa.cnpjRaiz ?? '',
    modoEquipe: e.empresa.modoEquipe,
    ...(a.testeAte ? { testeAte: a.testeAte } : {}),
    ...(a.desconto ? { desconto: { ...a.desconto, emVigor: descontoEmVigor(a.desconto, hoje) } } : {}),
    ...(e.dono ? { dono: { nome: e.dono.nome, email: e.dono.email, jaEntrou: acessos.has(e.dono.uid) } } : {}),
    lojasDetalhe: e.lojas.map(l => ({
      id: l.id, nome: l.dados.nome, cidade: l.dados.cidade, uf: l.dados.uf, status: l.dados.assinatura.status,
      faixa: faixaDe(l.pessoas), valor: valorDaLoja(a.plano, l.pessoas),
    })).sort((x, y) => x.nome.localeCompare(y.nome, 'pt-BR')),
    historico: a.historico.map(h => ({ de: h.de, para: h.para, quando: iso(h.quando), origem: h.origem, motivo: h.motivo })).reverse(),
    uso: await usoDaEmpresa(ctx.db, e, hoje),
  };
}

// ---------- ações ----------
const ACOES: AcaoDoAdmin[] = ['suspender', 'reativar', 'cancelar', 'isentar', 'desconto', 'estenderTeste', 'trocarPlano', 'reenviarConvite'];

/** De quais status cada ação parte. Mudar para o mesmo status é recusado. */
const PODE: Partial<Record<AcaoDoAdmin, StatusEmpresa[]>> = {
  suspender: ['teste', 'ativa', 'atrasada', 'isenta'],
  reativar: ['atrasada', 'suspensa', 'cancelada'],
  cancelar: ['teste', 'ativa', 'atrasada', 'suspensa', 'isenta'],
  isentar: ['teste', 'ativa', 'atrasada', 'suspensa'],
  desconto: ['teste', 'ativa', 'atrasada', 'suspensa', 'isenta'],
  estenderTeste: ['teste'],
  trocarPlano: ['teste', 'ativa', 'atrasada', 'suspensa', 'isenta'],
};

const recusar = (acao: string, status: StatusEmpresa) =>
  erro('failed-precondition', `Não dá para ${acao} uma empresa ${NOME_DO_STATUS[status]}.`);

/** Decide a mudança da ação sobre a assinatura atual (ou recusa). */
export function decidirAcao(acao: AcaoDoAdmin, a: Assinatura, d: Record<string, unknown>, hoje: string): Mudanca {
  const exigirStatus = (verbo: string) => { if (!PODE[acao]?.includes(a.status)) throw recusar(verbo, a.status); };
  switch (acao) {
    case 'suspender': exigirStatus('suspender'); return { status: 'suspensa', oQue: 'suspendeu a empresa (as lojas ficam só para consulta)' };
    case 'reativar': exigirStatus('reativar'); return { status: 'ativa', oQue: 'reativou a empresa' };
    case 'cancelar': exigirStatus('cancelar'); return { status: 'cancelada', oQue: 'cancelou a empresa (os dados ficam guardados)' };
    case 'isentar': exigirStatus('isentar'); return { status: 'isenta', oQue: 'isentou a empresa da mensalidade' };
    case 'desconto': {
      exigirStatus('dar desconto a');
      const percentual = Number(d.percentual);
      if (!Number.isInteger(percentual) || percentual < 1 || percentual > 100) throw erro('invalid-argument', 'O desconto vai de 1% a 100%, em número inteiro.');
      const ate = exigirData(d.ate, 'O prazo do desconto');
      if (ate < hoje) throw erro('invalid-argument', 'O prazo do desconto precisa ser hoje ou depois.');
      if (ate > somarDias(hoje, 3 * 366)) throw erro('invalid-argument', 'O prazo do desconto vai até 3 anos.');
      return { campos: { desconto: { percentual, ate, motivo: String(d.motivo ?? '') } }, oQue: `deu desconto de ${percentual}% até ${ate}`, detalhes: { percentual, ate } };
    }
    case 'estenderTeste': {
      exigirStatus('estender o teste de');
      const ate = exigirData(d.ate, 'O fim do teste');
      if (ate <= (a.testeAte && a.testeAte > hoje ? a.testeAte : hoje)) throw erro('invalid-argument', 'O novo fim do teste precisa ser depois do atual.');
      if (ate > somarDias(hoje, 180)) throw erro('invalid-argument', 'O teste vai no máximo até 180 dias a partir de hoje.');
      return { campos: { testeAte: ate }, oQue: `estendeu o teste até ${ate}`, detalhes: { antes: a.testeAte ?? null, ate } };
    }
    case 'trocarPlano': {
      exigirStatus('trocar o plano de');
      const plano = String(d.plano ?? '');
      if (!PRECOS.planos[plano]) throw erro('invalid-argument', 'Plano não encontrado na tabela de preços.');
      if (plano === a.plano) throw erro('failed-precondition', 'A empresa já está nesse plano.');
      return { campos: { plano }, oQue: `trocou o plano para ${nomeDoPlano(plano)}`, detalhes: { antes: a.plano, plano } };
    }
    default: throw erro('invalid-argument', 'Ação inválida.');
  }
}

/**
 * Executa uma ação do admin na empresa. Toda ação pede motivo e vai para a auditoria da empresa
 * (o dono vê no Histórico como "EscalaFácil"). Devolve a ficha atualizada.
 */
export async function acaoDoAdmin(ctx: Contexto, dados: Record<string, unknown>): Promise<{ ficha: FichaDaEmpresa; link?: string; enviadoPara?: string }> {
  const admin = exigirAdmin(ctx);
  const org = exigirTexto(dados.org, 'a empresa', 60);
  const acao = dados.acao as AcaoDoAdmin;
  if (!ACOES.includes(acao)) throw erro('invalid-argument', 'Ação inválida.');
  const motivo = exigirTexto(dados.motivo, 'o motivo', 500);
  if (motivo.length < 5) throw erro('invalid-argument', 'Escreva o motivo com pelo menos 5 letras.');
  if (acao === 'reenviarConvite') {
    const r = await reenviarConvite(ctx, org, admin, motivo);
    return { ficha: await fichaDaEmpresa(ctx, { org }), ...r };
  }
  const hoje = hojeNoFuso(ctx.agora);
  await alterarAssinatura(ctx.db, org, { quem: admin, origem: 'admin', motivo, agora: ctx.agora }, a => decidirAcao(acao, a, { ...dados, motivo }, hoje));
  return { ficha: await fichaDaEmpresa(ctx, { org }) };
}

/**
 * Convite do dono de novo: o próprio Firebase manda para a caixa do dono o e-mail de criar (ou trocar)
 * a senha. O admin nunca recebe o link: quem tivesse o link escolheria a senha do dono (achado 3.1).
 */
async function reenviarConvite(ctx: Contexto, org: string, admin: string, motivo: string): Promise<{ enviadoPara: string }> {
  const e = await lerEmpresa(ctx.db, org);
  if (!e) throw erro('not-found', 'Empresa não encontrada.');
  if (!e.dono) throw erro('failed-precondition', 'A empresa não tem dono.');
  const conta = await ctx.auth.getUser(e.dono.uid);
  const jaEntrou = !!ultimoAcesso(conta);
  if (!ctx.correio) throw erro('unavailable', 'O envio de e-mail não está disponível agora.');
  await ctx.correio.linkDeSenha(e.dono.email);
  const resultado = { enviadoPara: e.dono.email };
  const lote = ctx.db.batch();
  registrar(ctx.db, lote, org, {
    quem: admin, oQue: jaEntrou ? 'mandou ao dono o e-mail para trocar a senha' : 'mandou ao dono, de novo, o e-mail para criar a senha',
    detalhes: { motivo, origem: 'admin', plataforma: true, dono: e.dono.email },
  });
  await lote.commit();
  return resultado;
}

// ---------- saúde ----------
export async function saudeDasFuncoes(ctx: Contexto): Promise<SaudeDasFuncoes> {
  exigirAdmin(ctx);
  if (!ctx.saude) return { disponivel: false, mensagem: 'No emulador não há registro de erros das funções.', ultimas24h: {}, ultimos7dias: {} };
  const fim = ctx.agora;
  try {
    const [dia, semana] = await Promise.all([
      ctx.saude.errosPorFuncao(new Date(fim.getTime() - 86400e3), fim),
      ctx.saude.errosPorFuncao(new Date(fim.getTime() - 7 * 86400e3), fim),
    ]);
    return { disponivel: true, ultimas24h: dia, ultimos7dias: semana };
  } catch {
    return { disponivel: false, mensagem: 'O Cloud Monitoring não respondeu. Tente de novo em instantes.', ultimas24h: {}, ultimos7dias: {} };
  }
}
