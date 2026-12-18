// Testes do remover-cpf-invalido no emulador do Firestore (npm test -w scripts sobe o emulador).
// O script roda de verdade, num processo à parte, como seria rodado no escalafacil-dev.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { digitosVerificadoresCpf } from '@escalafacil/motor';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const PROJETO = 'demo-escalafacil';
const HOST = process.env.FIRESTORE_EMULATOR_HOST ?? '';
const SCRIPT = fileURLToPath(new URL('./remover-cpf-invalido.ts', import.meta.url));

// Nenhum CPF válido escrito no código: calculado na hora a partir de 9 números.
const cpfDeTeste = (base: string) => base + digitosVerificadoresCpf(base);
const CPF_VALIDO = cpfDeTeste('274163905');
const CPF_DIGITO_ERRADO = CPF_VALIDO.slice(0, 10) + String((Number(CPF_VALIDO[10]) + 1) % 10);

const L1 = 'orgs/piloto/lojas/loja-1';
const L2 = 'orgs/outra/lojas/loja-9';
/** Documentos gravados antes de cada teste. Os marcados com `apaga` perdem só o campo cpf. */
const SEMENTE: { caminho: string; dados: Record<string, unknown>; apaga?: true }[] = [
  { caminho: `${L1}/documentos/c-digito`, dados: { cpf: CPF_DIGITO_ERRADO, telefone: '81900000001', extra: { a: 1 } }, apaga: true },
  { caminho: `${L1}/documentos/c-repetido`, dados: { cpf: '11111111111', telefone: '81900000002' }, apaga: true },
  { caminho: `${L1}/documentos/c-pontos`, dados: { cpf: '123.456.789-00' }, apaga: true },
  { caminho: `${L1}/documentos/c-vazio`, dados: { cpf: '', telefone: '81900000003' }, apaga: true },
  { caminho: `${L2}/documentos/c-outra-empresa`, dados: { cpf: '12345678900', telefone: '81900000004' }, apaga: true },
  { caminho: `${L1}/documentos/c-valido`, dados: { cpf: CPF_VALIDO, telefone: '81900000005' } },
  { caminho: `${L1}/documentos/c-sem-cpf`, dados: { telefone: '81900000006' } },
  // Fora da caixa Documentos: nem com CPF inválido muda.
  { caminho: `${L1}/colaboradores/c-digito`, dados: { nome: 'Pessoa de teste', cpf: CPF_DIGITO_ERRADO } },
  { caminho: 'outros/x/documentos/y', dados: { cpf: CPF_DIGITO_ERRADO } },
  { caminho: 'orgs/piloto', dados: { nome: 'Empresa de teste', cpf: CPF_DIGITO_ERRADO } },
];
const QUANTOS_APAGA = SEMENTE.filter(s => s.apaga).length;

let app: App;
let db: Firestore;

function rodar(args: string[], env: Record<string, string> = {}) {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], {
    encoding: 'utf8', env: { ...process.env, ...env }, timeout: 60_000,
  });
  return { status: r.status, saida: r.stdout + r.stderr, erro: r.stderr };
}

/** Dados e hora da última gravação de cada documento da semente. */
async function retrato() {
  const r = new Map<string, { dados: Record<string, unknown> | undefined; gravadoEm: string | undefined }>();
  for (const { caminho } of SEMENTE) {
    const s = await db.doc(caminho).get();
    r.set(caminho, { dados: s.data(), gravadoEm: s.updateTime?.toDate().toISOString() });
  }
  return r;
}

beforeAll(() => {
  if (!/^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(HOST)) {
    throw new Error(`Estes testes só rodam no emulador desta máquina (FIRESTORE_EMULATOR_HOST="${HOST}"). Use: npm test -w scripts`);
  }
  app = initializeApp({ projectId: PROJETO }, 'teste-remover-cpf');
  db = getFirestore(app);
});
afterAll(async () => { if (app) await deleteApp(app); });

beforeEach(async () => {
  const r = await fetch(`http://${HOST}/emulator/v1/projects/${PROJETO}/databases/(default)/documents`, { method: 'DELETE' });
  expect(r.ok).toBe(true);
  for (const { caminho, dados } of SEMENTE) await db.doc(caminho).set(dados);
});

describe('remover-cpf-invalido', () => {
  it('simulação (padrão): conta o que mudaria e não grava nada', async () => {
    const antes = await retrato();
    const r = rodar(['--destino', 'emulador']);
    expect(r.status, r.erro).toBe(0);
    expect(r.saida).toContain(`A MUDAR: ${QUANTOS_APAGA}`);
    expect(r.saida).toContain('nada foi gravado');
    expect(r.saida).toContain(`${L1}: 4`);
    expect(r.saida).toContain(`${L2}: 1`);
    expect(await retrato()).toEqual(antes);
  }, 60_000);

  it('com --aplicar: apaga o cpf inválido, mantém o válido e não toca em outros campos nem documentos', async () => {
    const antes = await retrato();
    const r = rodar(['--destino', 'emulador', '--aplicar']);
    expect(r.status, r.erro).toBe(0);
    expect(r.saida).toContain(`APAGADOS: ${QUANTOS_APAGA}`);
    const depois = await retrato();
    for (const { caminho, dados, apaga } of SEMENTE) {
      if (apaga) {
        const { cpf: _cpf, ...resto } = dados;
        expect(depois.get(caminho)?.dados, caminho).toEqual(resto); // só o cpf saiu; telefone e o resto ficam
      } else {
        expect(depois.get(caminho), caminho).toEqual(antes.get(caminho)); // nem a hora da gravação mudou
      }
    }
    expect(depois.get(`${L1}/documentos/c-valido`)?.dados?.cpf).toBe(CPF_VALIDO);
  }, 60_000);

  it('rodar de novo depois de aplicar não muda mais nada', async () => {
    expect(rodar(['--destino', 'emulador', '--aplicar']).status).toBe(0);
    const antes = await retrato();
    const r = rodar(['--destino', 'emulador', '--aplicar']);
    expect(r.status, r.erro).toBe(0);
    expect(r.saida).toContain('APAGADOS: 0');
    expect(await retrato()).toEqual(antes);
  }, 60_000);

  it('nunca mostra o CPF na tela', () => {
    const r = rodar(['--destino', 'emulador', '--aplicar']);
    expect(r.status, r.erro).toBe(0);
    for (const { dados } of SEMENTE) {
      if (typeof dados.cpf === 'string' && dados.cpf) {
        expect(r.saida + r.erro).not.toContain(dados.cpf);
      }
    }
  }, 60_000);

  it.each([
    ['sem destino', [] as string[], {}],
    ['produção pelo nome', ['--destino', 'prod', '--aplicar'], {}],
    ['produção com --confirmo-producao', ['--destino', 'prod', '--confirmo-producao', '--aplicar'], {}],
    ['produção pelo ID', ['--destino', 'escalafacil-prod-83fed', '--aplicar'], {}],
    ['outro projeto', ['--destino', 'escalafacil-5x2', '--aplicar'], {}],
    ['opção desconhecida', ['--destino', 'emulador', '--aplicar', '--projeto', 'escalafacil-prod-83fed'], {}],
    ['dev com o emulador ligado', ['--destino', 'dev', '--aplicar'], {}],
    ['emulador fora desta máquina', ['--destino', 'emulador', '--aplicar'], { FIRESTORE_EMULATOR_HOST: 'exemplo.com:8080' }],
  ])('recusa: %s', async (_nome, args, env) => {
    const antes = await retrato();
    const r = rodar(args, env);
    expect(r.status).toBe(1);
    expect(r.erro.length).toBeGreaterThan(0);
    expect(r.saida).not.toContain('APAGADOS');
    expect(await retrato()).toEqual(antes);
  }, 60_000);
});
