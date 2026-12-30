// Testes do semanas-no-domingo no emulador do Firestore (npm test -w scripts sobe o emulador).
// O script roda de verdade, num processo à parte, como seria rodado no projeto.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const PROJETO = 'demo-escalafacil';
const HOST = process.env.FIRESTORE_EMULATOR_HOST ?? '';
const SCRIPT = fileURLToPath(new URL('./semanas-no-domingo.ts', import.meta.url));
const L = 'orgs/A/lojas/l1';
const F = { tipo: 'FOLGA', turnoId: '' };
const T = (turnoId: string) => ({ tipo: 'TURNO', turnoId });
const M = { tipo: 'TURNO', turnoId: 'm', manual: true };
const X = { tipo: 'AUSENCIA', turnoId: '' };
/** Cada dia com um turno próprio (o nome diz a semana e o dia), para ver que nenhum dia mudou de data. */
const semana = (s: string) => ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'].map(d => T(`${s}-${d}`));
const linha = (dias: unknown[], ausencias: unknown[] = []) => ({ dias, ausencias, versao: 4, atualizadoPor: 'g1' });
const rascunho = { status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' };
const publicada = { status: 'publicada', versao: 2, pacoteUsado: 'p', publicadaPor: 'g1', retrato: { ferias: {} } };

const SEMENTE: Record<string, Record<string, unknown>> = {
  'orgs/A': { nome: 'Empresa Secreta' }, [L]: { nome: 'Loja Secreta' },
  [`${L}/semanas/2026-12-21`]: publicada,
  [`${L}/semanas/2026-12-21/linhas/ana`]: linha(semana('a')),
  [`${L}/semanas/2026-12-28`]: publicada,
  [`${L}/semanas/2026-12-28/linhas/ana`]: linha(semana('b')),
  [`${L}/semanas/2026-12-28/linhas/bia`]: linha([M, F, X, F, F, F, X], [{ dia: 2, motivo: 'Atestado' }, { dia: 6, motivo: 'Curso' }]),
  [`${L}/semanas/2027-01-04`]: rascunho,
  [`${L}/semanas/2027-01-04/linhas/bia`]: linha([F, F, F, F, F, M, F]),
  [`${L}/publicacoes/2026-12-28_v2`]: { semana: '2026-12-28', versao: 2 },
  // Sem a semana de antes: o domingo entra como folga.
  [`${L}/semanas/2027-02-01`]: rascunho,
  [`${L}/semanas/2027-02-01/linhas/ana`]: linha(semana('c')),
  // O destino já existe, feito por alguém no sistema novo: não mexe.
  [`${L}/semanas/2027-03-01`]: rascunho,
  [`${L}/semanas/2027-02-28`]: { ...rascunho, criadaPor: 'g1' },
};

let app: App;
let db: Firestore;
function rodar(args: string[], env: Record<string, string> = {}) {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', env: { ...process.env, ...env }, timeout: 60_000 });
  return { status: r.status, saida: r.stdout + r.stderr };
}
/** Tudo o que há nas semanas e publicações da loja. */
async function retrato(): Promise<Record<string, unknown>> {
  const r: Record<string, unknown> = {};
  for (const c of ['semanas', 'linhas', 'publicacoes']) for (const d of (await db.collectionGroup(c).get()).docs) r[d.ref.path] = d.data();
  return r;
}

beforeAll(() => {
  if (!/^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(HOST)) throw new Error(`Estes testes só rodam no emulador desta máquina (FIRESTORE_EMULATOR_HOST="${HOST}"). Use: npm test -w scripts`);
  app = initializeApp({ projectId: PROJETO }, 'teste-semanas-no-domingo');
  db = getFirestore(app);
});
afterAll(async () => { if (app) await deleteApp(app); });
beforeEach(async () => {
  await fetch(`http://${HOST}/emulator/v1/projects/${PROJETO}/databases/(default)/documents`, { method: 'DELETE' });
  await Promise.all(Object.entries(SEMENTE).map(([caminho, dados]) => db.doc(caminho).set(dados)));
});

describe('semanas-no-domingo', () => {
  it('sem --aplicar só conta; nunca mostra nome nem id', async () => {
    const antes = await retrato();
    const r = rodar(['--destino', 'emulador']);
    expect(r.status).toBe(0);
    expect(r.saida).toContain('A CONVERTER: 3 semana(s). Para conferir à mão: 1.');
    expect(r.saida).toContain('2026-12-28 (publicada, versão 2) → 2026-12-27 (rascunho): 2 pessoas, 1 trabalham no domingo 27/12');
    expect(r.saida).toContain('o domingo 2027-01-10 fica só na semana antiga');
    expect(r.saida).not.toMatch(/Secreta|\bana\b|\bbia\b|orgs\//);
    expect(await retrato()).toEqual(antes);
  });

  it('com --aplicar, cada dia fica na mesma data; o antigo continua guardado', async () => {
    const antes = await retrato();
    expect(rodar(['--destino', 'emulador', '--aplicar']).status).toBe(0);
    const depois = await retrato();
    const nova = (s: string, id: string) => depois[`${L}/semanas/${s}/linhas/${id}`] as { dias: unknown[]; ausencias: unknown[] };
    expect(nova('2026-12-27', 'ana').dias).toEqual([T('a-dom'), ...semana('b').slice(0, 6)]);
    expect(nova('2026-12-27', 'bia')).toEqual({ dias: [F, M, F, X, F, F, F], ausencias: [{ dia: 3, motivo: 'Atestado' }], versao: 1, atualizadoPor: 'semanas-no-domingo' });
    expect(nova('2027-01-03', 'bia')).toMatchObject({ dias: [X, F, F, F, F, F, M], ausencias: [{ dia: 0, motivo: 'Curso' }] });
    expect(nova('2027-01-31', 'ana').dias).toEqual([F, ...semana('c').slice(0, 6)]);
    for (const s of ['2026-12-27', '2027-01-03', '2027-01-31']) {
      expect(depois[`${L}/semanas/${s}`]).toMatchObject({ status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' });
    }
    // Nada do que havia mudou, fora o status dos rascunhos convertidos.
    for (const [caminho, dados] of Object.entries(antes)) {
      const convertida = [`${L}/semanas/2027-01-04`, `${L}/semanas/2027-02-01`].includes(caminho);
      expect(depois[caminho]).toEqual(convertida ? { ...(dados as object), status: 'convertida' } : dados);
    }
    expect(Object.keys(depois)).toHaveLength(Object.keys(antes).length + 3 + 4);
  });

  it('rodar de novo não muda nada, nem o que já foi mexido na semana nova', async () => {
    rodar(['--destino', 'emulador', '--aplicar']);
    await db.doc(`${L}/semanas/2026-12-27/linhas/ana`).update({ versao: 2, atualizadoPor: 'g1' });
    const antes = await retrato();
    const r = rodar(['--destino', 'emulador', '--aplicar']);
    expect(r.saida).toContain('CONVERTIDAS: 0 semana(s). Para conferir à mão: 1.');
    expect(await retrato()).toEqual(antes);
  });

  it('destino errado, opção desconhecida e prod sem confirmar: recusa sem abrir o banco', () => {
    expect(rodar([]).saida).toContain('Destino recusado');
    expect(rodar(['--destino', 'producao']).status).toBe(1);
    expect(rodar(['--destino', 'emulador', '--gravar']).saida).toContain('Opção desconhecida');
    expect(rodar(['--destino', 'prod', '--aplicar'], { FIRESTORE_EMULATOR_HOST: '' }).saida).toContain('exige --confirmo-producao');
    expect(rodar(['--destino', 'prod']).saida).toContain('precisa estar vazio');
    expect(rodar(['--destino', 'emulador'], { FIRESTORE_EMULATOR_HOST: 'banco.exemplo.com:8080' }).status).toBe(1);
  }, 30_000);
});
