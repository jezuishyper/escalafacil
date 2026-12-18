// Testes do migrar-jornadas no emulador do Firestore (npm test -w scripts sobe o emulador).
// O script roda de verdade, num processo à parte, como seria rodado no escalafacil-dev.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const PROJETO = 'demo-escalafacil';
const HOST = process.env.FIRESTORE_EMULATOR_HOST ?? '';
const SCRIPT = fileURLToPath(new URL('./migrar-jornadas.ts', import.meta.url));
const S = '2027-01-04';
const J = 'orgs/piloto/jornadas';
const dia = (lojaId: string, data = '2027-01-09') => ({ data, lojaId, inicio: '07:00', fim: '15:20', pausaMin: 60 });
const jornada = (lojaBase: string, colaboradorId: string, dias = [dia('loja-2')]) =>
  ({ colaboradorId, lojaBase, semana: S, minutosPorLoja: Object.fromEntries(dias.map(d => [d.lojaId, 440])), dias });

/** Jornadas gravadas antes de cada teste e para onde cada uma deve ir (`vai`), ou nada se fica onde está. */
const SEMENTE: { caminho: string; dados: Record<string, unknown>; vai?: string }[] = [
  { caminho: `${J}/ana_${S}`, dados: jornada('loja-1', 'ana'), vai: `${J}/loja-1_ana_${S}` },
  { caminho: `orgs/outra/jornadas/bia_${S}`, dados: jornada('loja-9', 'bia', [dia('loja-8')]), vai: `orgs/outra/jornadas/loja-9_bia_${S}` },
  // Já na chave nova: não muda.
  { caminho: `${J}/loja-1_caio_${S}`, dados: jornada('loja-1', 'caio') },
  // Torta (sem loja base) e misturada (um dia na própria loja base): ficam para conferir à mão.
  { caminho: `${J}/dani_${S}`, dados: { colaboradorId: 'dani', semana: S, minutosPorLoja: {}, dias: [] } },
  { caminho: `${J}/eva_${S}`, dados: jornada('loja-2', 'eva', [dia('loja-2'), dia('loja-1', '2027-01-08')]) },
  // O id novo já existe: não junta.
  { caminho: `${J}/fabi_${S}`, dados: jornada('loja-1', 'fabi') },
  { caminho: `${J}/loja-1_fabi_${S}`, dados: jornada('loja-1', 'fabi', [dia('loja-3')]) },
  // Fora da caixa Jornadas: não muda.
  { caminho: `outros/x/jornadas/ana_${S}`, dados: jornada('loja-1', 'ana') },
];
const QUANTAS_MUDAM = SEMENTE.filter(s => s.vai).length;

let app: App;
let db: Firestore;

function rodar(args: string[], env: Record<string, string> = {}) {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', env: { ...process.env, ...env }, timeout: 60_000 });
  return { status: r.status, saida: r.stdout + r.stderr, erro: r.stderr };
}

/** Todas as jornadas que existem, com os dados. */
async function retrato() {
  const r = new Map<string, unknown>();
  for (const d of (await db.collectionGroup('jornadas').get()).docs) r.set(d.ref.path, d.data());
  return r;
}

beforeAll(() => {
  if (!/^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(HOST)) {
    throw new Error(`Estes testes só rodam no emulador desta máquina (FIRESTORE_EMULATOR_HOST="${HOST}"). Use: npm test -w scripts`);
  }
  app = initializeApp({ projectId: PROJETO }, 'teste-migrar-jornadas');
  db = getFirestore(app);
});
afterAll(async () => { if (app) await deleteApp(app); });

beforeEach(async () => {
  const r = await fetch(`http://${HOST}/emulator/v1/projects/${PROJETO}/databases/(default)/documents`, { method: 'DELETE' });
  expect(r.ok).toBe(true);
  for (const { caminho, dados } of SEMENTE) await db.doc(caminho).set(dados);
});

describe('migrar-jornadas', () => {
  it('simulação (padrão): conta o que mudaria e não grava nada', async () => {
    const antes = await retrato();
    const r = rodar(['--destino', 'emulador']);
    expect(r.status, r.erro).toBe(0);
    expect(r.saida).toContain(`A MUDAR: ${QUANTAS_MUDAM}`);
    expect(r.saida).toContain('para conferir à mão (não mudam): 3');
    expect(r.saida).toContain('nada foi gravado');
    expect(await retrato()).toEqual(antes);
  }, 60_000);

  it('com --aplicar: copia para a chave nova e apaga a antiga, sem mudar o conteúdo nem as outras', async () => {
    const antes = await retrato();
    const r = rodar(['--destino', 'emulador', '--aplicar']);
    expect(r.status, r.erro).toBe(0);
    expect(r.saida).toContain(`MUDADAS: ${QUANTAS_MUDAM}`);
    const depois = await retrato();
    for (const { caminho, dados, vai } of SEMENTE) {
      if (vai) {
        expect(depois.has(caminho), caminho).toBe(false);
        expect(depois.get(vai), vai).toEqual(dados);
      } else {
        expect(depois.get(caminho), caminho).toEqual(antes.get(caminho));
      }
    }
    expect(depois.size).toBe(antes.size);
  }, 60_000);

  it('rodar de novo depois de aplicar não muda mais nada', async () => {
    expect(rodar(['--destino', 'emulador', '--aplicar']).status).toBe(0);
    const antes = await retrato();
    const r = rodar(['--destino', 'emulador', '--aplicar']);
    expect(r.status, r.erro).toBe(0);
    expect(r.saida).toContain('MUDADAS: 0');
    expect(await retrato()).toEqual(antes);
  }, 60_000);

  it.each([
    ['sem destino', [] as string[], {}],
    ['produção pelo nome', ['--destino', 'prod', '--aplicar'], {}],
    ['produção pelo ID', ['--destino', 'escalafacil-prod-83fed', '--aplicar'], {}],
    ['opção desconhecida', ['--destino', 'emulador', '--aplicar', '--projeto', 'escalafacil-prod-83fed'], {}],
    ['dev com o emulador ligado', ['--destino', 'dev', '--aplicar'], {}],
    ['emulador fora desta máquina', ['--destino', 'emulador', '--aplicar'], { FIRESTORE_EMULATOR_HOST: 'exemplo.com:8080' }],
  ])('recusa: %s', async (_nome, args, env) => {
    const antes = await retrato();
    const r = rodar(args, env);
    expect(r.status).toBe(1);
    expect(r.erro.length).toBeGreaterThan(0);
    expect(r.saida).not.toContain('MUDADAS');
    expect(await retrato()).toEqual(antes);
  }, 60_000);
});
