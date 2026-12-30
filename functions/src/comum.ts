// Peças comuns das funções: quem está chamando, que papel tem, data de hoje e erros em português.
import { ehInicioDeSemana } from '@escalafacil/motor';
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import type { Auth } from 'firebase-admin/auth';
import { HttpsError } from 'firebase-functions/v2/https';
import type { Loja, Membro, Papel } from '@escalafacil/tipos';

/** Tudo que uma função precisa do mundo de fora: banco, autenticação, quem chamou e o relógio. */
export type Contexto = {
  db: Firestore;
  auth: Auth;
  /** uid de quem chamou (vazio = sem login). */
  uid: string;
  /** Admin da plataforma (custom claim admin: true). Não dá acesso às empresas. */
  admin: boolean;
  /** Entrou com a verificação em duas etapas nesta sessão (token com firebase.sign_in_second_factor). */
  segundoFator?: boolean;
  agora: Date;
  /** Endereço de onde veio a chamada (IP), para contar tentativas por quem tenta. Vazio quando não se sabe. */
  origem?: string;
  /** Manda e-mails do Firebase Auth (ex.: criar ou trocar a senha). Nos testes, um falso que anota. */
  correio?: Correio;
  /** Erros das funções (Cloud Monitoring). Não existe no emulador. */
  saude?: FonteDeSaude;
};

export type Correio = { linkDeSenha(email: string): Promise<void> };
/** Nome da função → quantos erros ela registrou entre `inicio` e `fim`. */
export type FonteDeSaude = { errosPorFuncao(inicio: Date, fim: Date): Promise<Record<string, number>> };

export const erro = (codigo: ConstructorParameters<typeof HttpsError>[0], mensagem: string, detalhes?: unknown): HttpsError =>
  new HttpsError(codigo, mensagem, detalhes);

export function exigirLogin(ctx: Contexto): string {
  if (!ctx.uid) throw erro('unauthenticated', 'Entre na sua conta para continuar.');
  return ctx.uid;
}

/** Data de hoje no fuso da loja (padrão: São Paulo), em ISO. */
export function hojeNoFuso(agora: Date, fuso = 'America/Sao_Paulo'): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit' }).format(agora);
}

/** Hora de agora no fuso da loja, como nos turnos ("07:00"). */
export function horaNoFuso(agora: Date, fuso = 'America/Sao_Paulo'): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: fuso, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(agora);
}

/**
 * Admin da plataforma que entrou com a verificação em duas etapas. Vale para todas as funções do
 * admin: sem o segundo fator, a senha sozinha não basta.
 */
export function exigirAdmin(ctx: Contexto): string {
  const uid = exigirLogin(ctx);
  if (!ctx.admin) throw erro('permission-denied', 'Só a equipe do EscalaFácil pode fazer isto.');
  if (!ctx.segundoFator) throw erro('permission-denied', 'Entre com a verificação em duas etapas para usar a área do admin.');
  return uid;
}

export function exigirEmail(valor: unknown): string {
  const email = exigirTexto(valor, 'o e-mail', 200).trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw erro('invalid-argument', 'E-mail inválido.');
  return email;
}

/**
 * Conta da pessoa pelo e-mail, para um convite. Se não existir, cria, e o Firebase manda para a caixa
 * dessa pessoa o e-mail de criar a senha. O link **nunca** volta para quem convida: com ele, quem
 * convida escolheria a senha da conta de outra pessoa (achado 3.1). Conta que já existia com o e-mail
 * confirmado não recebe nada: ela entra com a senha dela. Conta que existe **sem** o e-mail confirmado
 * pode ter sido criada por outra pessoa, pelo cadastro aberto do Auth, antes do convite (achado 6.1):
 * ela também recebe o link, e só quem abre o e-mail define a senha e confirma a conta. Em todos os
 * casos quem convida recebe a mesma resposta (achado 1.5), e a pessoa só ganha acesso quando aceitar
 * o convite com o e-mail confirmado (aceitarConvite).
 */
export async function contaPorEmail(ctx: Contexto, email: string, nome: string): Promise<{ uid: string }> {
  let conta: Awaited<ReturnType<Contexto['auth']['getUserByEmail']>> | undefined;
  try {
    conta = await ctx.auth.getUserByEmail(email);
  } catch (e) {
    if ((e as { code?: string }).code !== 'auth/user-not-found') throw e;
  }
  if (conta?.emailVerified) return { uid: conta.uid };
  if (!ctx.correio) throw erro('unavailable', 'O envio de e-mail não está disponível agora. Tente de novo em instantes.');
  const uid = conta?.uid ?? (await ctx.auth.createUser({ email, displayName: nome })).uid;
  await ctx.correio.linkDeSenha(email);
  return { uid };
}

/** O convite como fica guardado no membro até a pessoa aceitar. */
export const convitePendente = (nomeEmpresa: string, convidadoPor: string, agora: Date) =>
  ({ nomeEmpresa, convidadoPor, em: agora.toISOString() });

export const DATA_ISO =/^\d{4}-\d{2}-\d{2}$/;

export function exigirTexto(valor: unknown, campo: string, max = 120): string {
  if (typeof valor !== 'string' || !valor.trim() || valor.length > max) {
    throw erro('invalid-argument', `Preencha ${campo} (até ${max} caracteres).`);
  }
  return valor.trim();
}

export function exigirData(valor: unknown, campo: string): string {
  if (typeof valor !== 'string' || !DATA_ISO.test(valor) || Number.isNaN(Date.parse(`${valor}T12:00:00Z`))) {
    throw erro('invalid-argument', `${campo} precisa ser uma data no formato AAAA-MM-DD.`);
  }
  return valor;
}

export function exigirSemana(valor: unknown): string {
  const data = exigirData(valor, 'A semana');
  if (!ehInicioDeSemana(data)) throw erro('invalid-argument', 'A semana precisa começar num domingo.');
  return data;
}

type Leitor = Pick<Transaction, 'get'> | Firestore;
const ler = (fonte: Leitor, ref: FirebaseFirestore.DocumentReference) =>
  'runTransaction' in fonte ? ref.get() : (fonte as Transaction).get(ref);

/** Membro ativo da empresa, ou erro. */
export async function membroAtivo(ctx: Contexto, org: string, fonte: Leitor = ctx.db): Promise<Membro> {
  const uid = exigirLogin(ctx);
  const snap = await ler(fonte, ctx.db.doc(`orgs/${org}/members/${uid}`));
  const m = snap.data() as Membro | undefined;
  if (!m?.ativo) throw erro('permission-denied', 'Você não tem acesso a esta empresa.');
  return m;
}

export const acessaLoja = (m: Membro, loja: string): boolean => m.papel === 'dono' || m.lojas.includes(loja);

/** Gerente de turno: os turnos dele nesta loja. undefined = não é gerente de turno (vale a loja inteira). */
export const turnosDoGerente = (m: Membro, loja: string): string[] | undefined => (m.papel === 'gerente' ? m.turnosPorLoja?.[loja] : undefined);

/** Recusa o gerente de turno no que mexe na loja inteira (publicar, reabrir, atualizar a configuração da semana). */
export function recusarGerenteDeTurno(m: Membro, loja: string, oQue: string): void {
  if (turnosDoGerente(m, loja)) {
    throw erro('permission-denied', `Você cuida só de alguns turnos desta loja. ${oQue} é com o dono, o supervisor ou o gerente da loja inteira.`);
  }
}

/** Membro ativo com um dos papéis e acesso à loja (quando informada), ou erro. */
export async function exigirPapel(ctx: Contexto, org: string, papeis: Papel[], loja?: string, fonte: Leitor = ctx.db): Promise<Membro> {
  const m = await membroAtivo(ctx, org, fonte);
  if (!papeis.includes(m.papel)) throw erro('permission-denied', 'Seu papel não permite esta ação.');
  if (loja && !acessaLoja(m, loja)) throw erro('permission-denied', 'Você não tem acesso a esta loja.');
  return m;
}

/** Loja existente e com assinatura em dia (loja suspensa fica só em leitura). */
export async function lojaGravavel(ctx: Contexto, org: string, loja: string, fonte: Leitor = ctx.db): Promise<Loja> {
  const snap = await ler(fonte, ctx.db.doc(`orgs/${org}/lojas/${loja}`));
  const dados = snap.data() as Loja | undefined;
  if (!dados) throw erro('not-found', 'Loja não encontrada.');
  if (!['teste', 'ativa'].includes(dados.assinatura.status)) {
    throw erro('failed-precondition', dados.assinatura.status === 'cancelada'
      ? `A assinatura da loja ${dados.nome} foi cancelada: ela fica só para consulta.`
      : `A assinatura da loja ${dados.nome} está suspensa: ela fica só para consulta até ser regularizada.`);
  }
  return dados;
}
