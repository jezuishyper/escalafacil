// Download do PDF só por link assinado, com validade curta. O link é /pdf/<token> no próprio site
// (o Hosting manda para a função baixarPdf). Ninguém lê o Storage direto.
// Link novo (achado 1.4): o token é só um id opaco, assinado com HMAC-SHA256 por uma chave que fica no
// Secret Manager (CHAVE_LINKS_PDF). Qual PDF, até quando e quem pediu ficam em linksPdf/{id}, que só o
// servidor lê; ao abrir, o servidor confere se quem pediu ainda é membro ativo com acesso à loja.
// Link antigo (o conteúdo em base64 no próprio token) continua abrindo até vencer (no máximo 24 h).
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import type { LinkDoPdf, Membro, Publicacao, Semana } from '@escalafacil/tipos';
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

/** Prefixo do token opaco: "p.<id>.<assinatura>". O token antigo tem só duas partes. */
const OPACO = 'p';
const assinaturaOpaca = (chave: string, id: string) => b64(assinatura(chave, `${OPACO}.${id}`));

/** Token opaco: nada do PDF nem da pessoa aparece nele, só um id aleatório e a assinatura. */
export function assinarLinkOpaco(chave: string, id: string): string {
  if (!chave) throw new Error('Chave dos links não configurada.');
  return `${OPACO}.${id}.${assinaturaOpaca(chave, id)}`;
}

/** O id do token opaco, se a assinatura confere; senão, nada. */
export function idDoLinkOpaco(chave: string, token: string): string | null {
  const [p, id = '', sig = ''] = token.split('.');
  if (p !== OPACO || !chave || !/^[A-Za-z0-9_-]{16,64}$/.test(id) || !sig) return null;
  const esperada = Buffer.from(assinaturaOpaca(chave, id), 'base64url');
  const recebida = Buffer.from(sig, 'base64url');
  return recebida.length === esperada.length && timingSafeEqual(recebida, esperada) ? id : null;
}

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
  // O que o link abre fica no banco, com quem pediu; o token leva só o id (achado 1.4).
  const id = randomBytes(18).toString('base64url');
  const registro: LinkDoPdf = {
    org, loja, semana, versao: pub.versao, ...(colab ? { colaboradorId: colab } : {}), nomeArquivo: n,
    pedidoPor: m.uid, para, criadoEm: Timestamp.fromDate(ctx.agora), expiraEm: Timestamp.fromMillis(expira * 1000),
  };
  await ctx.db.doc(`linksPdf/${id}`).set(registro);
  const token = assinarLinkOpaco(chave, id);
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

const VENCIDO = () => html(410, 'Este link venceu', 'Por segurança, o link da escala vale por pouco tempo. Peça um novo a quem enviou.');
const INVALIDO = () => html(403, 'Link inválido', 'Este link não abre a escala. Confira se ele chegou inteiro, ou peça um novo a quem enviou.');
const SEM_ACESSO = () => html(403, 'Link sem acesso', 'Quem enviou este link não tem mais acesso a esta escala. Peça um novo à loja.');

/** O conteúdo de um link opaco, conferido no banco: validade e se quem pediu ainda tem acesso à loja. */
async function conteudoDoLinkOpaco(db: Firestore, id: string, agora: Date): Promise<Conteudo | RespostaHttp> {
  const link = (await db.doc(`linksPdf/${id}`).get()).data() as LinkDoPdf | undefined;
  if (!link) return INVALIDO();
  if (agora.getTime() > link.expiraEm.toDate().getTime()) return VENCIDO();
  const m = (await db.doc(`orgs/${link.org}/members/${link.pedidoPor}`).get()).data() as Membro | undefined;
  if (!m?.ativo || !acessaLoja(m, link.loja)) return SEM_ACESSO();
  return { o: link.org, l: link.loja, s: link.semana, v: link.versao, ...(link.colaboradorId ? { c: link.colaboradorId } : {}), n: link.nomeArquivo, e: Math.floor(link.expiraEm.toDate().getTime() / 1000) };
}

/** Resposta do link: o PDF, ou uma página simples dizendo que venceu ou não vale. */
export async function responderLink(chave: string, balde: Balde, token: string, agora: Date, db: Firestore): Promise<RespostaHttp> {
  let conteudo: Conteudo;
  const id = idDoLinkOpaco(chave, token);
  if (id) {
    const r = await conteudoDoLinkOpaco(db, id, agora);
    if ('status' in r) return r;
    conteudo = r;
  } else {
    // Link antigo, de antes do achado 1.4: confere só a assinatura e a validade, e para de abrir quando vence.
    const r = conferirLink(chave, token, agora);
    if (!r.ok && r.motivo === 'vencido') return VENCIDO();
    if (!r.ok) return INVALIDO();
    conteudo = r.conteudo;
  }
  const { o, l, s, v, c, n } = conteudo;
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
