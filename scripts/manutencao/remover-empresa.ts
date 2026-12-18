// Apaga UMA empresa pelo id: tudo em orgs/{id} (lojas, escalas, pessoas, auditoria, com as subcaixas),
// assinaturas/{id}, os links de PDF dela (linksPdf com org = id), os arquivos do Storage em orgs/{id}/ e
// as contas do Auth que eram membros SÓ dela. Nunca apaga o admin da plataforma (claim admin ou admins/{uid})
// nem conta que é membro de outra empresa. Não toca em regras, feriados, convenções nem em outra empresa.
//
// Por que existe: o prod recebeu uma empresa de teste (achado 6.6) que não deve ficar junto do piloto.
//
// Uso (simulação, o padrão: só lê e conta):
//   node manutencao/remover-empresa.ts --destino prod --org <id>
//   node manutencao/remover-empresa.ts --destino prod          (sem --org: lista as empresas e sai)
// Apagar de verdade:
//   node manutencao/remover-empresa.ts --destino dev --org <id> --aplicar
//   node manutencao/remover-empresa.ts --destino prod --org <id> --aplicar --confirmo-producao --confirmo-id <id>
// Destinos: emulador (só nesta máquina, para os testes), dev e prod. Nunca mostra CPF nem telefone.
import { initializeApp } from 'firebase-admin/app';
import { getAuth, type UserRecord } from 'firebase-admin/auth';
import { getFirestore, type CollectionReference, type DocumentReference } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

const PROJETOS = { emulador: 'demo-escalafacil', dev: 'escalafacil-dev-44012', prod: 'escalafacil-prod-83fed' } as const;
const BALDES: Record<keyof typeof PROJETOS, string> = {
  emulador: 'demo-escalafacil.appspot.com',
  dev: 'escalafacil-dev-44012.firebasestorage.app',
  prod: 'escalafacil-prod-83fed.firebasestorage.app',
};
const ENDERECO_LOCAL = /^(127\.0\.0\.1|localhost|\[::1\]):\d+$/;
const VARIAVEIS_DO_EMULADOR = ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST', 'FIREBASE_STORAGE_EMULATOR_HOST', 'STORAGE_EMULATOR_HOST'];

const sair = (mensagem: string): never => { console.error(mensagem); process.exit(1); };

// ---------- Opções ----------
const COM_VALOR = new Set(['--destino', '--org', '--confirmo-id']);
const SEM_VALOR = new Set(['--aplicar', '--confirmo-producao']);
const args = process.argv.slice(2);
const valores = new Map<string, string>();
for (let i = 0; i < args.length; i++) {
  const a = args[i] ?? '';
  if (SEM_VALOR.has(a)) { valores.set(a, ''); continue; }
  if (!COM_VALOR.has(a)) sair(`Opção desconhecida: "${a}". Use --destino, --org e, para apagar, --aplicar (no prod, também --confirmo-producao e --confirmo-id).`);
  const v = args[i + 1];
  if (v === undefined || v.startsWith('--')) sair(`Falta o valor de ${a}.`);
  valores.set(a, v ?? '');
  i++;
}
const destino = valores.get('--destino') ?? '';
if (!(destino in PROJETOS)) sair(`Destino recusado: "${destino || '(nenhum)'}". Use --destino emulador, dev ou prod.`);
const alvo = destino as keyof typeof PROJETOS;
const org = valores.get('--org') ?? '';
if (org && !/^[A-Za-z0-9_-]{1,128}$/.test(org)) sair(`Id de empresa recusado: "${org}". Só letras, números, _ e -.`);
const aplicar = valores.has('--aplicar');
if (aplicar && !org) sair('Para apagar, diga qual empresa: --org <id>.');
if (aplicar && alvo === 'prod') {
  if (!valores.has('--confirmo-producao')) sair('Apagar no prod exige --confirmo-producao.');
  if (valores.get('--confirmo-id') !== org) sair('Apagar no prod exige --confirmo-id com o mesmo id de --org, digitado de novo.');
}

const enderecos = VARIAVEIS_DO_EMULADOR.map(v => [v, process.env[v] ?? ''] as const);
if (alvo === 'emulador') {
  for (const [v, e] of enderecos.slice(0, 3)) {
    if (!ENDERECO_LOCAL.test(e)) sair(`No emulador, o script só fala com esta máquina, e ${v} está "${e}".`);
  }
} else {
  const ligada = enderecos.find(([, e]) => e);
  if (ligada) sair(`Para usar o ${PROJETOS[alvo]}, ${ligada[0]} precisa estar vazio (está "${ligada[1]}").`);
}

const projectId = PROJETOS[alvo];
const app = initializeApp({ projectId, storageBucket: BALDES[alvo] });
const db = getFirestore(app);
const auth = getAuth(app);
const balde = getStorage(app).bucket();
console.warn(`Projeto: ${projectId}${alvo === 'emulador' ? ' (emulador desta máquina)' : ''}. ${aplicar ? 'Modo: APLICAR (apaga).' : 'Modo: simulação (não apaga nada).'}`);

// ---------- Sem --org: só lista ----------
if (!org) {
  const orgs = await db.collection('orgs').get();
  console.warn(`Empresas em ${projectId}: ${orgs.size}`);
  for (const o of orgs.docs) {
    const lojas = await o.ref.collection('lojas').get();
    const criada = o.createTime.toDate().toISOString().slice(0, 16).replace('T', ' ');
    console.warn(`  ${o.id}  "${String(o.get('nome') ?? '')}"  criada em ${criada} UTC  lojas: ${lojas.docs.map(l => `"${String(l.get('nome') ?? l.id)}"`).join(', ') || '0'}`);
  }
  sair('Diga qual empresa: --org <id>.');
}

// ---------- O que seria apagado ----------
const orgRef = db.doc(`orgs/${org}`);
const orgDoc = await orgRef.get();

/** "lojas/{id}/semanas/{id}/linhas" → contagem. Percorre também documentos que só têm subcaixas. */
const porCaixa = new Map<string, number>();
async function contar(ref: DocumentReference, caixa: string): Promise<void> {
  for (const col of await ref.listCollections()) await contarCaixa(col, caixa ? `${caixa}/{id}/${col.id}` : col.id);
}
async function contarCaixa(col: CollectionReference, caixa: string): Promise<void> {
  const existentes = (await col.count().get()).data().count;
  if (existentes) porCaixa.set(caixa, (porCaixa.get(caixa) ?? 0) + existentes);
  for (const d of await col.listDocuments()) await contar(d, caixa);
}
await contar(orgRef, '');
const totalNaEmpresa = [...porCaixa.values()].reduce((a, b) => a + b, 0) + (orgDoc.exists ? 1 : 0);

const assinatura = await db.doc(`assinaturas/${org}`).get();
const links = await db.collection('linksPdf').where('org', '==', org).get();
const [arquivos] = await balde.getFiles({ prefix: `orgs/${org}/` });
const bytes = arquivos.reduce((s, f) => s + Number(f.metadata.size ?? 0), 0);

// Contas: membros desta empresa que não são membros de nenhuma outra e não são admin.
const membros = await orgRef.collection('members').get();
const empresasDe = new Map<string, Set<string>>();
for (const m of (await db.collectionGroup('members').get()).docs) {
  const dona = m.ref.parent.parent;
  if (!dona || dona.parent.id !== 'orgs') continue;
  const uid = String(m.get('uid') ?? m.id);
  for (const id of new Set([m.id, uid])) {
    if (!empresasDe.has(id)) empresasDe.set(id, new Set());
    empresasDe.get(id)?.add(dona.id);
  }
}
type Conta = { uid: string; email: string; papel: string };
const aApagar: Conta[] = [];
const mantidas: (Conta & { motivo: string })[] = [];
for (const m of membros.docs) {
  const uid = m.id;
  const papel = String(m.get('papel') ?? '');
  let usuario: UserRecord | undefined;
  try { usuario = await auth.getUser(uid); } catch { usuario = undefined; }
  const email = usuario?.email ?? String(m.get('email') ?? '');
  const outras = [...(empresasDe.get(uid) ?? [])].filter(o => o !== org);
  if (!usuario) mantidas.push({ uid, email, papel, motivo: 'não tem conta no Auth' });
  else if (usuario.customClaims?.admin === true || (await db.doc(`admins/${uid}`).get()).exists) mantidas.push({ uid, email, papel, motivo: 'é admin da plataforma' });
  else if (outras.length) mantidas.push({ uid, email, papel, motivo: `é membro de outra empresa (${outras.join(', ')})` });
  else aApagar.push({ uid, email, papel });
}

// ---------- Relatório ----------
const lojas = await orgRef.collection('lojas').get();
console.warn(`Empresa ${org}: ${orgDoc.exists ? `"${String(orgDoc.get('nome') ?? '')}", criada em ${orgDoc.createTime?.toDate().toISOString().slice(0, 16).replace('T', ' ')} UTC` : 'o documento orgs/' + org + ' não existe'}`);
if (lojas.size) console.warn(`  lojas: ${lojas.docs.map(l => `"${String(l.get('nome') ?? l.id)}" (${String(l.get('cidade') ?? '')})`).join(', ')}`);
console.warn(`Firestore, dentro de orgs/${org}: ${totalNaEmpresa} documento(s)`);
if (orgDoc.exists) console.warn(`  orgs/${org}: 1`);
for (const [caixa, n] of [...porCaixa].sort()) console.warn(`  ${caixa}: ${n}`);
console.warn(`Firestore, fora da empresa: assinaturas/${org}: ${assinatura.exists ? 1 : 0}  linksPdf da empresa: ${links.size}`);
console.warn(`Storage (${balde.name}), orgs/${org}/: ${arquivos.length} arquivo(s), ${(bytes / 1024).toFixed(1)} KB`);
console.warn(`Contas do Auth ${aplicar ? 'a apagar' : 'que seriam apagadas'}: ${aApagar.length}`);
for (const c of aApagar) console.warn(`  ${c.email || '(sem e-mail)'}  (${c.papel || 'sem papel'}, uid ${c.uid})`);
if (mantidas.length) console.warn(`Contas mantidas: ${mantidas.length}`);
for (const c of mantidas) console.warn(`  ${c.email || '(sem e-mail)'}  (${c.papel || 'sem papel'}): ${c.motivo}`);

const nada = totalNaEmpresa === 0 && !assinatura.exists && links.empty && arquivos.length === 0 && aApagar.length === 0;
if (nada) { console.warn('Nada a apagar para esta empresa.'); process.exit(0); }
if (!aplicar) {
  console.warn('Simulação: nada foi apagado. Para apagar, rode de novo com --aplicar' + (alvo === 'prod' ? ` --confirmo-producao --confirmo-id ${org}.` : '.'));
  process.exit(0);
}

// ---------- Apagar ----------
// Ordem: contas, arquivos e por último o banco. Se parar no meio, rodar de novo acha o que sobrou,
// porque os membros (que dizem quais contas são da empresa) são os últimos a sair.
if (aApagar.length) {
  const r = await auth.deleteUsers(aApagar.map(c => c.uid));
  if (r.failureCount) sair(`${r.failureCount} conta(s) não foram apagadas: ${r.errors.map(e => e.error.message).join('; ')}. Nada mais foi apagado; rode de novo.`);
}
await Promise.all(arquivos.map(f => f.delete({ ignoreNotFound: true })));
await Promise.all(links.docs.map(d => d.ref.delete()));
if (assinatura.exists) await assinatura.ref.delete();
await db.recursiveDelete(orgRef);
console.warn(`APAGADO: orgs/${org} (${totalNaEmpresa} documento(s)), assinatura ${assinatura.exists ? 1 : 0}, links ${links.size}, arquivos ${arquivos.length}, contas ${aApagar.length}.`);
