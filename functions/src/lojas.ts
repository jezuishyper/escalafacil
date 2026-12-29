// Caixa Loja: criar loja (dono). A assinatura começa em "teste".
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import type { DocFeriados, Empresa, Loja } from '@escalafacil/tipos';
import { exigirEmpresaGravavel, lerAssinaturaDe, STATUS_DA_LOJA } from './assinaturas.js';
import { registrar } from './auditoria.js';
import { erro, exigirPapel, exigirTexto, hojeNoFuso, type Contexto } from './comum.js';
import { configInicial, feriadosDaLoja } from './padroes.js';

export type DadosLoja = {
  nome: string; cidade: string; cidadeId: string; uf: string; segmento: 'comercio' | 'servicos'; cnpj?: string; fuso?: string;
};

export const LIMITE_LOJAS = 50;

export function validarLoja(d: unknown): DadosLoja {
  const x = (d ?? {}) as Record<string, unknown>;
  if (x.segmento !== 'comercio' && x.segmento !== 'servicos') throw erro('invalid-argument', 'Escolha o segmento: comércio ou serviços.');
  const uf = exigirTexto(x.uf, 'a UF', 2).toUpperCase();
  if (!/^[A-Z]{2}$/.test(uf)) throw erro('invalid-argument', 'A UF tem 2 letras (ex.: SP).');
  return {
    nome: exigirTexto(x.nome, 'o nome da loja', 80),
    cidade: exigirTexto(x.cidade, 'a cidade', 80),
    cidadeId: exigirTexto(x.cidadeId ?? x.cidade, 'a cidade', 80),
    uf,
    segmento: x.segmento,
    cnpj: typeof x.cnpj === 'string' ? x.cnpj.replace(/\D/g, '').slice(0, 14) : '',
    fuso: typeof x.fuso === 'string' && x.fuso ? x.fuso : 'America/Sao_Paulo',
  };
}

/**
 * Grava loja e configuração inicial na transação. Devolve o id da loja. A assinatura da loja segue a
 * da empresa (loja nova de empresa suspensa já nasce só para consulta).
 */
export async function gravarLojaNova(db: Firestore, tx: Transaction, org: string, d: DadosLoja, agora: Date, assinatura: Loja['assinatura'] = { status: 'teste', plano: 'mensal' }): Promise<string> {
  const ano = Number(hojeNoFuso(agora, d.fuso).slice(0, 4));
  // Nacionais, do estado (ex.: pe_2027) e da cidade (ex.: caruaru_2027), deste ano e do próximo. A lista que não existe é pulada.
  const ids = [ano, ano + 1].flatMap(a => [`nacional_${a}`, `${d.uf.toLowerCase()}_${a}`, `${d.cidadeId}_${a}`]);
  const listas = await Promise.all([...new Set(ids)].map(id => tx.get(db.doc(`feriados/${id}`))));
  const ref = db.collection(`orgs/${org}/lojas`).doc();
  const loja: Loja = {
    nome: d.nome, cidade: d.cidade, cidadeId: d.cidadeId, uf: d.uf, segmento: d.segmento,
    cnpj: d.cnpj ?? '', fuso: d.fuso ?? 'America/Sao_Paulo', assinatura,
  };
  tx.set(ref, loja);
  tx.set(ref.collection('config').doc('atual'), configInicial(feriadosDaLoja(listas.map(s => s.data() as DocFeriados | undefined))));
  return ref.id;
}

export async function criarLoja(ctx: Contexto, dados: { org?: unknown; loja?: unknown }): Promise<{ lojaId: string }> {
  const org = exigirTexto(dados.org, 'a empresa', 60);
  const d = validarLoja(dados.loja);
  return ctx.db.runTransaction(async tx => {
    await exigirPapel(ctx, org, ['dono'], undefined, tx);
    const total = await tx.get(ctx.db.collection(`orgs/${org}/lojas`).count());
    if (total.data().count >= LIMITE_LOJAS) throw erro('resource-exhausted', `Limite de ${LIMITE_LOJAS} lojas por empresa.`);
    const [empresa, ass, lojas] = await Promise.all([
      tx.get(ctx.db.doc(`orgs/${org}`)), tx.get(ctx.db.doc(`assinaturas/${org}`)), tx.get(ctx.db.collection(`orgs/${org}/lojas`)),
    ]);
    const a = lerAssinaturaDe(ass, empresa.data() as Empresa | undefined, lojas.docs.map(l => l.data() as Loja));
    exigirEmpresaGravavel(a.status); // empresa suspensa ou cancelada não abre loja nova (achado 3.3)
    const lojaId = await gravarLojaNova(ctx.db, tx, org, d, ctx.agora, { status: STATUS_DA_LOJA[a.status], plano: a.plano });
    registrar(ctx.db, tx, org, { quem: ctx.uid, oQue: 'criou a loja', lojaId, detalhes: { nome: d.nome } });
    return { lojaId };
  });
}

