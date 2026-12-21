// Caixa Pessoas e acessos: convidar e alterar acesso. Papéis e lojas só o servidor grava.
import type { Empresa, Membro, Papel } from '@escalafacil/tipos';
import { empresaGravavel } from './assinaturas.js';
import { registrar } from './auditoria.js';
import { contaPorEmail, convitePendente, erro, exigirEmail, exigirLogin, exigirPapel, exigirTexto, hojeNoFuso, type Contexto } from './comum.js';

const PAPEIS: Papel[] = ['dono', 'supervisor', 'gerente', 'leitura'];

function validarPapel(v: unknown): Papel {
  if (!PAPEIS.includes(v as Papel)) throw erro('invalid-argument', 'Papel inválido. Use dono, supervisor, gerente ou leitura.');
  return v as Papel;
}

async function validarLojas(ctx: Contexto, org: string, v: unknown, tx: FirebaseFirestore.Transaction): Promise<string[]> {
  if (!Array.isArray(v) || v.length > 50 || v.some(x => typeof x !== 'string')) throw erro('invalid-argument', 'Lista de lojas inválida.');
  const lojas = [...new Set(v as string[])];
  const docs = await Promise.all(lojas.map(l => tx.get(ctx.db.doc(`orgs/${org}/lojas/${l}`))));
  const faltando = lojas.filter((_, i) => !docs[i]?.exists);
  if (faltando.length) throw erro('invalid-argument', `Loja não encontrada: ${faltando.join(', ')}.`);
  return lojas;
}

/** Convites por empresa e por dia: cada convite de e-mail novo cria uma conta, que não se apaga pelo app (achado 6.4). */
export const CONVITES_POR_DIA = 30;

/** Conta mais um convite de hoje na empresa, ou recusa quando passa do limite. Vem antes de criar a conta. */
async function contarConvite(ctx: Contexto, org: string): Promise<void> {
  const ref = ctx.db.doc(`orgs/${org}`);
  const dia = hojeNoFuso(ctx.agora);
  await ctx.db.runTransaction(async tx => {
    const c = ((await tx.get(ref)).data() as Empresa | undefined)?.convitesDoDia;
    const quantos = c?.dia === dia ? c.quantos : 0;
    if (quantos >= CONVITES_POR_DIA) throw erro('resource-exhausted', `A empresa já mandou ${CONVITES_POR_DIA} convites hoje. Tente de novo amanhã.`);
    tx.update(ref, { convitesDoDia: { dia, quantos: quantos + 1 } });
  });
}

/** O que quem convida recebe: igual para conta nova e conta que já existia (achado 1.5). */
export type ConviteEnviado = { uid: string; enviadoPara: string };

/**
 * Convida uma pessoa pelo e-mail. O membro nasce como convite pendente (sem acesso) e só vale quando a
 * pessoa aceitar ao entrar, com a conta dela. Conta nova recebe no próprio e-mail o link de criar a
 * senha; o link nunca volta para quem convida (achado 3.1). A resposta é a mesma nos dois casos.
 */
export async function convidarMembro(ctx: Contexto, dados: { org?: unknown; email?: unknown; nome?: unknown; papel?: unknown; lojas?: unknown }): Promise<ConviteEnviado> {
  const org = exigirTexto(dados.org, 'a empresa', 60);
  const email = exigirEmail(dados.email);
  const nome = exigirTexto(dados.nome, 'o nome', 120);
  const papel = validarPapel(dados.papel);
  await exigirPapel(ctx, org, ['dono']);
  // Antes de criar a conta: empresa suspensa ou cancelada não convida ninguém (achado 3.3).
  await empresaGravavel(ctx.db, org);
  await contarConvite(ctx, org);
  const usuario = await contaPorEmail(ctx, email, nome);
  await ctx.db.runTransaction(async tx => {
    await exigirPapel(ctx, org, ['dono'], undefined, tx);
    const lojas = await validarLojas(ctx, org, dados.lojas ?? [], tx);
    const ref = ctx.db.doc(`orgs/${org}/members/${usuario.uid}`);
    const [atual, empresa] = await Promise.all([tx.get(ref), tx.get(ctx.db.doc(`orgs/${org}`))]);
    if (atual.exists) throw erro('already-exists', 'Esta pessoa já faz parte da empresa ou já foi convidada. Use "alterar acesso".');
    const nomeEmpresa = (empresa.data() as Empresa | undefined)?.nome ?? '';
    const membro: Membro = { uid: usuario.uid, nome, email, papel, lojas, ativo: false, convitePendente: convitePendente(nomeEmpresa, ctx.uid, ctx.agora) };
    tx.set(ref, membro);
    registrar(ctx.db, tx, org, { quem: ctx.uid, oQue: `convidou ${email} como ${papel}`, detalhes: { lojas } });
  });
  return { uid: usuario.uid, enviadoPara: email };
}

/** Convites da própria pessoa: ela aceita ou recusa, com a conta dela. */
async function meuConvite(ctx: Contexto, org: string, tx: FirebaseFirestore.Transaction) {
  const uid = exigirLogin(ctx);
  const ref = ctx.db.doc(`orgs/${org}/members/${uid}`);
  const m = (await tx.get(ref)).data() as Membro | undefined;
  if (!m?.convitePendente) throw erro('not-found', 'Convite não encontrado. Talvez já tenha sido aceito ou cancelado.');
  // O convite é do e-mail: só a conta desse e-mail aceita.
  const conta = await ctx.auth.getUser(uid);
  if ((conta.email ?? '').toLowerCase() !== m.email.toLowerCase()) throw erro('permission-denied', 'Este convite é de outro e-mail.');
  // E só com o e-mail confirmado: conta criada por outra pessoa com este e-mail, antes do convite, não aceita nem
  // recusa (achado 6.1). Quem cria a senha pelo link do e-mail fica com ele confirmado.
  if (!conta.emailVerified) {
    throw erro('failed-precondition', 'Confirme o seu e-mail antes de responder ao convite: abra o link que mandamos para ele, crie a senha e entre de novo.');
  }
  return { ref, m };
}

/** A pessoa aceita o convite: passa a ter o acesso que o dono escolheu. */
export async function aceitarConvite(ctx: Contexto, dados: { org?: unknown }): Promise<Membro> {
  const org = exigirTexto(dados.org, 'a empresa', 60);
  return ctx.db.runTransaction(async tx => {
    const { ref, m } = await meuConvite(ctx, org, tx);
    const { convitePendente: _convite, ...resto } = m;
    const membro: Membro = { ...resto, ativo: true };
    tx.set(ref, membro);
    registrar(ctx.db, tx, org, { quem: ctx.uid, oQue: `aceitou o convite como ${m.papel}`, detalhes: { email: m.email } });
    return membro;
  });
}

/** A pessoa recusa o convite: o convite sai da empresa. */
export async function recusarConvite(ctx: Contexto, dados: { org?: unknown }): Promise<{ recusado: true }> {
  const org = exigirTexto(dados.org, 'a empresa', 60);
  return ctx.db.runTransaction(async tx => {
    const { ref, m } = await meuConvite(ctx, org, tx);
    tx.delete(ref);
    registrar(ctx.db, tx, org, { quem: ctx.uid, oQue: 'recusou o convite', detalhes: { email: m.email, papel: m.papel } });
    return { recusado: true as const };
  });
}

/** Muda papel, lojas ou ativo de outra pessoa. Ninguém altera o próprio acesso. */
export async function alterarAcesso(ctx: Contexto, dados: { org?: unknown; uid?: unknown; papel?: unknown; lojas?: unknown; ativo?: unknown }): Promise<Membro> {
  const org = exigirTexto(dados.org, 'a empresa', 60);
  const alvo = exigirTexto(dados.uid, 'a pessoa', 128);
  if (alvo === ctx.uid) throw erro('failed-precondition', 'Você não pode alterar o seu próprio acesso. Peça a outro dono.');
  return ctx.db.runTransaction(async tx => {
    await exigirPapel(ctx, org, ['dono'], undefined, tx);
    const ref = ctx.db.doc(`orgs/${org}/members/${alvo}`);
    const atual = (await tx.get(ref)).data() as Membro | undefined;
    if (!atual) throw erro('not-found', 'Pessoa não encontrada nesta empresa.');
    if (atual.convitePendente && dados.ativo === true) {
      throw erro('failed-precondition', 'Esta pessoa ainda não aceitou o convite. O acesso começa quando ela aceitar, com a conta dela.');
    }
    // Empresa suspensa ou cancelada: o dono ainda tira acessos (desativar), mas não dá nem muda (achado 3.3).
    const soDesativa = dados.ativo === false && dados.papel === undefined && dados.lojas === undefined;
    if (!soDesativa) await empresaGravavel(ctx.db, org, tx);
    const novo: Membro = {
      ...atual,
      ...(dados.papel !== undefined ? { papel: validarPapel(dados.papel) } : {}),
      ...(dados.lojas !== undefined ? { lojas: await validarLojas(ctx, org, dados.lojas, tx) } : {}),
      ...(dados.ativo !== undefined ? { ativo: dados.ativo === true } : {}),
    };
    // Desativar um convite pendente é cancelar o convite: a pessoa não consegue mais aceitar.
    if (atual.convitePendente && dados.ativo === false) delete novo.convitePendente;
    if (atual.papel === 'dono' && atual.ativo && (novo.papel !== 'dono' || !novo.ativo)) {
      // A empresa nunca fica sem dono ativo. Lido na transação: dois donos que se rebaixam
      // ao mesmo tempo não conseguem os dois.
      const donos = await tx.get(ctx.db.collection(`orgs/${org}/members`).where('papel', '==', 'dono').where('ativo', '==', true));
      if (!donos.docs.some(d => d.id !== alvo)) throw erro('failed-precondition', 'A empresa precisa de pelo menos um dono ativo.');
    }
    tx.set(ref, novo);
    registrar(ctx.db, tx, org, {
      quem: ctx.uid, oQue: `alterou o acesso de ${atual.email}`,
      detalhes: { antes: { papel: atual.papel, lojas: atual.lojas, ativo: atual.ativo }, depois: { papel: novo.papel, lojas: novo.lojas, ativo: novo.ativo } },
    });
    return novo;
  });
}
