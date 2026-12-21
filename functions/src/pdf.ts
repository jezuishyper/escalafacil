// Caixa PDFs: gera o PDF da loja e o de cada pessoa a partir da publicação (semana congelada) e
// guarda no Storage, em orgs/{org}/lojas/{loja}/pdf/{semana}/v{versao}/. Só o servidor grava e lê:
// quem usa o app baixa por link assinado (links.ts).
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import type { Loja, PdfDaPublicacao, Publicacao, Semana } from '@escalafacil/tipos';
import { registrar } from './auditoria.js';
import { erro, exigirPapel, exigirSegunda, exigirTexto, lojaGravavel, type Contexto } from './comum.js';
import { desenharEscalaDaLoja, desenharEscalaDaPessoa } from './modelos/desenho.js';
import { modeloDaEscala } from './modelos/modelo.js';

/** O pedaço do Storage que a geração usa (no app: getStorage().bucket(); nos testes, o emulador). */
export type Balde = { file(caminho: string): { save(dados: Buffer, opcoes: object): Promise<unknown>; download(): Promise<[Buffer]>; exists(): Promise<[boolean]> } };

const ATIVA = ['teste', 'ativa'];
export const pastaDaPublicacao = (org: string, loja: string, p: Pick<Publicacao, 'semana' | 'versao'>) => `orgs/${org}/lojas/${loja}/pdf/${p.semana}/v${p.versao}`;

/** Roda tarefas com no máximo `n` ao mesmo tempo. */
async function aos(n: number, tarefas: (() => Promise<void>)[]): Promise<void> {
  const fila = [...tarefas];
  await Promise.all(Array.from({ length: Math.min(n, fila.length) }, async () => {
    for (let t = fila.shift(); t; t = fila.shift()) await t();
  }));
}

/**
 * Gera (ou refaz) os PDFs de uma publicação e grava o estado em publicacao.pdf.
 * Loja suspensa ou cancelada: não gera, e fica "bloqueado" com o motivo.
 * Se já existe versão mais nova da mesma semana, o PDF sai marcado como substituído.
 */
export async function gerarPdfsDaPublicacao(db: Firestore, balde: Balde, org: string, loja: string, id: string): Promise<PdfDaPublicacao> {
  const ref = db.doc(`orgs/${org}/lojas/${loja}/publicacoes/${id}`);
  const [pubSnap, lojaSnap] = await Promise.all([ref.get(), db.doc(`orgs/${org}/lojas/${loja}`).get()]);
  const pub = pubSnap.data() as Publicacao | undefined;
  const dadosDaLoja = lojaSnap.data() as Loja | undefined;
  if (!pub) throw erro('not-found', 'Publicação não encontrada.');
  const geradoEm = FieldValue.serverTimestamp() as unknown as PdfDaPublicacao['geradoEm'];
  let estado: PdfDaPublicacao;
  if (!dadosDaLoja || !ATIVA.includes(dadosDaLoja.assinatura.status)) {
    // O PDF que já estava pronto continua: baixar é ler, e a loja suspensa fica para consulta (achado 3.2).
    if (pub.pdf?.status === 'pronto') return pub.pdf;
    const situacao = dadosDaLoja?.assinatura.status === 'cancelada' ? 'cancelada' : 'suspensa';
    estado = { status: 'bloqueado', mensagem: `A assinatura da loja está ${situacao}: o PDF não é gerado.`, geradoEm };
  } else {
    const irmas = await db.collection(`orgs/${org}/lojas/${loja}/publicacoes`).where('semana', '==', pub.semana).get();
    const maisNova = Math.max(...irmas.docs.map(d => (d.data() as Publicacao).versao));
    const substituidaPor = maisNova > pub.versao ? maisNova : undefined;
    try {
      const quando = pub.publicadaEm?.toDate?.();
      const pasta = pastaDaPublicacao(org, loja, pub);
      const salvar = (caminho: string, dados: Buffer) => balde.file(caminho).save(dados, {
        resumable: false, contentType: 'application/pdf', metadata: { contentType: 'application/pdf', cacheControl: 'private, max-age=0, no-store' },
      });
      await salvar(`${pasta}/loja.pdf`, await desenharEscalaDaLoja(modeloDaEscala(pub, { substituidaPor }), quando));
      const pessoas: Record<string, string> = {};
      await aos(8, Object.keys(pub.linhas).map(colab => async () => {
        const caminho = `${pasta}/pessoas/${colab}.pdf`;
        await salvar(caminho, await desenharEscalaDaPessoa(modeloDaEscala(pub, { substituidaPor, so: colab }), quando));
        pessoas[colab] = caminho;
      }));
      estado = { status: 'pronto', loja: `${pasta}/loja.pdf`, pessoas, geradoEm, ...(substituidaPor ? { substituidaPor } : {}) };
    } catch (e) {
      estado = { status: 'erro', mensagem: e instanceof Error ? e.message : String(e), geradoEm };
    }
  }
  await ref.update({ pdf: estado });
  return estado;
}

/** Gatilho de publicação nova: gera os PDFs dela e marca como substituídos os das versões anteriores da semana. */
export async function aoPublicar(db: Firestore, balde: Balde, org: string, loja: string, id: string): Promise<void> {
  const nova = await gerarPdfsDaPublicacao(db, balde, org, loja, id);
  if (nova.status === 'bloqueado') return;
  const pub = (await db.doc(`orgs/${org}/lojas/${loja}/publicacoes/${id}`).get()).data() as Publicacao;
  const antigas = await db.collection(`orgs/${org}/lojas/${loja}/publicacoes`).where('semana', '==', pub.semana).get();
  for (const d of antigas.docs) {
    const a = d.data() as Publicacao;
    if (a.versao < pub.versao && a.pdf?.substituidaPor !== pub.versao) await gerarPdfsDaPublicacao(db, balde, org, loja, d.id);
  }
}

/**
 * Gerar de novo os PDFs da semana publicada (se o gatilho falhou). Rascunho não gera: o PDF sai só
 * da semana publicada. Loja suspensa ou cancelada também não.
 */
export async function gerarPdfDaSemana(ctx: Contexto, dados: { org?: unknown; loja?: unknown; semana?: unknown }, balde: Balde) {
  const org = exigirTexto(dados.org, 'a empresa', 60);
  const loja = exigirTexto(dados.loja, 'a loja', 60);
  const semana = exigirSegunda(dados.semana);
  await exigirPapel(ctx, org, ['dono', 'supervisor', 'gerente'], loja);
  // Loja suspensa ou cancelada recusa antes de gerar ou gravar qualquer coisa (achado 3.2).
  await lojaGravavel(ctx, org, loja);
  const s = (await ctx.db.doc(`orgs/${org}/lojas/${loja}/semanas/${semana}`).get()).data() as Semana | undefined;
  if (!s) throw erro('not-found', 'Semana não encontrada.');
  if (s.status !== 'publicada') throw erro('failed-precondition', 'A semana está em rascunho: o PDF sai só da semana publicada.');
  const publicacaoId = `${semana}_v${s.versao}`;
  // PDF pronto não é refeito: a publicação é imutável e o PDF sairia igual (achado 6.4). "Gerar de novo" serve para o erro.
  const pub = (await ctx.db.doc(`orgs/${org}/lojas/${loja}/publicacoes/${publicacaoId}`).get()).data() as Publicacao | undefined;
  if (pub?.pdf?.status === 'pronto') return { status: 'pronto' as const };
  const estado = await gerarPdfsDaPublicacao(ctx.db, balde, org, loja, publicacaoId);
  const lote = ctx.db.batch();
  registrar(ctx.db, lote, org, { quem: ctx.uid, oQue: `gerou de novo o PDF da semana ${semana} (v${s.versao})`, lojaId: loja, detalhes: { status: estado.status } });
  await lote.commit();
  if (estado.status === 'bloqueado') throw erro('failed-precondition', estado.mensagem ?? 'Loja sem assinatura ativa: o PDF não é gerado.');
  if (estado.status === 'erro') throw erro('internal', `Não deu para gerar o PDF: ${estado.mensagem ?? ''}`);
  return { status: estado.status };
}
