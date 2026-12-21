// Caixa Empresa: criar empresa (admin da plataforma), trocar o modo de equipe e renomear a empresa ou uma loja (dono).
import type { Empresa, Loja, Membro, ModoEquipe } from '@escalafacil/tipos';
import { FieldValue } from 'firebase-admin/firestore';
import { assinaturaNova, empresaGravavel } from './assinaturas.js';
import { registrar } from './auditoria.js';
import { contaPorEmail, convitePendente, erro, exigirAdmin, exigirEmail, exigirPapel, exigirTexto, hojeNoFuso, lojaGravavel, type Contexto } from './comum.js';
import { gravarLojaNova, validarLoja } from './lojas.js';
import { PRECOS } from './precos.js';
import { somarDias } from '@escalafacil/motor';

/**
 * Cria a empresa, a primeira loja e o dono. Só o admin da plataforma chama (o cadastro aberto
 * entra com o Asaas). O admin não vira membro: o dono é a pessoa do e-mail informado, como convite
 * pendente, que só vale quando ela aceitar ao entrar, com a conta dela (achado 3.1). Conta nova recebe
 * no próprio e-mail o link de criar a senha; o link nunca volta para o admin.
 */
export async function criarEmpresa(ctx: Contexto, dados: { nome?: unknown; cnpjRaiz?: unknown; loja?: unknown; dono?: unknown }): Promise<{ org: string; lojaId: string; donoUid: string; enviadoPara: string }> {
  const admin = exigirAdmin(ctx);
  const nome = exigirTexto(dados.nome, 'o nome da empresa', 120);
  const cnpjRaiz = typeof dados.cnpjRaiz === 'string' ? dados.cnpjRaiz.replace(/\D/g, '').slice(0, 8) : '';
  const loja = validarLoja(dados.loja);
  const d = (dados.dono ?? {}) as { email?: unknown; nome?: unknown };
  const email = exigirEmail(d.email);
  const nomeDono = exigirTexto(d.nome, 'o nome do dono', 120);
  const conta = await contaPorEmail(ctx, email, nomeDono);
  const orgRef = ctx.db.collection('orgs').doc();
  const lojaId = await ctx.db.runTransaction(async tx => {
    const lojaId = await gravarLojaNova(ctx.db, tx, orgRef.id, loja, ctx.agora);
    const empresa: Omit<Empresa, 'criadaEm'> = { nome, cnpjRaiz, modoEquipe: 'independentes' };
    tx.set(orgRef, { ...empresa, criadaEm: FieldValue.serverTimestamp() });
    const dono: Membro = { uid: conta.uid, nome: nomeDono, email, papel: 'dono', lojas: [], ativo: false, convitePendente: convitePendente(nome, admin, ctx.agora) };
    tx.set(orgRef.collection('members').doc(conta.uid), dono);
    // Começa em teste, no plano mensal, pelos dias de teste da tabela de preços.
    tx.set(ctx.db.doc(`assinaturas/${orgRef.id}`), assinaturaNova('mensal', somarDias(hojeNoFuso(ctx.agora), PRECOS.diasDeTeste), ctx.agora, admin));
    registrar(ctx.db, tx, orgRef.id, { quem: admin, oQue: 'criou a empresa', lojaId, detalhes: { nome, dono: email } });
    return lojaId;
  });
  return { org: orgRef.id, lojaId, donoUid: conta.uid, enviadoPara: email };
}

/** Troca o modo de equipe. Para "independentes", recusa se houver cobertura pedida ou aprovada de hoje em diante. */
export async function alterarModoEquipe(ctx: Contexto, dados: { org?: unknown; modo?: unknown }): Promise<{ modo: ModoEquipe }> {
  const org = exigirTexto(dados.org, 'a empresa', 60);
  if (dados.modo !== 'independentes' && dados.modo !== 'compartilhada') throw erro('invalid-argument', 'Modo de equipe inválido.');
  const modo: ModoEquipe = dados.modo;
  const hoje = hojeNoFuso(ctx.agora);
  return ctx.db.runTransaction(async tx => {
    await exigirPapel(ctx, org, ['dono'], undefined, tx);
    await empresaGravavel(ctx.db, org, tx); // achado 3.3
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

/**
 * Renomeia a empresa (sem `loja`) ou uma loja dela. Só o dono. Loja com assinatura suspensa ou cancelada
 * fica só para consulta e não muda de nome. Renomear a empresa atualiza também o nome nos convites ainda
 * pendentes (é o que a pessoa vê ao entrar). Publicações, PDFs e coberturas já feitos guardam o nome de
 * quando foram feitos (histórico).
 */
export async function renomear(ctx: Contexto, dados: { org?: unknown; loja?: unknown; nome?: unknown }): Promise<{ nome: string }> {
  const org = exigirTexto(dados.org, 'a empresa', 60);
  const loja = dados.loja === undefined || dados.loja === '' ? '' : exigirTexto(dados.loja, 'a loja', 60);
  const nome = exigirTexto(dados.nome, loja ? 'o nome da loja' : 'o nome da empresa', loja ? 80 : 120);
  return ctx.db.runTransaction(async tx => {
    await exigirPapel(ctx, org, ['dono'], undefined, tx);
    if (loja) {
      const antes: Loja = await lojaGravavel(ctx, org, loja, tx);
      if (antes.nome === nome) return { nome };
      tx.update(ctx.db.doc(`orgs/${org}/lojas/${loja}`), { nome });
      registrar(ctx.db, tx, org, { quem: ctx.uid, oQue: 'renomeou a loja', lojaId: loja, detalhes: { de: antes.nome, para: nome } });
      return { nome };
    }
    const [empresa, pendentes] = await Promise.all([
      tx.get(ctx.db.doc(`orgs/${org}`)), tx.get(ctx.db.collection(`orgs/${org}/members`).where('ativo', '==', false)),
    ]);
    const antes = (empresa.data() as Empresa | undefined)?.nome;
    if (antes === undefined) throw erro('not-found', 'Empresa não encontrada.');
    if (antes === nome) return { nome };
    tx.update(empresa.ref, { nome });
    pendentes.docs.filter(d => (d.data() as Membro).convitePendente).forEach(d => tx.update(d.ref, { 'convitePendente.nomeEmpresa': nome }));
    registrar(ctx.db, tx, org, { quem: ctx.uid, oQue: 'renomeou a empresa', detalhes: { de: antes, para: nome } });
    return { nome };
  });
}
