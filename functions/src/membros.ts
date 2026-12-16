// Caixa Pessoas e acessos: convidar e alterar acesso. Papéis e lojas só o servidor grava.
import type { Membro, Papel } from '@escalafacil/tipos';
import { registrar } from './auditoria.js';
import { erro, exigirPapel, exigirTexto, type Contexto } from './comum.js';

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

/**
 * Convida uma pessoa pelo e-mail: cria a conta se ainda não existir e devolve o link
 * para ela definir a senha (o convite por link).
 */
export async function convidarMembro(ctx: Contexto, dados: { org?: unknown; email?: unknown; nome?: unknown; papel?: unknown; lojas?: unknown }): Promise<{ uid: string; link: string }> {
  const org = exigirTexto(dados.org, 'a empresa', 60);
  const email = exigirTexto(dados.email, 'o e-mail', 200).toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw erro('invalid-argument', 'E-mail inválido.');
  const nome = exigirTexto(dados.nome, 'o nome', 120);
  const papel = validarPapel(dados.papel);
  await exigirPapel(ctx, org, ['dono']);
  const usuario = await ctx.auth.getUserByEmail(email).catch(async (e: { code?: string }) => {
    if (e.code !== 'auth/user-not-found') throw e;
    return ctx.auth.createUser({ email, displayName: nome });
  });
  await ctx.db.runTransaction(async tx => {
    await exigirPapel(ctx, org, ['dono'], undefined, tx);
    const lojas = await validarLojas(ctx, org, dados.lojas ?? [], tx);
    const ref = ctx.db.doc(`orgs/${org}/members/${usuario.uid}`);
    if ((await tx.get(ref)).exists) throw erro('already-exists', 'Esta pessoa já faz parte da empresa. Use "alterar acesso".');
    const membro: Membro = { nome, email, papel, lojas, ativo: true };
    tx.set(ref, membro);
    registrar(ctx.db, tx, org, { quem: ctx.uid, oQue: `convidou ${email} como ${papel}`, detalhes: { lojas } });
  });
  const link = await ctx.auth.generatePasswordResetLink(email);
  return { uid: usuario.uid, link };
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
    const novo: Membro = {
      ...atual,
      ...(dados.papel !== undefined ? { papel: validarPapel(dados.papel) } : {}),
      ...(dados.lojas !== undefined ? { lojas: await validarLojas(ctx, org, dados.lojas, tx) } : {}),
      ...(dados.ativo !== undefined ? { ativo: dados.ativo === true } : {}),
    };
    tx.set(ref, novo);
    registrar(ctx.db, tx, org, {
      quem: ctx.uid, oQue: `alterou o acesso de ${atual.email}`,
      detalhes: { antes: { papel: atual.papel, lojas: atual.lojas, ativo: atual.ativo }, depois: { papel: novo.papel, lojas: novo.lojas, ativo: novo.ativo } },
    });
    return novo;
  });
}
