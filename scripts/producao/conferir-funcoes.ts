// Pré-checagem do deploy: compara as funções publicadas no projeto com as do código, antes de publicar qualquer coisa.
// Se o projeto tem função que o código não tem, o Firebase pararia no meio (não apaga função sem perguntar). Aqui paramos
// antes, com o comando pronto. Não apaga nada.
// Uso (deploy.sh): firebase functions:list --project <id> --json | node scripts/producao/conferir-funcoes.ts <id>
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export type NoProjeto = { id: string; region: string };

/** Lê a resposta do `firebase functions:list --json`. Resposta que não dá para entender é erro, nunca "nenhuma função". */
export function lerLista(json: string): NoProjeto[] {
  const r = JSON.parse(json) as { status?: string; result?: unknown };
  if (r.status !== 'success' || !Array.isArray(r.result)) throw new Error('O Firebase não devolveu a lista de funções.');
  return r.result.map((f: { id?: unknown; region?: unknown }) => {
    if (typeof f.id !== 'string' || typeof f.region !== 'string') throw new Error('Função sem nome ou região na lista do Firebase.');
    return { id: f.id, region: f.region };
  });
}

export function comparar(noProjeto: NoProjeto[], noCodigo: string[]): { sobrando: NoProjeto[]; novas: string[] } {
  return {
    sobrando: noProjeto.filter(f => !noCodigo.includes(f.id)),
    novas: noCodigo.filter(id => !noProjeto.some(f => f.id === id)),
  };
}

export const comandosParaApagar = (sobrando: NoProjeto[], projeto: string): string[] =>
  [...new Set(sobrando.map(f => f.region))].map(regiao =>
    `firebase functions:delete ${sobrando.filter(f => f.region === regiao).map(f => f.id).join(' ')} --region ${regiao} --project ${projeto} --force`);

async function rodar(): Promise<number> {
  const projeto = process.argv[2] ?? '';
  const noProjeto = lerLista(readFileSync(0, 'utf8'));
  const modulo = await import(new URL('../../functions/lib/index.js', import.meta.url).href) as Record<string, unknown>;
  const noCodigo = Object.entries(modulo).filter(([, f]) => typeof f === 'function' && '__endpoint' in f).map(([nome]) => nome);
  if (!noCodigo.length) throw new Error('Não achei nenhuma função no código compilado (functions/lib).');
  const { sobrando, novas } = comparar(noProjeto, noCodigo);
  if (!sobrando.length) {
    console.warn(`   ok: ${noProjeto.length} funções no projeto, ${noCodigo.length} no código${novas.length ? ` (${novas.length} a criar: ${novas.join(', ')})` : ''}`);
    return 0;
  }
  console.error([
    `PAREI ANTES DE PUBLICAR. O projeto ${projeto} tem ${sobrando.length} ${sobrando.length === 1 ? 'função' : 'funções'} que este código não tem: ${sobrando.map(f => f.id).join(', ')}.`,
    'Nada foi publicado: regras, funções e site continuam como estavam.',
    'Se é isso mesmo (voltar para uma versão sem ela), apague a função e rode o deploy de novo:',
    ...comandosParaApagar(sobrando, projeto).map(c => `  ${c}`),
  ].join('\n'));
  return 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  rodar().then(c => process.exit(c), (e: unknown) => {
    console.error(`PAREI ANTES DE PUBLICAR. Não deu para comparar as funções: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  });
}
