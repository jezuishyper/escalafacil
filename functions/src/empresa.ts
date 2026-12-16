// Caixa Empresa: criar empresa no primeiro acesso e trocar o modo de equipe.
import type { Empresa, Membro, ModoEquipe } from '@escalafacil/tipos';
import { FieldValue } from 'firebase-admin/firestore';
import { registrar } from './auditoria.js';
import { erro, exigirLogin, exigirPapel, exigirTexto, hojeNoFuso, type Contexto } from './comum.js';
import { gravarLojaNova, validarLoja } from './lojas.js';

/** Cria a empresa, a primeira loja e o membro dono (quem chamou). */
export async function criarEmpresa(ctx: Contexto, dados: { nome?: unknown; cnpjRaiz?: unknown; loja?: unknown }): Promise<{ org: string; lojaId: string }> {
  const uid = exigirLogin(ctx);
  const nome = exigirTexto(dados.nome, 'o nome da empresa', 120);
  const cnpjRaiz = typeof dados.cnpjRaiz === 'string' ? dados.cnpjRaiz.replace(/\D/g, '').slice(0, 8) : '';
  const loja = validarLoja(dados.loja);
  const usuario = await ctx.auth.getUser(uid);
  const orgRef = ctx.db.collection('orgs').doc();
  return ctx.db.runTransaction(async tx => {
    const lojaId = await gravarLojaNova(ctx.db, tx, orgRef.id, loja, ctx.agora);
    const empresa: Omit<Empresa, 'criadaEm'> = { nome, cnpjRaiz, modoEquipe: 'independentes' };
    tx.set(orgRef, { ...empresa, criadaEm: FieldValue.serverTimestamp() });
    const dono: Membro = { nome: usuario.displayName ?? nome, email: usuario.email ?? '', papel: 'dono', lojas: [], ativo: true };
    tx.set(orgRef.collection('members').doc(uid), dono);
    registrar(ctx.db, tx, orgRef.id, { quem: uid, oQue: 'criou a empresa', lojaId, detalhes: { nome } });
    return { org: orgRef.id, lojaId };
  });
}

/** Troca o modo de equipe. Para "independentes", recusa se houver cobertura pedida ou aprovada de hoje em diante. */
export async function alterarModoEquipe(ctx: Contexto, dados: { org?: unknown; modo?: unknown }): Promise<{ modo: ModoEquipe }> {
  const org = exigirTexto(dados.org, 'a empresa', 60);
  if (dados.modo !== 'independentes' && dados.modo !== 'compartilhada') throw erro('invalid-argument', 'Modo de equipe inválido.');
  const modo: ModoEquipe = dados.modo;
  const hoje = hojeNoFuso(ctx.agora);
  return ctx.db.runTransaction(async tx => {
    await exigirPapel(ctx, org, ['dono'], undefined, tx);
    if (modo === 'independentes') {
      const futuras = await tx.get(ctx.db.collection(`orgs/${org}/coberturas`)
        .where('status', 'in', ['pedida', 'aprovada']).where('dia', '>=', hoje).limit(1));
      if (!futuras.empty) {
        throw erro('failed-precondition', 'Há coberturas entre lojas de hoje em diante. Cancele ou espere passarem antes de voltar para equipes independentes.');
      }
    }
    tx.update(ctx.db.doc(`orgs/${org}`), { modoEquipe: modo });
    registrar(ctx.db, tx, org, { quem: ctx.uid, oQue: `mudou o modo de equipe para ${modo}` });
    return { modo };
  });
}
