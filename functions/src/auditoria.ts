// Caixa Auditoria: quem fez o quê, quando e em qual loja. Gravada só pelo servidor.
import { FieldValue, type DocumentData, type DocumentReference, type Firestore } from 'firebase-admin/firestore';

/** Transação ou lote: os dois sabem gravar um documento. */
type Escrita = { set(ref: DocumentReference, dados: DocumentData): unknown };

export type Registro = { quem: string; oQue: string; lojaId?: string; detalhes?: Record<string, unknown> };

/** Grava o registro junto com a mudança (na mesma transação ou lote). */
export function registrar(db: Firestore, escrita: Escrita, org: string, r: Registro): void {
  const ref = db.collection(`orgs/${org}/auditoria`).doc();
  escrita.set(ref, {
    quem: r.quem,
    oQue: r.oQue,
    quando: FieldValue.serverTimestamp(),
    ...(r.lojaId ? { lojaId: r.lojaId } : {}),
    ...(r.detalhes ? { detalhes: r.detalhes } : {}),
  });
}
