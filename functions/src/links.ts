// Download do PDF só por link assinado, com validade curta. O link é /pdf/<token> no próprio site
// (o Hosting manda para a função baixarPdf). O token diz qual PDF e até quando vale, assinado com
// HMAC-SHA256 por uma chave que fica no Secret Manager (CHAVE_LINKS_PDF). Ninguém lê o Storage direto.
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Publicacao, Semana } from '@escalafacil/tipos';
import { acessaLoja, erro, exigirSegunda, exigirTexto, membroAtivo, type Contexto } from './comum.js';
import { gerarPdfsDaPublicacao, pastaDaPublicacao, type Balde } from './pdf.js';

/** Abrir ou compartilhar o arquivo pelo app: 15 minutos. */
export const VALIDADE_NO_APP_MIN = 15;
/** Link que vai na mensagem do WhatsApp Web, para o funcionário abrir no mesmo dia ou no seguinte: 24 horas. */
export const VALIDADE_NO_WHATSAPP_MIN = 24 * 60;

type Conteudo = { o: string; l: string; s: string; v: number; c?: string; n: string; e: number };

const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url');
const assinatura = (chave: string, corpo: string) => createHmac('sha256', chave).update(corpo).digest();

export function assinarLink(chave: string, conteudo: Conteudo): string {
  if (!chave) throw new Error('Chave dos links não configurada.');
  const corpo = b64(JSON.stringify(conteudo));
  return `${corpo}.${b64(assinatura(chave, corpo))}`;
}

export type Conferencia = { ok: true; conteudo: Conteudo } | { ok: false; motivo: 'invalido' | 'vencido' };

/** Confere a assinatura e a validade. Não diz o porquê de um link inválido. */
export function conferirLink(chave: string, token: string, agora: Date): Conferencia {
  const [corpo = '', sig = ''] = token.split('.');
  if (!chave || !corpo || !sig) return { ok: false, motivo: 'invalido' };
  const esperada = assinatura(chave, corpo);
  const recebida = Buffer.from(sig, 'base64url');
  if (recebida.length !== esperada.length || !timingSafeEqual(recebida, esperada)) return { ok: false, motivo: 'invalido' };
  let conteudo: Conteudo;
  try { conteudo = JSON.parse(Buffer.from(corpo, 'base64url').toString('utf8')) as Conteudo; } catch { return { ok: false, motivo: 'invalido' }; }
  if (!(conteudo.e > 0) || agora.getTime() / 1000 > conteudo.e) return { ok: false, motivo: 'vencido' };
  return { ok: true, conteudo };
}

const dataNoArquivo = (iso: string) => iso.split('-').reverse().join('-');
/** Nome do arquivo baixado: "Escala Supermercado Centro 21-12-2026 v2.pdf". */
export const nomeDoArquivo = (quem: string, semana: string, versao: number) => `Escala ${quem} ${dataNoArquivo(semana)} v${versao}.pdf`.replace(/[\\/:*?"<>|]/g, ' ');

/**
 * Link assinado para o PDF da loja ou de uma pessoa. Qualquer papel com acesso à loja baixa
 * (a leitura também: ver escalas e baixar PDFs). Só semana publicada, com o PDF pronto.
 */
/** Com `balde`, gera o PDF na hora se a publicação ainda não tem (o gatilho de publicar atrasou ou falhou). */
export async function linkDoPdf(ctx: Contexto, dados: { org?: unknown; loja?: unknown; semana?: unknown; colaboradorId?: unknown; para?: unknown }, chave: string, balde?: Balde) {
  const org = exigirTexto(dados.org, 'a empresa', 60);
  const loja = exigirTexto(dados.loja, 'a loja', 60);
  const semana = exigirSegunda(dados.semana);
  const colab = dados.colaboradorId === undefined ? undefined : exigirTexto(dados.colaboradorId, 'a pessoa', 60);
  const para = dados.para === 'whatsapp' ? 'whatsapp' : 'app';
  const m = await membroAtivo(ctx, org);
  if (!acessaLoja(m, loja)) throw erro('permission-denied', 'Você não tem acesso a esta loja.');
  const s = (await ctx.db.doc(`orgs/${org}/lojas/${loja}/semanas/${semana}`).get()).data() as Semana | undefined;
  if (!s) throw erro('not-found', 'Semana não encontrada.');
  if (s.status !== 'publicada') throw erro('failed-precondition', 'A semana está em rascunho: o PDF sai só da semana publicada.');
  const publicacaoId = `${semana}_v${s.versao}`;
  const pub = (await ctx.db.doc(`orgs/${org}/lojas/${loja}/publicacoes/${publicacaoId}`).get()).data() as Publicacao | undefined;
  const pdf = pub && !pub.pdf && balde ? await gerarPdfsDaPublicacao(ctx.db, balde, org, loja, publicacaoId) : pub?.pdf;
  if (!pub || !pdf) throw erro('failed-precondition', 'O PDF ainda está sendo gerado. Tente de novo em alguns segundos.');
  if (pdf.status === 'bloqueado') throw erro('failed-precondition', pdf.mensagem ?? 'Loja sem assinatura ativa: não há PDF.');
  if (pdf.status === 'erro') throw erro('failed-precondition', 'Não deu para gerar o PDF desta semana. Peça para gerar de novo.');
  if (colab && !pdf.pessoas?.[colab]) throw erro('not-found', 'Esta pessoa não está na escala publicada.');
  const quem = colab ? pub.folha?.pessoas[colab]?.nome ?? 'pessoa' : pub.folha?.loja.nome ?? 'loja';
  const minutos = para === 'whatsapp' ? VALIDADE_NO_WHATSAPP_MIN : VALIDADE_NO_APP_MIN;
  const expira = Math.floor(ctx.agora.getTime() / 1000) + minutos * 60;
  const n = nomeDoArquivo(quem, semana, pub.versao);
  const token = assinarLink(chave, { o: org, l: loja, s: semana, v: pub.versao, ...(colab ? { c: colab } : {}), n, e: expira });
  return { link: `/pdf/${token}`, expiraEm: new Date(expira * 1000).toISOString(), validadeMin: minutos, nomeArquivo: n, versao: pub.versao, publicacaoId };
}

export type RespostaHttp = { status: number; cabecalhos: Record<string, string>; corpo: Buffer | string };

const pagina = (titulo: string, texto: string): string => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${titulo}</title>
<style>body{font-family:system-ui,sans-serif;background:#F6F8F6;color:#063729;margin:0;display:grid;place-items:center;min-height:100vh}main{background:#fff;border:1px solid #DDE5E0;border-radius:14px;padding:28px;max-width:420px;margin:16px}h1{font-size:20px;margin:0 0 8px}p{margin:0;line-height:1.5;color:#33463d}</style></head>
<body><main><h1>${titulo}</h1><p>${texto}</p></main></body></html>`;

const html = (status: number, titulo: string, texto: string): RespostaHttp =>
  ({ status, cabecalhos: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, corpo: pagina(titulo, texto) });

/** O último pedaço do caminho: /pdf/<token> pelo Hosting, /<token> direto na função. */
export const tokenDoCaminho = (caminho: string) => caminho.split('/').filter(Boolean).pop() ?? '';

/** Resposta do link: o PDF, ou uma página simples dizendo que venceu ou não vale. */
export async function responderLink(chave: string, balde: Balde, token: string, agora: Date): Promise<RespostaHttp> {
  const r = conferirLink(chave, token, agora);
  if (!r.ok && r.motivo === 'vencido') return html(410, 'Este link venceu', 'Por segurança, o link da escala vale por pouco tempo. Peça um novo a quem enviou.');
  if (!r.ok) return html(403, 'Link inválido', 'Este link não abre a escala. Confira se ele chegou inteiro, ou peça um novo a quem enviou.');
  const { o, l, s, v, c, n } = r.conteudo;
  const pasta = pastaDaPublicacao(o, l, { semana: s, versao: v });
  const arquivo = balde.file(c ? `${pasta}/pessoas/${c}.pdf` : `${pasta}/loja.pdf`);
  if (!(await arquivo.exists())[0]) return html(404, 'Escala não encontrada', 'Este PDF não existe mais. Peça um novo a quem enviou.');
  const [dados] = await arquivo.download();
  const ascii = n.normalize('NFD').replace(/[^\x20-\x7e]/g, '');
  return {
    status: 200,
    cabecalhos: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(n)}`,
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex',
    },
    corpo: dados,
  };
}
