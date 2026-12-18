// Apaga só o campo `cpf` dos documentos de colaboradores (orgs/{org}/lojas/{loja}/documentos/{colab})
// cujo CPF não passa no validador do motor (packages/motor/src/cpf.ts). O resto do documento (telefone
// e qualquer outro campo) fica como está, e nenhum outro documento é tocado. Não grava auditoria.
//
// Por que existe: a semente antiga do piloto gravou CPFs com o dígito errado no escalafacil-dev, e as
// regras novas do banco recusam salvar esses documentos. Rodar a semente de novo apagaria escalas,
// histórico e as senhas dos logins do piloto; este script mexe só no CPF.
//
// Uso (simulação, o padrão: só lê e conta):
//   node manutencao/remover-cpf-invalido.ts --destino dev
// Gravar de verdade:
//   node manutencao/remover-cpf-invalido.ts --destino dev --aplicar
// Só aceita o escalafacil-dev (e o emulador desta máquina, para os testes). Produção não tem destino aqui.
// Nunca mostra o CPF: só caminhos, quantidades e o motivo da recusa.
import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore, type QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { cpfValido } from '@escalafacil/motor';

const PROJETOS = { emulador: 'demo-escalafacil', dev: 'escalafacil-dev-44012' } as const;
const CAMINHO_DOCUMENTO = /^orgs\/[^/]+\/lojas\/[^/]+\/documentos\/[^/]+$/;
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

/** Por que o CPF guardado não passa no validador (ou null, se passa). Nunca devolve o número. */
function motivoDaRecusa(cpf: unknown): string | null {
  if (typeof cpf !== 'string') return 'não é texto';
  if (cpfValido(cpf)) return null;
  if (cpf === '') return 'vazio';
  if (!/^\d{11}$/.test(cpf)) return 'não tem 11 números';
  if (/^(\d)\1{10}$/.test(cpf)) return 'números todos iguais';
  return 'dígito verificador errado';
}

const app = initializeApp({ projectId });
const db = getFirestore(app);
console.warn(`Projeto: ${projectId}${destino === 'emulador' ? ` (emulador em ${enderecoEmulador})` : ''}. ${aplicar ? 'Modo: APLICAR (grava).' : 'Modo: simulação (não grava nada).'}`);

const todos = await db.collectionGroup('documentos').get();
const aMudar: { doc: QueryDocumentSnapshot; motivo: string }[] = [];
let semCpf = 0, cpfValidoMantido = 0;
for (const doc of todos.docs) {
  if (!CAMINHO_DOCUMENTO.test(doc.ref.path)) continue; // outra caixa com o mesmo nome: não é daqui
  const dados = doc.data();
  if (!('cpf' in dados)) { semCpf++; continue; }
  const motivo = motivoDaRecusa(dados.cpf);
  if (motivo) aMudar.push({ doc, motivo }); else cpfValidoMantido++;
}

const porLoja = new Map<string, number>();
const porMotivo = new Map<string, number>();
for (const { doc, motivo } of aMudar) {
  const loja = doc.ref.parent.parent?.path ?? '?';
  porLoja.set(loja, (porLoja.get(loja) ?? 0) + 1);
  porMotivo.set(motivo, (porMotivo.get(motivo) ?? 0) + 1);
}
console.warn(`Documentos de colaboradores lidos: ${semCpf + cpfValidoMantido + aMudar.length}`);
console.warn(`  sem CPF (não mudam): ${semCpf}`);
console.warn(`  com CPF válido (não mudam): ${cpfValidoMantido}`);
console.warn(`  com CPF inválido (${aplicar ? 'o campo cpf será apagado' : 'o campo cpf seria apagado'}): ${aMudar.length}`);
for (const [motivo, n] of [...porMotivo].sort()) console.warn(`    ${motivo}: ${n}`);
for (const [loja, n] of [...porLoja].sort()) console.warn(`  ${loja}: ${n}`);

if (!aplicar) {
  console.warn(`A MUDAR: ${aMudar.length}`);
  console.warn('Simulação: nada foi gravado. Para apagar esses CPFs, rode de novo com --aplicar.');
  process.exit(0);
}

// Cada documento só muda se continuar exatamente como foi lido (lastUpdateTime): se alguém salvou
// no meio do caminho, aquele fica de fora e aparece como falha, para conferir e rodar de novo.
let apagados = 0, falhas = 0;
const escritor = db.bulkWriter();
escritor.onWriteError(erro => {
  if (erro.code === 9 /* FAILED_PRECONDITION: mudou depois da leitura */ || erro.failedAttempts >= 3) {
    falhas++;
    console.error(`  não apagado (${erro.code === 9 ? 'o documento mudou depois da leitura' : erro.message}): ${erro.documentRef.path}`);
    return false;
  }
  return true;
});
for (const { doc } of aMudar) {
  void escritor.update(doc.ref, { cpf: FieldValue.delete() }, { lastUpdateTime: doc.updateTime }).then(
    () => { apagados++; },
    () => { /* já contado e mostrado em onWriteError */ },
  );
}
await escritor.close();
console.warn(`APAGADOS: ${apagados}`);
if (falhas) sair(`${falhas} documento(s) não foram alterados. Rode a simulação de novo para conferir.`);
console.warn('Pronto: só o campo cpf desses documentos foi apagado.');
