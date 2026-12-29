// Caixa admins/{uid}: códigos de recuperação da verificação em duas etapas do admin da plataforma.
// Perdeu o celular do aplicativo? Um código (vale uma vez) tira o aplicativo da conta; a senha
// continua sendo pedida, e o app pede para ativar um aplicativo novo. Sem os códigos, só o script
// scripts/admin-recuperar.ts (scripts/recuperacao-admin.ts), rodado por quem tem acesso ao projeto.
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import type { Auth } from 'firebase-admin/auth';
import type { CodigosDeRecuperacao, EventoDaRecuperacao, RecuperacaoDoAdmin } from '@escalafacil/tipos';
import { erro, exigirAdmin, exigirEmail, exigirTexto, type Contexto } from './comum.js';

export const QUANTOS_CODIGOS = 10;
/** Códigos errados por origem (IP) em 1 hora. */
export const FALHAS_PERMITIDAS = 5;
/** Códigos errados da conta em 1 hora, somando as origens: segura quem tenta de muitos endereços. */
export const FALHAS_DA_CONTA = 30;
const ESPERA_MS = 60 * 60 * 1000;
/** A origem vira um hash curto, ligado à conta: o IP não fica gravado. */
const chaveDaOrigem = (uid: string, origem: string) => createHash('sha256').update(`${uid}:${origem || 'sem-origem'}`).digest('hex').slice(0, 16);
/** Sem letras que se confundem (0/O, 1/I/L). 10 letras desse alfabeto ≈ 50 bits por código. */
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const INVALIDO = 'Código de recuperação inválido.';

const caminho = (uid: string) => `admins/${uid}`;
/** Código como a pessoa digitar (minúsculas, espaços, traço) → só as letras do alfabeto. */
export const normalizar = (codigo: string) => codigo.toUpperCase().replace(/[^A-Z0-9]/g, '');
export const hashDoCodigo = (uid: string, codigo: string) => createHash('sha256').update(`${uid}:${normalizar(codigo)}`).digest('hex');
const iguais = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

function codigoNovo(): string {
  const letras = Array.from({ length: 10 }, () => ALFABETO[randomInt(ALFABETO.length)]).join('');
  return `${letras.slice(0, 5)}-${letras.slice(5)}`;
}

const evento = (quando: Timestamp, e: EventoDaRecuperacao, motivo?: string) => ({ quando, evento: e, ...(motivo ? { motivo } : {}) });

function situacao(r: RecuperacaoDoAdmin | undefined): CodigosDeRecuperacao {
  const codigos = r?.codigos ?? [];
  return {
    restantes: codigos.filter(c => !c.usadoEm).length,
    total: codigos.length,
    ...(r?.geradosEm ? { geradosEm: r.geradosEm.toDate().toISOString() } : {}),
  };
}

/**
 * adminCodigos: { gerar?: true }. Sem `gerar`, diz quantos códigos ainda valem. Com `gerar`, troca
 * todos por 10 novos e devolve os códigos uma única vez (os antigos deixam de valer).
 */
export async function codigosDoAdmin(ctx: Contexto, dados: Record<string, unknown>): Promise<CodigosDeRecuperacao> {
  const uid = exigirAdmin(ctx);
  const ref = ctx.db.doc(caminho(uid));
  if (dados.gerar !== true) return situacao((await ref.get()).data() as RecuperacaoDoAdmin | undefined);
  const codigos = Array.from({ length: QUANTOS_CODIGOS }, codigoNovo);
  const agora = Timestamp.fromDate(ctx.agora);
  await ref.set({
    codigos: codigos.map(c => ({ hash: hashDoCodigo(uid, c) })),
    geradosEm: agora,
    historico: FieldValue.arrayUnion(evento(agora, 'gerou-codigos')),
    tentativas: FieldValue.delete(),
  }, { merge: true });
  return { restantes: codigos.length, total: codigos.length, geradosEm: ctx.agora.toISOString(), codigos };
}

/** Tira todos os segundos fatores da conta e encerra as sessões abertas. */
export async function removerSegundoFator(auth: Auth, uid: string): Promise<void> {
  await auth.updateUser(uid, { multiFactor: { enrolledFactors: null } });
  await auth.revokeRefreshTokens(uid);
}

/**
 * recuperarDuasEtapas: { email, codigo }. Não precisa de login (quem perdeu o celular não consegue
 * entrar). Resposta igual para e-mail que não existe, que não é admin ou código errado, para não
 * revelar quem é admin. Código certo: marca como usado, tira o aplicativo da conta e encerra as sessões.
 */
export async function recuperarDuasEtapas(ctx: Contexto, dados: Record<string, unknown>): Promise<{ restantes: number }> {
  const email = exigirEmail(dados.email);
  const codigo = normalizar(exigirTexto(dados.codigo, 'o código de recuperação', 40));
  const usuario = await ctx.auth.getUserByEmail(email).catch(() => undefined);
  if (!usuario || usuario.customClaims?.admin !== true || codigo.length !== 10) {
    hashDoCodigo('ninguem', codigo); // mesmo trabalho do caminho certo
    throw erro('permission-denied', INVALIDO);
  }
  const uid = usuario.uid;
  const ref = ctx.db.doc(caminho(uid));
  const agora = Timestamp.fromDate(ctx.agora);
  const origem = chaveDaOrigem(uid, ctx.origem ?? '');
  const resultado = await ctx.db.runTransaction(async tx => {
    const r = (await tx.get(ref)).data() as RecuperacaoDoAdmin | undefined;
    if (!r) return { ok: false as const };
    const vale = (x?: { desde: { toDate(): Date } }) => !!x && ctx.agora.getTime() - x.desde.toDate().getTime() < ESPERA_MS;
    const t = vale(r.tentativas) ? r.tentativas : undefined;
    // Só as origens da última hora ficam gravadas.
    const porOrigem = Object.fromEntries(Object.entries(r.porOrigem ?? {}).filter(([, x]) => vale(x)));
    const daOrigem = porOrigem[origem];
    // Bloqueado responde igual a código errado, sem conferir o código: não revela que o e-mail é do admin (achado 6.3).
    if ((t?.falhas ?? 0) >= FALHAS_DA_CONTA || (daOrigem?.falhas ?? 0) >= FALHAS_PERMITIDAS) return { ok: false as const };
    const hash = hashDoCodigo(uid, codigo);
    const i = r.codigos.findIndex(c => !c.usadoEm && iguais(c.hash, hash));
    if (i < 0) {
      porOrigem[origem] = { falhas: (daOrigem?.falhas ?? 0) + 1, desde: daOrigem?.desde ?? agora };
      tx.set(ref, { tentativas: { falhas: (t?.falhas ?? 0) + 1, desde: t?.desde ?? agora }, porOrigem }, { merge: true });
      return { ok: false as const };
    }
    const codigos = r.codigos.map((c, j) => (j === i ? { ...c, usadoEm: agora } : c));
    tx.set(ref, { codigos, tentativas: FieldValue.delete(), porOrigem: FieldValue.delete(), historico: FieldValue.arrayUnion(evento(agora, 'usou-codigo')) }, { merge: true });
    return { ok: true as const, restantes: codigos.filter(c => !c.usadoEm).length };
  });
  if (!resultado.ok) throw erro('permission-denied', INVALIDO);
  await removerSegundoFator(ctx.auth, uid);
  return { restantes: resultado.restantes };
}
