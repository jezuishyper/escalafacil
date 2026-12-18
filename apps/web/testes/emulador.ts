// Conexão do app com os emuladores, para testes que chamam as funções reais das telas
// (tests/regras/app-edicoes.test.ts). Usa o mesmo pacote firebase do app (o desta pasta), com
// um app do Firebase por pessoa: as regras do banco veem o uid dela (token falso do emulador).
// Não entra no app publicado: o Vite só empacota o que sai de src/main.ts.
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import type { Auth } from 'firebase/auth';
import { connectFirestoreEmulator, initializeFirestore, terminate } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions';
import type { FirebaseStorage } from 'firebase/storage';
import type { Conexao } from '../src/dados/firebase.js';

export const PROJETO_DE_TESTE = 'demo-escalafacil';
const REGIAO = 'southamerica-east1';

export type ConexaoDeTeste = Conexao & { fechar(): Promise<void> };

/**
 * Conexão de quem está logado (`uid`) com o emulador do Firestore em `firestore` (host:porta) e
 * com as funções em `funcoes` (host:porta). O app só lê `auth.currentUser.uid`.
 */
export function conectarNoEmulador(uid: string, firestore: string, funcoes: string): ConexaoDeTeste {
  const app: FirebaseApp = initializeApp({ projectId: PROJETO_DE_TESTE, apiKey: 'teste' }, `teste-${uid}-${Math.random().toString(36).slice(2)}`);
  const db = initializeFirestore(app, {});
  const [hostDb = '127.0.0.1', portaDb = '8080'] = firestore.split(':');
  connectFirestoreEmulator(db, hostDb, Number(portaDb), { mockUserToken: { sub: uid, user_id: uid } });
  const fns = getFunctions(app, REGIAO);
  const [hostFn = '127.0.0.1', portaFn = '5001'] = funcoes.split(':');
  connectFunctionsEmulator(fns, hostFn, Number(portaFn));
  return {
    db, funcoes: fns, emulador: true,
    auth: { currentUser: { uid } } as unknown as Auth,
    storage: undefined as unknown as FirebaseStorage,
    async fechar() { await terminate(db); await deleteApp(app); },
  };
}
