// Só para os testes no emulador (tests/regras): uma conexão por pessoa, com a versão do Firebase que o
// app usa. O login é simulado, mas as regras do banco valem como no app.
import { deleteApp, initializeApp } from 'firebase/app';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';

let quantas = 0;
export function conectarComo(uid: string, host: string, porta: number) {
  const app = initializeApp({ projectId: 'demo-escalafacil', apiKey: 'demo' }, `${uid}-${++quantas}`);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, host, porta, { mockUserToken: { sub: uid } });
  return { db, auth: { currentUser: { uid } }, fechar: () => deleteApp(app) };
}
