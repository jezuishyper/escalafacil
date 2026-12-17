// Duas pessoas mudando a mesma linha ao mesmo tempo numa semana que ninguém montou ainda.
// Roda o código do app (o mesmo da tela Escala) com dois logins, no emulador e com as regras do banco.
// Quem chega depois precisa ser avisado e não pode perder a mudança.
import { fileURLToPath } from 'node:url';
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { criarAmbiente, semear } from './ambiente.js';

type Celula = { tipo: string; turnoId: string };
type Linha = { dias: Celula[]; versao: number; atualizadoPor: string };
type Gravacao = { dias: Celula[]; versaoVista: number };
type Guardada = Gravacao & { motivo?: string };
type Estado = { semana: unknown; linhas: Record<string, Linha>; carregada: boolean };
/** O que o teste usa do app (importado do código-fonte dele, uma cópia por navegador). */
type App = {
  observarSemana: (org: string, loja: string, s: string, aoMudar: (e: Estado) => void, falhar: (e: unknown) => void) => () => void;
  garantirRascunho: (org: string, loja: string, s: string) => Promise<void>;
  gravarLinha: (org: string, loja: string, g: Gravacao) => Promise<void>;
  caderno: { naoEntraram: (uid: string, org: string, loja: string, semana?: string) => Guardada[] };
  mudancaDaPessoa: (s: string, colab: string, dias: Celula[], vista: () => Linha | undefined, preparar: () => Promise<boolean>) => Promise<Gravacao | null>;
};

// Caminho montado em variável: o app tem a conferência de tipos dele, com as opções do navegador.
const raiz = fileURLToPath(new URL('../../apps/web/src', import.meta.url)).replaceAll('\\', '/');
const VAZIA = '2027-01-04';
const F = { tipo: 'FOLGA', turnoId: '' };
const X = { tipo: 'AUSENCIA', turnoId: '' };
const faltaNo = (dia: number) => Array.from({ length: 7 }, (_, d) => (d === dia ? X : F));

let amb: RulesTestEnvironment;
beforeAll(async () => { amb = await criarAmbiente(); });
afterAll(async () => { await amb.cleanup(); });
beforeEach(async () => { await semear(amb); });

/** Um navegador: login, memória do aparelho e tela da semana próprios. */
async function navegador(uid: string) {
  const memoria = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => memoria.get(k) ?? null, setItem: (k: string, v: string) => { memoria.set(k, v); } });
  vi.resetModules();
  const { conectarComo } = await import(`${raiz}/../testes/conexao.ts`) as { conectarComo: (uid: string, host: string, porta: number) => { fechar: () => Promise<void> } };
  const { host, port } = amb.emulators.firestore ?? { host: '127.0.0.1', port: 8080 };
  const conexao = conectarComo(uid, host, port);
  vi.doMock(`${raiz}/dados/firebase.ts`, () => ({ fb: () => conexao }));
  const app = { ...await import(`${raiz}/dados/escala.ts`), ...await import(`${raiz}/escala/gravacoes.ts`) } as App;
  let tela: Estado = { semana: null, linhas: {}, carregada: false };
  const parar = app.observarSemana('A', 'loja1', VAZIA, e => { tela = e; }, e => { throw e; });
  await vi.waitFor(() => expect(tela.carregada).toBe(true), 5000);
  const linha = () => tela.linhas.ana;
  const preparar = async () => { await app.garantirRascunho('A', 'loja1', VAZIA); return true; };
  return {
    uid, linha,
    fechar: async () => { parar(); await conexao.fechar(); },
    /** O toque na tela: monta a mudança e grava. `antesDeGravar` segura a espera de criar a semana. */
    async mudar(dias: Celula[], antesDeGravar: () => Promise<unknown> = () => Promise.resolve()): Promise<string> {
      const g = await app.mudancaDaPessoa(VAZIA, 'ana', dias, linha, async () => { const ok = await preparar(); await antesDeGravar(); return ok; });
      if (!g) return 'não gravou';
      return app.gravarLinha('A', 'loja1', g).then(() => 'entrou', (e: Error) => e.message);
    },
    naoEntraram: () => app.caderno.naoEntraram(uid, 'A', 'loja1', VAZIA),
    noServidor: async () => (await getDoc(doc(amb.authenticatedContext(uid).firestore(), `orgs/A/lojas/loja1/semanas/${VAZIA}/linhas/ana`))).data() as Linha,
  };
}
const AVISO = 'Outra pessoa mudou esta linha antes de você.';

describe('conflito em semana ainda vazia', () => {
  it('a mudança do outro chega enquanto a semana é criada: quem perde é avisado e não perde a mudança', async () => {
    const a = await navegador('ger1');
    const b = await navegador('sup_a');
    // B toca com a tela vazia. Antes de a gravação dele sair, a de A entra e já aparece na tela de B.
    const deB = await b.mudar(faltaNo(1), async () => {
      expect(await a.mudar(faltaNo(0))).toBe('entrou');
      await vi.waitFor(() => expect(b.linha()?.atualizadoPor).toBe('ger1'), 5000);
    });
    expect(deB).toBe(AVISO);
    expect(await a.noServidor()).toMatchObject({ dias: faltaNo(0), versao: 1, atualizadoPor: 'ger1' }); // a de A não foi apagada
    expect(a.naoEntraram()).toEqual([]);
    expect(b.naoEntraram()).toMatchObject([{ dias: faltaNo(1), motivo: 'Outra pessoa mudou a semana desta pessoa antes de a sua mudança chegar.' }]);
    // Refeita, agora vendo a versão de A, a mudança de B entra por cima.
    expect(await b.mudar(b.naoEntraram()[0]?.dias ?? [])).toBe('entrou');
    expect(await a.noServidor()).toMatchObject({ dias: faltaNo(1), versao: 2, atualizadoPor: 'sup_a' });
    expect(b.naoEntraram()).toEqual([]);
    await Promise.all([a.fechar(), b.fechar()]);
  });

  it('os dois no mesmo instante, várias vezes: entra uma só, e a outra fica guardada com aviso', async () => {
    for (let vez = 0; vez < 5; vez++) {
      await semear(amb);
      const a = await navegador('ger1');
      const b = await navegador('sup_a');
      const r = await Promise.all([a.mudar(faltaNo(0)), b.mudar(faltaNo(1))]);
      expect([...r].sort()).toEqual([AVISO, 'entrou']);
      const [ganhou, perdeu, minha] = r[0] === 'entrou' ? [a, b, faltaNo(1)] : [b, a, faltaNo(0)];
      expect(await a.noServidor()).toMatchObject({ versao: 1, atualizadoPor: ganhou.uid });
      expect(ganhou.naoEntraram()).toEqual([]);
      expect(perdeu.naoEntraram()).toMatchObject([{ dias: minha }]);
      await Promise.all([a.fechar(), b.fechar()]);
    }
  }, 60000);
});
