// Entrar, sair e recuperar a senha.
import {
  onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, type Unsubscribe, type User,
} from 'firebase/auth';
import { fb } from './firebase.js';

export type Usuario = { uid: string; email: string; nome: string; admin: boolean };

export function observarSessao(aoMudar: (u: Usuario | null) => void): Unsubscribe {
  return onAuthStateChanged(fb().auth, async (u: User | null) => {
    if (!u) { aoMudar(null); return; }
    const token = await u.getIdTokenResult();
    aoMudar({ uid: u.uid, email: u.email ?? '', nome: u.displayName ?? '', admin: token.claims.admin === true });
  });
}

export const entrar = async (email: string, senha: string): Promise<void> => {
  await signInWithEmailAndPassword(fb().auth, email.trim(), senha);
};
export const sair = (): Promise<void> => signOut(fb().auth);
/** Manda para o e-mail da pessoa um link para criar uma senha nova. */
export const esqueciSenha = (email: string): Promise<void> => sendPasswordResetEmail(fb().auth, email.trim());
