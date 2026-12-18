// Ambiente dos testes das funções: Admin SDK nos emuladores de Auth e Firestore, relógio fixo.
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import type { HttpsError } from 'firebase-functions/v2/https';
import { expect } from 'vitest';
import { REGRAS } from '../../scripts/sementes/regras.ts';
import { FERIADOS } from '../../scripts/sementes/feriados.ts';
import type { Contexto } from '../src/comum.js';
import { aceitarConvite } from '../src/membros.js';

export const PROJETO = 'demo-escalafacil';
if (!getApps().length) initializeApp({ projectId: PROJETO, storageBucket: `${PROJETO}.appspot.com` });
export const db = getFirestore();
export const auth = getAuth();
/** Storage do emulador (PDFs). */
export const balde = getStorage().bucket();

/** Quarta, 16/12/2026, meio-dia em São Paulo. */
export const AGORA = new Date('2026-12-16T15:00:00Z');
/** E-mails de criar a senha que as funções mandaram (o correio falso dos testes anota em vez de enviar). */
export const emailsEnviados: string[] = [];
const correioDeTeste = { linkDeSenha: async (email: string) => { emailsEnviados.push(email); } };
export const ctx = (uid: string, agora = AGORA, admin = false): Contexto => ({ db, auth, uid, admin, agora, correio: correioDeTeste });
/** Admin da plataforma (claim admin: true) que entrou com a verificação em duas etapas. */
export const ctxAdmin = (extra: Partial<Contexto> = {}): Contexto => ({ ...ctx('admin', AGORA, true), segundoFator: true, ...extra });
/** Admin que entrou só com a senha (sem o segundo fator). */
export const ctxAdminSemDuasEtapas = (): Contexto => ctx('admin', AGORA, true);

export async function limpar(): Promise<void> {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  const hostAuth = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  if (!host || !hostAuth) throw new Error('Rode com os emuladores: npm test -w functions');
  await fetch(`http://${host}/emulator/v1/projects/${PROJETO}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${hostAuth}/emulator/v1/projects/${PROJETO}/accounts`, { method: 'DELETE' });
  emailsEnviados.length = 0;
  const lote = db.batch();
  REGRAS.forEach(r => lote.set(db.doc(`regras/${r.id}`), r));
  Object.entries(FERIADOS).forEach(([id, f]) => lote.set(db.doc(`feriados/${id}`), f));
  await lote.commit();
}

/**
 * A pessoa aceita o convite da empresa, como faria ao entrar (convites e cadastro nascem pendentes). Antes, o
 * e-mail fica confirmado, como fica quando ela cria a senha pelo link do convite (achado 6.1).
 */
export async function aceitar(uid: string, org: string) {
  await auth.updateUser(uid, { emailVerified: true });
  return aceitarConvite(ctx(uid), { org });
}

/** Conta de uma pessoa que já usa o sistema: o e-mail dela está confirmado. */
export async function usuario(uid: string, email = `${uid}@teste.com`): Promise<string> {
  await auth.createUser({ uid, email, displayName: uid, emailVerified: true });
  return uid;
}

/** Espera que a promessa falhe com o código e (opcional) um trecho da mensagem. */
export async function falha(p: Promise<unknown>, codigo: string, trecho?: string): Promise<HttpsError> {
  let erro: unknown;
  await p.then(() => { throw new Error(`Esperava erro "${codigo}", mas deu certo.`); }, e => { erro = e; });
  const e = erro as HttpsError;
  expect(e.code).toBe(codigo);
  if (trecho) expect(e.message).toContain(trecho);
  return e;
}

export const T = (turnoId = 'manha') => ({ tipo: 'TURNO' as const, turnoId });
export const F = { tipo: 'FOLGA' as const, turnoId: '' };
