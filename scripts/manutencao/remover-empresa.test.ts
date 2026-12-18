// Testes do remover-empresa nos emuladores de Auth, Firestore e Storage (npm test -w scripts sobe os três).
// O script roda de verdade, num processo à parte, como seria rodado no prod.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const PROJETO = 'demo-escalafacil';
const HOST = process.env.FIRESTORE_EMULATOR_HOST ?? '';
const HOST_AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '';
const SCRIPT = fileURLToPath(new URL('./remover-empresa.ts', import.meta.url));

// A = a empresa a apagar; B = outra empresa, que fica inteira.
const DOCS: Record<string, Record<string, unknown>> = {
  'orgs/A': { nome: 'Santana de teste' },
  'orgs/A/members/so-a': { uid: 'so-a', papel: 'dono', email: 'so-a@teste.com', ativo: true },
  'orgs/A/members/nas-duas': { uid: 'nas-duas', papel: 'gerente', email: 'nas-duas@teste.com', ativo: true },
  'orgs/A/members/admin': { uid: 'admin', papel: 'dono', email: 'admin@teste.com', ativo: true },
  'orgs/A/members/admin-sem-claim': { uid: 'admin-sem-claim', papel: 'leitura', email: 'admin2@teste.com', ativo: true },
  'orgs/A/members/sem-conta': { uid: 'sem-conta', papel: 'gerente', email: 'sumiu@teste.com', ativo: false },
  'orgs/A/lojas/l1': { nome: 'Loja 1', cidade: 'Gravatá' },
  'orgs/A/lojas/l1/config/atual': { feriados: [] },
  'orgs/A/lojas/l1/colaboradores/c1': { nome: 'Pessoa 1' },
  'orgs/A/lojas/l1/colaboradores/c2': { nome: 'Pessoa 2' },
  'orgs/A/lojas/l1/documentos/c1': { telefone: '81900000001' },
  // Semana só com linhas: o documento da semana não existe, e as linhas também saem.
  'orgs/A/lojas/l1/semanas/2026-12-28/linhas/c1': { dias: [] },
  'orgs/A/auditoria/x': { acao: 'criou a empresa' },
  'assinaturas/A': { status: 'teste' },
  'linksPdf/la': { org: 'A', loja: 'l1' },
  'orgs/B': { nome: 'Outra empresa' },
  'orgs/B/members/so-b': { uid: 'so-b', papel: 'dono', email: 'so-b@teste.com', ativo: true },
  'orgs/B/members/nas-duas': { uid: 'nas-duas', papel: 'dono', email: 'nas-duas@teste.com', ativo: true },
  'orgs/B/lojas/l9': { nome: 'Loja 9' },
  'orgs/B/lojas/l9/colaboradores/c9': { nome: 'Pessoa 9' },
  'assinaturas/B': { status: 'ativa' },
  'linksPdf/lb': { org: 'B', loja: 'l9' },
  'regras/2026-12': { conjunto: 'CLT' },
  'feriados/nacional_2026': { ano: 2026 },
  'admins/admin-sem-claim': { recuperacao: 'x' },
};
const DE_A = Object.keys(DOCS).filter(c => c === 'orgs/A' || c.startsWith('orgs/A/') || c === 'assinaturas/A' || c === 'linksPdf/la');
const ARQUIVOS = ['orgs/A/lojas/l1/pdf/2026-12-28/v1/escala.pdf', 'orgs/A/lojas/l1/pdf/2026-12-28/v1/pessoas/c1.pdf', 'orgs/B/lojas/l9/pdf/2026-12-28/v1/escala.pdf'];
const CONTAS = ['so-a', 'nas-duas', 'admin', 'admin-sem-claim', 'so-b'];

let app: App;
let db: Firestore;
let auth: Auth;
const balde = () => getStorage(app).bucket();

function rodar(args: string[], env: Record<string, string> = {}) {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', env: { ...process.env, ...env }, timeout: 60_000 });
  return { status: r.status, saida: r.stdout + r.stderr, erro: r.stderr };
}

/** O que existe agora (documentos, arquivos e contas), com a hora da última gravação dos documentos. */
async function retrato() {
  const docs: Record<string, string | null> = {};
  for (const c of Object.keys(DOCS)) docs[c] = (await db.doc(c).get()).updateTime?.toDate().toISOString() ?? null;
  const arquivos: Record<string, boolean> = {};
  for (const a of ARQUIVOS) arquivos[a] = (await balde().file(a).exists())[0];
  const contas: Record<string, boolean> = {};
  for (const u of CONTAS) contas[u] = await auth.getUser(u).then(() => true, () => false);
  return { docs, arquivos, contas };
}

beforeAll(() => {
  if (!/^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(HOST) || !HOST_AUTH) {
    throw new Error(`Estes testes só rodam nos emuladores desta máquina (FIRESTORE_EMULATOR_HOST="${HOST}"). Use: npm test -w scripts`);
  }
  app = initializeApp({ projectId: PROJETO, storageBucket: `${PROJETO}.appspot.com` }, 'teste-remover-empresa');
  db = getFirestore(app);
  auth = getAuth(app);
});
afterAll(async () => { if (app) await deleteApp(app); });

beforeEach(async () => {
  expect((await fetch(`http://${HOST}/emulator/v1/projects/${PROJETO}/databases/(default)/documents`, { method: 'DELETE' })).ok).toBe(true);
  expect((await fetch(`http://${HOST_AUTH}/emulator/v1/projects/${PROJETO}/accounts`, { method: 'DELETE' })).ok).toBe(true);
  await balde().deleteFiles({ force: true });
  for (const [c, d] of Object.entries(DOCS)) await db.doc(c).set(d);
  for (const a of ARQUIVOS) await balde().file(a).save(Buffer.from('%PDF-teste'), { contentType: 'application/pdf' });
  for (const uid of CONTAS) await auth.createUser({ uid, email: uid === 'admin-sem-claim' ? 'admin2@teste.com' : `${uid}@teste.com` });
  await auth.setCustomUserClaims('admin', { admin: true });
});

describe('remover-empresa', () => {
  it('simulação (padrão): conta por caixa, lista os e-mails das contas e não apaga nada', async () => {
    const antes = await retrato();
    const r = rodar(['--destino', 'emulador', '--org', 'A']);
    expect(r.status, r.erro).toBe(0);
    expect(r.saida).toContain('"Santana de teste"');
    expect(r.saida).toContain('Firestore, dentro de orgs/A: 13 documento(s)');
    expect(r.saida).toContain('  lojas/{id}/colaboradores: 2');
    expect(r.saida).toContain('  lojas/{id}/semanas/{id}/linhas: 1');
    expect(r.saida).toContain('  members: 5');
    expect(r.saida).toContain('assinaturas/A: 1  linksPdf da empresa: 1');
    expect(r.saida).toContain('orgs/A/: 2 arquivo(s)');
    expect(r.saida).toContain('Contas do Auth que seriam apagadas: 1');
    expect(r.saida).toContain('so-a@teste.com');
    expect(r.saida).toMatch(/nas-duas@teste\.com .*membro de outra empresa \(B\)/);
    expect(r.saida).toMatch(/admin@teste\.com .*admin da plataforma/);
    expect(r.saida).toMatch(/admin2@teste\.com .*admin da plataforma/);
    expect(r.saida).toMatch(/sumiu@teste\.com .*não tem conta/);
    expect(r.saida).toContain('nada foi apagado');
    expect(r.saida).not.toContain('81900000001');
    expect(await retrato()).toEqual(antes);
  }, 60_000);

  it('com --aplicar: apaga só a empresa escolhida e as contas só dela', async () => {
    const antes = await retrato();
    const r = rodar(['--destino', 'emulador', '--org', 'A', '--aplicar']);
    expect(r.status, r.erro).toBe(0);
    expect(r.saida).toContain('APAGADO: orgs/A (13 documento(s)), assinatura 1, links 1, arquivos 2, contas 1.');
    const depois = await retrato();
    for (const c of Object.keys(DOCS)) {
      if (DE_A.includes(c)) expect(depois.docs[c], c).toBeNull();
      else expect(depois.docs[c], c).toBe(antes.docs[c]); // a outra empresa e a plataforma nem foram regravadas
    }
    expect(depois.arquivos).toEqual({ [ARQUIVOS[0] ?? '']: false, [ARQUIVOS[1] ?? '']: false, [ARQUIVOS[2] ?? '']: true });
    expect(depois.contas).toEqual({ 'so-a': false, 'nas-duas': true, admin: true, 'admin-sem-claim': true, 'so-b': true });
    // Nada ficou pendurado em orgs/A (nem semana sem documento).
    expect((await db.doc('orgs/A').listCollections()).length).toBe(0);
  }, 60_000);

  it('rodar de novo depois de apagar não acha mais nada', async () => {
    expect(rodar(['--destino', 'emulador', '--org', 'A', '--aplicar']).status).toBe(0);
    const antes = await retrato();
    const r = rodar(['--destino', 'emulador', '--org', 'A', '--aplicar']);
    expect(r.status, r.erro).toBe(0);
    expect(r.saida).toContain('Nada a apagar');
    expect(await retrato()).toEqual(antes);
  }, 60_000);

  it('sem --org: lista as empresas e não apaga nada', async () => {
    const antes = await retrato();
    const r = rodar(['--destino', 'emulador']);
    expect(r.status).toBe(1);
    expect(r.saida).toContain('Empresas em demo-escalafacil: 2');
    expect(r.saida).toContain('A  "Santana de teste"');
    expect(await retrato()).toEqual(antes);
  }, 60_000);

  // Sem emulador e com credenciais que não existem: mesmo se uma recusa falhar, o script não alcança o dev nem o prod.
  const longeDoProd = {
    FIRESTORE_EMULATOR_HOST: '', FIREBASE_AUTH_EMULATOR_HOST: '', FIREBASE_STORAGE_EMULATOR_HOST: '', STORAGE_EMULATOR_HOST: '',
    GOOGLE_APPLICATION_CREDENTIALS: 'credencial-que-nao-existe.json', APPDATA: 'pasta-que-nao-existe', CLOUDSDK_CONFIG: 'pasta-que-nao-existe', HOME: 'pasta-que-nao-existe',
  };
  it.each([
    ['sem destino', ['--org', 'A', '--aplicar'], {}, 'Destino recusado'],
    ['outro projeto', ['--destino', 'escalafacil-prod-83fed', '--org', 'A', '--aplicar'], {}, 'Destino recusado'],
    ['opção desconhecida', ['--destino', 'emulador', '--org', 'A', '--aplicar', '--tudo'], {}, 'Opção desconhecida'],
    ['--aplicar sem --org', ['--destino', 'emulador', '--aplicar'], {}, 'diga qual empresa'],
    ['id com barra', ['--destino', 'emulador', '--org', 'A/lojas', '--aplicar'], {}, 'Id de empresa recusado'],
    ['prod sem --confirmo-producao', ['--destino', 'prod', '--org', 'A', '--aplicar', '--confirmo-id', 'A'], longeDoProd, 'exige --confirmo-producao'],
    ['prod sem --confirmo-id', ['--destino', 'prod', '--org', 'A', '--aplicar', '--confirmo-producao'], longeDoProd, 'exige --confirmo-id'],
    ['prod com outro id em --confirmo-id', ['--destino', 'prod', '--org', 'A', '--aplicar', '--confirmo-producao', '--confirmo-id', 'B'], longeDoProd, 'exige --confirmo-id'],
    ['prod com o emulador ligado', ['--destino', 'prod', '--org', 'A', '--aplicar', '--confirmo-producao', '--confirmo-id', 'A'], {}, 'precisa estar vazio'],
    ['dev com o emulador ligado', ['--destino', 'dev', '--org', 'A', '--aplicar'], {}, 'precisa estar vazio'],
    ['emulador fora desta máquina', ['--destino', 'emulador', '--org', 'A', '--aplicar'], { FIRESTORE_EMULATOR_HOST: 'exemplo.com:8080' }, 'só fala com esta máquina'],
  ])('recusa: %s', async (_nome, args, env, motivo) => {
    const antes = await retrato();
    const r = rodar(args, env);
    expect(r.status).toBe(1);
    expect(r.erro).toContain(motivo);
    expect(r.saida).not.toContain('Projeto:'); // recusou antes de abrir qualquer projeto
    expect(await retrato()).toEqual(antes);
  }, 60_000);
});
