// Caixa Envios: registra que alguém enviou a escala (ou um aviso de cobertura) pelo app.
// O registro diz quem, quando, o quê e por onde. Não prova que a mensagem chegou: o app só sabe
// que abriu o compartilhamento do aparelho ou o WhatsApp Web.
import { FieldValue } from 'firebase-admin/firestore';
import type { CanalDeEnvio, Cobertura, Envio, Publicacao, Semana, TipoDeEnvio } from '@escalafacil/tipos';
import { registrar } from './auditoria.js';
import { erro, exigirPapel, exigirSegunda, exigirTexto, type Contexto } from './comum.js';

const TIPOS: TipoDeEnvio[] = ['loja', 'individual', 'cobertura'];
const CANAIS: CanalDeEnvio[] = ['compartilhar', 'whatsapp-web'];
const ASSUNTOS = ['pedido', 'aprovacao', 'cancelamento', 'recusa'];
const NOME_DO_CANAL: Record<CanalDeEnvio, string> = { compartilhar: 'pelo compartilhamento do aparelho', 'whatsapp-web': 'pelo WhatsApp Web' };

type Pedido = { org?: unknown; loja?: unknown; tipo?: unknown; canal?: unknown; semana?: unknown; colaboradorId?: unknown; coberturaId?: unknown; assunto?: unknown };

/** Registra o envio. Quem gere a loja envia (dono, supervisor, gerente); o papel leitura só baixa. */
export async function registrarEnvio(ctx: Contexto, dados: Pedido) {
  const org = exigirTexto(dados.org, 'a empresa', 60);
  const loja = exigirTexto(dados.loja, 'a loja', 60);
  const tipo = dados.tipo as TipoDeEnvio;
  const canal = dados.canal as CanalDeEnvio;
  if (!TIPOS.includes(tipo)) throw erro('invalid-argument', 'Tipo de envio inválido.');
  if (!CANAIS.includes(canal)) throw erro('invalid-argument', 'Canal de envio inválido.');
  const m = await exigirPapel(ctx, org, ['dono', 'supervisor', 'gerente'], loja);
  const envio: Omit<Envio, 'quando'> & { quando: unknown } = { quem: ctx.uid, quemNome: m.nome, quando: FieldValue.serverTimestamp(), tipo, canal };
  let oQue: string;

  if (tipo === 'cobertura') {
    const coberturaId = exigirTexto(dados.coberturaId, 'a cobertura', 60);
    const assunto = exigirTexto(dados.assunto, 'o assunto', 20);
    if (!ASSUNTOS.includes(assunto)) throw erro('invalid-argument', 'Assunto inválido.');
    const c = (await ctx.db.doc(`orgs/${org}/coberturas/${coberturaId}`).get()).data() as Cobertura | undefined;
    if (!c || (c.lojaBase !== loja && c.lojaDestino !== loja)) throw erro('not-found', 'Cobertura não encontrada nesta loja.');
    Object.assign(envio, { coberturaId, assunto, semana: c.dia });
    oQue = `enviou o aviso de cobertura (${assunto}) de ${c.nome ?? 'uma pessoa'} ${NOME_DO_CANAL[canal]}`;
  } else {
    const semana = exigirSegunda(dados.semana);
    const s = (await ctx.db.doc(`orgs/${org}/lojas/${loja}/semanas/${semana}`).get()).data() as Semana | undefined;
    if (s?.status !== 'publicada') throw erro('failed-precondition', 'Só dá para enviar a escala da semana publicada.');
    const publicacaoId = `${semana}_v${s.versao}`;
    const pub = (await ctx.db.doc(`orgs/${org}/lojas/${loja}/publicacoes/${publicacaoId}`).get()).data() as Publicacao | undefined;
    if (!pub) throw erro('not-found', 'Publicação não encontrada.');
    Object.assign(envio, { semana, versao: s.versao, publicacaoId });
    if (tipo === 'individual') {
      const colab = exigirTexto(dados.colaboradorId, 'a pessoa', 60);
      if (!pub.linhas[colab]) throw erro('not-found', 'Esta pessoa não está na escala publicada.');
      envio.colaboradorId = colab;
      oQue = `enviou a escala de ${pub.folha?.pessoas[colab]?.nome ?? 'uma pessoa'} da semana de ${semana} (versão ${s.versao}) ${NOME_DO_CANAL[canal]}`;
    } else {
      oQue = `enviou o PDF da loja da semana de ${semana} (versão ${s.versao}) ${NOME_DO_CANAL[canal]}`;
    }
  }
  const ref = ctx.db.collection(`orgs/${org}/lojas/${loja}/envios`).doc();
  const lote = ctx.db.batch();
  lote.set(ref, envio);
  registrar(ctx.db, lote, org, { quem: ctx.uid, oQue, lojaId: loja, detalhes: { envio: ref.id } });
  await lote.commit();
  return { id: ref.id };
}
