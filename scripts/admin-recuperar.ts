// Tira a verificação em duas etapas da conta de um admin da plataforma que perdeu o celular do
// aplicativo E os códigos de recuperação. Encerra as sessões e invalida os códigos que sobraram.
// Depois, o admin entra com a senha, ativa um aplicativo novo e gera códigos novos.
//
// Uso: node admin-recuperar.ts --destino emulador|dev --email pessoa@exemplo.com --motivo "por quê"
// Produção (escalafacil-prod): --destino prod --confirmo-producao, e só com o pedido explícito do Jezuis.
// Antes de rodar, confirme por outro canal (telefone, pessoalmente) que é mesmo a pessoa pedindo.
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { recuperarPeloScript } from './recuperacao-admin.ts';

const PROJETOS: Record<string, string> = {
  emulador: 'demo-escalafacil', dev: 'escalafacil-dev-44012',
  ...(process.argv.includes('--confirmo-producao') ? { prod: 'escalafacil-prod-83fed' } : {}),
};
const arg = (nome: string) => { const i = process.argv.indexOf(nome); return i >= 0 ? process.argv[i + 1] ?? '' : ''; };
const destino = arg('--destino');
const email = arg('--email').trim().toLowerCase();
const motivo = arg('--motivo').trim();
const projectId = PROJETOS[destino];
const USO = 'Use: node admin-recuperar.ts --destino emulador|dev --email pessoa@exemplo.com --motivo "por quê"  (prod: --destino prod --confirmo-producao)';
if (destino === 'prod' && !projectId) {
  console.error('Produção só com --confirmo-producao (e só com o pedido explícito do Jezuis).');
  process.exit(1);
}
if (!projectId || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { console.error(USO); process.exit(1); }
if (motivo.length < 5) { console.error('Escreva o motivo com --motivo (5 letras ou mais). Ele fica no histórico da conta.'); process.exit(1); }
if (destino === 'emulador') {
  process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';
  process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
}

const app = initializeApp({ projectId });
const auth = getAuth(app);
const usuario = await auth.getUserByEmail(email).catch(() => undefined);
if (!usuario) { console.error(`Não existe conta com ${email} em ${projectId}.`); process.exit(1); }
if (usuario.customClaims?.admin !== true) {
  console.error(`${email} não é admin da plataforma em ${projectId}. Este script é só para admins.`);
  process.exit(1);
}
const antes = usuario.multiFactor?.enrolledFactors.length ?? 0;
await recuperarPeloScript(getFirestore(app), auth, usuario.uid, motivo, new Date());
console.warn(`${email} em ${projectId}: ${antes ? `${antes} aplicativo(s) removido(s)` : 'a conta não tinha aplicativo'}, sessões encerradas e códigos invalidados.`);
console.warn('Agora a pessoa entra com a senha, ativa um aplicativo novo e gera códigos de recuperação novos (Painel do admin → Segurança).');
