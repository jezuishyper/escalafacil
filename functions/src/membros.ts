// Caixa Pessoas e acessos: convidar e alterar acesso. Papéis e lojas só o servidor grava.
import type { Membro, Papel } from '@escalafacil/tipos';
import { registrar } from './auditoria.js';
import { contaPorEmail, erro, exigirEmail, exigirPapel, exigirTexto, type Contexto } from './comum.js';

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
 * Convida uma pessoa pelo e-mail. Se a conta não existia, cria e devolve o link para ela
 * definir a senha (vale uma vez e expira em 1 hora). Se já existia, não há link: ela entra
 * com a senha que já tem, e a empresa nova aparece para ela.
 */
export async function convidarMembro(ctx: Contexto, dados: { org?: unknown; email?: unknown; nome?: unknown; papel?: unknown; lojas?: unknown }): Promise<{ uid: string; link?: string }> {
  const org = exigirTexto(dados.org, 'a empresa', 60);
  const email = exigirEmail(dados.email);
  const nome = exigirTexto(dados.nome, 'o nome', 120);
  const papel = validarPapel(dados.papel);
  await exigirPapel(ctx, org, ['dono']);
  const usuario = await contaPorEmail(ctx, email, nome);
  await ctx.db.runTransaction(async tx => {
    await exigirPapel(ctx, org, ['dono'], undefined, tx);
    const lojas = await validarLojas(ctx, org, dados.lojas ?? [], tx);
    const ref = ctx.db.doc(`orgs/${org}/members/${usuario.uid}`);
    if ((await tx.get(ref)).exists) throw erro('already-exists', 'Esta pessoa já faz parte da empresa. Use "alterar acesso".');
    const membro: Membro = { uid: usuario.uid, nome, email, papel, lojas, ativo: true };
    tx.set(ref, membro);
    registrar(ctx.db, tx, org, { quem: ctx.uid, oQue: `convidou ${email} como ${papel}`, detalhes: { lojas } });
  });
  return usuario;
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
