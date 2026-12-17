// Recuperação das duas etapas do admin pelo script (quem tem acesso ao projeto no Google Cloud).
// Para quando o admin perdeu o celular do aplicativo E os códigos de recuperação.
// Mesma caixa admins/{uid} que functions/src/recuperacao.ts usa.
import type { Auth } from 'firebase-admin/auth';
import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';

/** Tira o aplicativo da conta, encerra as sessões, invalida os códigos e guarda o motivo no histórico. */
export async function recuperarPeloScript(db: Firestore, auth: Auth, uid: string, motivo: string, agora: Date): Promise<void> {
  await auth.updateUser(uid, { multiFactor: { enrolledFactors: null } });
  await auth.revokeRefreshTokens(uid);
  await db.doc(`admins/${uid}`).set({
    codigos: [], tentativas: FieldValue.delete(),
    historico: FieldValue.arrayUnion({ quando: Timestamp.fromDate(agora), evento: 'script', motivo }),
  }, { merge: true });
}
