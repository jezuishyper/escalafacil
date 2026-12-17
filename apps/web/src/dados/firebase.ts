// Conexão com o Firebase. Nenhuma chave no código:
// - no ar (Hosting), a configuração pública vem de /__/firebase/init.json, servida pelo próprio Hosting;
// - na máquina (npm run dev), o app usa os emuladores com o projeto de demonstração.
import { initializeApp, type FirebaseOptions } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';
import {
  connectFirestoreEmulator, initializeFirestore, persistentLocalCache, persistentMultipleTabManager, type Firestore,
} from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, type Functions } from 'firebase/functions';
import { connectStorageEmulator, getStorage, type FirebaseStorage } from 'firebase/storage';

export type Conexao = { auth: Auth; db: Firestore; funcoes: Functions; storage: FirebaseStorage; emulador: boolean };

const REGIAO = 'southamerica-east1';
let conexao: Conexao | undefined;

async function configuracao(): Promise<{ opcoes: FirebaseOptions; emulador: boolean }> {
  if (import.meta.env.DEV) return { opcoes: { projectId: 'demo-escalafacil', apiKey: 'demo', authDomain: 'localhost' }, emulador: true };
  const r = await fetch('/__/firebase/init.json');
  if (!r.ok) throw new Error('Não foi possível carregar a configuração do Firebase.');
  return { opcoes: await r.json() as FirebaseOptions, emulador: false };
}

export async function conectar(): Promise<Conexao> {
  if (conexao) return conexao;
  const { opcoes, emulador } = await configuracao();
  const app = initializeApp(opcoes);
  const auth = getAuth(app);
  auth.languageCode = 'pt';
  // Cache offline: a escala abre sem internet e as mudanças sobem quando a conexão volta.
  const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  const funcoes = getFunctions(app, REGIAO);
  const storage = getStorage(app);
  if (emulador) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    connectFunctionsEmulator(funcoes, '127.0.0.1', 5001);
    connectStorageEmulator(storage, '127.0.0.1', 9199);
  }
  conexao = { auth, db, funcoes, storage, emulador };
  return conexao;
}

export function fb(): Conexao {
  if (!conexao) throw new Error('Firebase ainda não conectado.');
  return conexao;
}
