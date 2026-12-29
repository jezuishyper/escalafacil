// Teste de forma, parte 1: SÓ LÊ a configuração, os colaboradores e as semanas (com as linhas) de todas as empresas e
// grava num arquivo a cópia com os mesmos campos e tipos e valores inventados (forma.ts). A troca é na memória: nenhum
// valor real é gravado nem mostrado. Não lê Documentos (CPF e celular), pessoas com acesso nem nomes de empresa e loja.
// Parte 2 (grava pelo app, no emulador, com as regras daqui), dentro de tests/regras:
//   FORMAS=<arquivo> npx firebase emulators:exec --only firestore,storage --project demo-escalafacil "npx vitest run forma-dos-documentos"
// Uso: node producao/formas.ts --destino dev|prod --saida <arquivo fora do repositório>
import { writeFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { Falsificador, type FormaDaLoja } from './forma.ts';

const PROJETOS: Record<string, string> = { dev: 'escalafacil-dev-44012', prod: 'escalafacil-prod-83fed' };
const sair = (m: string): never => { console.error(m); process.exit(1); };
const opcao = (nome: string) => { const i = process.argv.indexOf(nome); return i < 0 ? '' : process.argv[i + 1] ?? ''; };

const projectId = PROJETOS[opcao('--destino')] ?? sair('Use --destino dev ou prod.');
const saida = resolve(opcao('--saida') || sair('Diga onde gravar: --saida <arquivo>.'));
const raiz = fileURLToPath(new URL('../..', import.meta.url));
if (!relative(raiz, saida).startsWith('..') && !/^[A-Za-z]:/.test(relative(raiz, saida))) sair('A saída tem de ficar fora do repositório.');
if (process.env.FIRESTORE_EMULATOR_HOST) sair('FIRESTORE_EMULATOR_HOST precisa estar vazio.');

const db = getFirestore(initializeApp({ projectId }));
const f = new Falsificador();
const forma = (d: Record<string, unknown>) => f.valor(d) as Record<string, unknown>;
const lojas: FormaDaLoja[] = [];
const campos = new Map<string, number>();
/** Só nomes de campo e tipos (nunca valores), para o resumo. */
const contar = (caixa: string, d: Record<string, unknown>) => Object.entries(d).forEach(([k, v]) => {
  const chave = `${caixa}.${k}: ${v === null ? 'null' : Array.isArray(v) ? 'lista' : typeof v === 'object' ? 'mapa' : typeof v}`;
  campos.set(chave, (campos.get(chave) ?? 0) + 1);
});

const empresas = await db.collection('orgs').select().get();
for (const e of empresas.docs) {
  for (const l of (await e.ref.collection('lojas').select().get()).docs) {
    const [cfg, cols, sems] = await Promise.all([l.ref.collection('config').doc('atual').get(), l.ref.collection('colaboradores').get(), l.ref.collection('semanas').get()]);
    const loja: FormaDaLoja = { config: cfg.exists ? forma(cfg.data() ?? {}) : null, colaboradores: {}, semanas: {} };
    if (loja.config) contar('config', loja.config);
    for (const c of cols.docs) { const d = forma(c.data()); contar('colaborador', d); loja.colaboradores[f.texto(c.id)] = d; }
    for (const s of sems.docs) {
      const semana = forma(s.data()); contar('semana', semana);
      const linhas: Record<string, Record<string, unknown>> = {};
      for (const x of (await s.ref.collection('linhas').get()).docs) { const d = forma(x.data()); contar('linha', d); linhas[f.texto(x.id)] = d; }
      loja.semanas[f.data(s.id)] = { semana, linhas };
    }
    lojas.push(loja);
  }
}
const sobras = f.sobras(lojas);
if (sobras.length) sair(`Parei sem gravar: valor real na cópia, nos campos ${sobras.join(', ')}.`);
writeFileSync(saida, JSON.stringify(lojas));
const soma = (g: (l: FormaDaLoja) => number) => lojas.reduce((t, l) => t + g(l), 0);
console.warn(`${empresas.size} empresas, ${lojas.length} lojas, ${soma(l => (l.config ? 1 : 0))} configurações, ${soma(l => Object.keys(l.colaboradores).length)} colaboradores, ${soma(l => Object.keys(l.semanas).length)} semanas, ${soma(l => Object.values(l.semanas).reduce((t, s) => t + Object.keys(s.linhas).length, 0))} linhas.`);
console.warn([...campos].sort().map(([k, n]) => `  ${k} (${n})`).join('\n'));
console.warn('Nenhum valor real ficou na cópia.');
