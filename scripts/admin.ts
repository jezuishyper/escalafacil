// Dá ou tira a permissão de admin da plataforma (custom claim admin: true) de uma conta.
// Uso: node admin.ts --destino emulador|dev|prod --email pessoa@exemplo.com [--remover]
// Se a conta não existir, cria e mostra o link para definir a senha (vale uma vez, expira em 1 hora).
// Produção (escalafacil-prod) só com --confirmo-producao, e só com o pedido explícito do Jezuis.
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const PROJETOS: Record<string, string> = {
  emulador: 'demo-escalafacil', dev: 'escalafacil-dev-44012',
  ...(process.argv.includes('--confirmo-producao') ? { prod: 'escalafacil-prod-83fed' } : {}),
};
const arg = (nome: string) => { const i = process.argv.indexOf(nome); return i >= 0 ? process.argv[i + 1] ?? '' : ''; };
const destino = arg('--destino');
const email = arg('--email').trim().toLowerCase();
const remover = process.argv.includes('--remover');
const projectId = PROJETOS[destino];
if (!projectId || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error('Use: node admin.ts --destino emulador|dev --email pessoa@exemplo.com [--remover]  (prod: --destino prod --confirmo-producao)');
  process.exit(1);
}
if (destino === 'emulador') process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';

const auth = getAuth(initializeApp({ projectId }));
let usuario = await auth.getUserByEmail(email).catch((e: { code?: string }) => {
  if (e.code === 'auth/user-not-found') return undefined;
  throw e;
});
let link = '';
if (!usuario) {
  if (remover) { console.warn('Essa conta não existe.'); process.exit(0); }
  usuario = await auth.createUser({ email });
  link = await auth.generatePasswordResetLink(email);
}
const { admin: _admin, ...outras } = usuario.customClaims ?? {};
await auth.setCustomUserClaims(usuario.uid, remover ? outras : { ...outras, admin: true });
console.warn(`${email} ${remover ? 'deixou de ser' : 'agora é'} admin da plataforma em ${projectId}.`);
if (link) console.warn(`Conta criada. Defina a senha por este link (vale uma vez, expira em 1 hora):\n${link}`);
console.warn('Vale no próximo login: se a pessoa já estiver logada, ela precisa sair e entrar de novo.');
