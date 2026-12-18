// Muda o id das jornadas (orgs/{org}/jornadas/{id}) da chave antiga `{colaborador}_{semana}` para a nova
// `{lojaBase}_{colaborador}_{semana}` (achado 1.2 da auditoria antes do prod). O conteúdo não muda: o
// documento é copiado para o id novo e o antigo é apagado, os dois na mesma transação. Não grava auditoria.
//
// Por que existe: com a chave antiga, duas pessoas de lojas diferentes com o mesmo id dividiam a jornada.
// As functions passaram a ler e gravar na chave nova; as jornadas antigas precisam ir para ela.
//
// Não junta nem separa nada. Fica de fora, para conferir à mão, a jornada:
//   - sem `lojaBase`, `colaboradorId` ou `semana` (torta);
//   - que já parece misturada (um dia ou minutos na própria loja base: jornada externa nunca é na base);
//   - cujo id novo já existe (as duas teriam de ser juntadas por alguém que conheça as pessoas).
//
// Uso (simulação, o padrão: só lê e conta):
//   node manutencao/migrar-jornadas.ts --destino dev
// Gravar de verdade:
//   node manutencao/migrar-jornadas.ts --destino dev --aplicar
// Só aceita o escalafacil-dev (e o emulador desta máquina, para os testes). Produção não tem destino aqui:
// lá ainda não há empresa, então não há jornada a migrar. Nunca mostra nomes: só caminhos e quantidades.
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, type QueryDocumentSnapshot } from 'firebase-admin/firestore';

const PROJETOS = { emulador: 'demo-escalafacil', dev: 'escalafacil-dev-44012' } as const;
const CAMINHO_JORNADA = /^orgs\/[^/]+\/jornadas\/[^/]+$/;
const ENDERECO_LOCAL = /^(127\.0\.0\.1|localhost|\[::1\]):\d+$/;

const sair = (mensagem: string): never => { console.error(mensagem); process.exit(1); };

const conhecidos = new Set(['--destino', '--aplicar']);
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  const a = args[i] ?? '';
  if (!conhecidos.has(a)) sair(`Opção desconhecida: "${a}". Use só --destino dev e, para gravar, --aplicar.`);
  if (a === '--destino') i++;
}
const indice = args.indexOf('--destino');
const destino = indice < 0 ? '' : args[indice + 1] ?? '';
if (destino !== 'dev' && destino !== 'emulador') {
  sair(`Este script só roda no escalafacil-dev (--destino dev). Destino recusado: "${destino || '(nenhum)'}". Produção não tem destino aqui.`);
}
const aplicar = args.includes('--aplicar');
const projectId = PROJETOS[destino as keyof typeof PROJETOS];

const enderecoEmulador = process.env.FIRESTORE_EMULATOR_HOST ?? '';
if (destino === 'emulador' && !ENDERECO_LOCAL.test(enderecoEmulador)) {
  sair(`No emulador, o script só fala com esta máquina, e FIRESTORE_EMULATOR_HOST está "${enderecoEmulador}".`);
}
if (destino === 'dev' && enderecoEmulador) {
  sair(`Para ler o escalafacil-dev, FIRESTORE_EMULATOR_HOST precisa estar vazio (está "${enderecoEmulador}").`);
}

/** O mesmo formato de `idDaJornada` em functions/src/entrada.ts. */
const idNovo = (lojaBase: string, colaboradorId: string, semana: string) => `${lojaBase}_${colaboradorId}_${semana}`;
const texto = (x: unknown): x is string => typeof x === 'string' && x.length > 0 && !x.includes('/');

type Plano = { doc: QueryDocumentSnapshot; novo: string };
const app = initializeApp({ projectId });
const db = getFirestore(app);
console.warn(`Projeto: ${projectId}${destino === 'emulador' ? ` (emulador em ${enderecoEmulador})` : ''}. ${aplicar ? 'Modo: APLICAR (grava).' : 'Modo: simulação (não grava nada).'}`);

const todos = (await db.collectionGroup('jornadas').get()).docs.filter(d => CAMINHO_JORNADA.test(d.ref.path));
const ids = new Set(todos.map(d => d.ref.path));
const aMudar: Plano[] = [];
const conferir: { caminho: string; motivo: string }[] = [];
let jaNaChaveNova = 0;
for (const doc of todos) {
  const { lojaBase, colaboradorId, semana, dias, minutosPorLoja } = doc.data() as Record<string, unknown>;
  if (!texto(lojaBase) || !texto(colaboradorId) || !texto(semana)) { conferir.push({ caminho: doc.ref.path, motivo: 'sem loja base, pessoa ou semana' }); continue; }
  const novo = idNovo(lojaBase, colaboradorId, semana);
  if (doc.id === novo) { jaNaChaveNova++; continue; }
  const naBase = (Array.isArray(dias) && dias.some(x => (x as { lojaId?: unknown } | null)?.lojaId === lojaBase))
    || (!!minutosPorLoja && typeof minutosPorLoja === 'object' && lojaBase in minutosPorLoja);
  if (naBase) { conferir.push({ caminho: doc.ref.path, motivo: 'parece misturada (tem dia na própria loja base)' }); continue; }
  const destinoNovo = `${doc.ref.parent.path}/${novo}`;
  if (ids.has(destinoNovo) || aMudar.some(p => `${p.doc.ref.parent.path}/${p.novo}` === destinoNovo)) {
    conferir.push({ caminho: doc.ref.path, motivo: `o id novo já existe (${novo})` }); continue;
  }
  aMudar.push({ doc, novo });
}

console.warn(`Jornadas lidas: ${todos.length}`);
console.warn(`  já na chave nova (não mudam): ${jaNaChaveNova}`);
console.warn(`  na chave antiga (${aplicar ? 'vão para a chave nova' : 'iriam para a chave nova'}): ${aMudar.length}`);
for (const { doc, novo } of aMudar) console.warn(`    ${doc.ref.path} → ${novo}`);
console.warn(`  para conferir à mão (não mudam): ${conferir.length}`);
for (const { caminho, motivo } of conferir) console.warn(`    ${caminho}: ${motivo}`);

if (!aplicar) {
  console.warn(`A MUDAR: ${aMudar.length}`);
  console.warn('Simulação: nada foi gravado. Para mudar essas jornadas, rode de novo com --aplicar.');
  process.exit(0);
}

// Cada jornada muda numa transação: só se o documento antigo continuar como foi lido e o novo não existir.
let movidas = 0, falhas = 0;
for (const { doc, novo } of aMudar) {
  const ref = doc.ref.parent.doc(novo);
  try {
    await db.runTransaction(async tx => {
      const [antigo, existente] = await Promise.all([tx.get(doc.ref), tx.get(ref)]);
      if (!antigo.exists || antigo.updateTime?.isEqual(doc.updateTime) !== true) throw new Error('a jornada mudou depois da leitura');
      if (existente.exists) throw new Error('o id novo passou a existir');
      tx.create(ref, antigo.data() ?? {});
      tx.delete(doc.ref);
    });
    movidas++;
  } catch (e) {
    falhas++;
    console.error(`  não mudada (${e instanceof Error ? e.message : String(e)}): ${doc.ref.path}`);
  }
}
console.warn(`MUDADAS: ${movidas}`);
if (falhas) sair(`${falhas} jornada(s) não foram mudadas. Rode a simulação de novo para conferir.`);
console.warn('Pronto: as jornadas estão na chave {lojaBase}_{colaborador}_{semana}.');
