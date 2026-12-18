// Entrar (com a verificação em duas etapas, para quem ativou), sair e recuperar a senha.
import {
  getMultiFactorResolver, multiFactor, onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signOut,
  TotpMultiFactorGenerator, type MultiFactorError, type MultiFactorResolver, type TotpSecret, type Unsubscribe, type User,
} from 'firebase/auth';
import { httpsCallable } from 'firebase/functions';
import { fb } from './firebase.js';

export type Usuario = {
  uid: string; email: string; nome: string; admin: boolean;
  /** Esta sessão entrou com o código do aplicativo autenticador. */
  duasEtapas: boolean;
  /** A conta já tem a verificação em duas etapas ativada. */
  temDuasEtapas: boolean;
};

export function observarSessao(aoMudar: (u: Usuario | null) => void): Unsubscribe {
  return onAuthStateChanged(fb().auth, async (u: User | null) => {
    if (!u) { aoMudar(null); return; }
    const token = await u.getIdTokenResult();
    aoMudar({
      uid: u.uid, email: u.email ?? '', nome: u.displayName ?? '', admin: token.claims.admin === true,
      duasEtapas: !!token.signInSecondFactor, temDuasEtapas: multiFactor(u).enrolledFactors.length > 0,
    });
  });
}

let resolvedor: MultiFactorResolver | undefined;

/** Entra com e-mail e senha. Devolve 'codigo' quando a conta pede o código do aplicativo autenticador. */
export const entrar = async (email: string, senha: string): Promise<'ok' | 'codigo'> => {
  resolvedor = undefined;
  try {
    await signInWithEmailAndPassword(fb().auth, email.trim(), senha);
    return 'ok';
  } catch (e) {
    if ((e as { code?: string }).code !== 'auth/multi-factor-auth-required') throw e;
    resolvedor = getMultiFactorResolver(fb().auth, e as MultiFactorError);
    return 'codigo';
  }
};

/** Segunda etapa do login: o código de 6 números do aplicativo autenticador. */
export async function confirmarCodigo(codigo: string): Promise<void> {
  const dica = resolvedor?.hints.find(h => h.factorId === TotpMultiFactorGenerator.FACTOR_ID);
  if (!resolvedor || !dica) throw Object.assign(new Error('Entre de novo com a senha.'), { code: 'auth/sem-segunda-etapa' });
  await resolvedor.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(dica.uid, codigo.replace(/\D/g, '')));
  resolvedor = undefined;
}

/**
 * Perdeu o celular do aplicativo: um código de recuperação (vale uma vez) tira o aplicativo da conta.
 * Depois a pessoa entra só com a senha e ativa um aplicativo novo. Devolve quantos códigos ainda valem.
 */
export async function usarCodigoDeRecuperacao(email: string, codigo: string): Promise<number> {
  const r = await httpsCallable<object, { restantes: number }>(fb().funcoes, 'recuperarDuasEtapas')({ email: email.trim(), codigo });
  resolvedor = undefined;
  return r.data.restantes;
}

/** Começa a ativar as duas etapas: a chave e o endereço do QR code para o aplicativo autenticador. */
export async function prepararDuasEtapas(): Promise<{ segredo: TotpSecret; chave: string; endereco: string }> {
  const u = fb().auth.currentUser;
  if (!u) throw new Error('Sem login.');
  const segredo = await TotpMultiFactorGenerator.generateSecret(await multiFactor(u).getSession());
  return { segredo, chave: segredo.secretKey, endereco: segredo.generateQrCodeUrl(u.email ?? '', 'EscalaFácil') };
}

/** Termina de ativar com o primeiro código que o aplicativo mostrou. */
export async function ativarDuasEtapas(segredo: TotpSecret, codigo: string): Promise<void> {
  const u = fb().auth.currentUser;
  if (!u) throw new Error('Sem login.');
  await multiFactor(u).enroll(TotpMultiFactorGenerator.assertionForEnrollment(segredo, codigo.replace(/\D/g, '')), 'Aplicativo autenticador');
}
export const sair = (): Promise<void> => signOut(fb().auth);
/** Manda para o e-mail da pessoa um link para criar uma senha nova. */
export const esqueciSenha = (email: string): Promise<void> => sendPasswordResetEmail(fb().auth, email.trim());
