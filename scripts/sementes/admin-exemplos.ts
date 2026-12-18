// Exemplos para o painel do admin, só no emulador: a conta do admin e empresas em cada situação.
// Uso, com o emulador do piloto ligado (npm run emulador:piloto -w scripts):
//   npm run semente:admin -w scripts
// Admin: admin@piloto.test, senha emulador123 (no emulador, a verificação em duas etapas é dispensada).
// As pessoas dos exemplos não têm nome de verdade: "Pessoa 1", "Pessoa 2"...
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { Timestamp, getFirestore } from 'firebase-admin/firestore';

for (const nome of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST']) process.env[nome] ??= nome.startsWith('FIRESTORE') ? '127.0.0.1:8080' : '127.0.0.1:9099';
for (const nome of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST']) {
  if (!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env[nome] ?? '')) { console.error('Só no emulador desta máquina.'); process.exit(1); }
}
const PROJETO = 'demo-escalafacil';
const SENHA = 'emulador123';
const app = initializeApp({ projectId: PROJETO });
const db = getFirestore(app);
const auth = getAuth(app);
const ts = (iso: string) => Timestamp.fromDate(new Date(`${iso}T12:00:00-03:00`));

async function conta(email: string, nome: string, entrar: boolean): Promise<string> {
  const u = await auth.getUserByEmail(email).catch(() => auth.createUser({ email, password: SENHA, displayName: nome }));
  if (entrar) {
    await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: SENHA, returnSecureToken: true }),
    });
  }
  return u.uid;
}

const admin = await conta('admin@piloto.test', 'Equipe EscalaFácil', true);
await auth.setCustomUserClaims(admin, { admin: true });

type Exemplo = {
  id: string; nome: string; status: string; plano: string; entrou: string; lojas: [string, string, number][];
  testeAte?: string; desconto?: { percentual: number; ate: string; motivo: string }; historico: [string | null, string, string, string, string][]; entrou_dono: boolean;
};
const EXEMPLOS: Exemplo[] = [
  { id: 'ex-saojose', nome: 'Mercadinho São José', status: 'teste', plano: 'mensal', entrou: '2026-12-11', testeAte: '2027-01-10', entrou_dono: true,
    lojas: [['Centro', 'Caruaru', 12]], historico: [[null, 'teste', '2026-12-11', 'admin', 'Empresa cadastrada']] },
  { id: 'ex-paoquente', nome: 'Padaria Pão Quente', status: 'atrasada', plano: 'mensal', entrou: '2026-09-02', entrou_dono: true,
    lojas: [['Matriz', 'Gravatá', 8], ['Filial Rodoviária', 'Gravatá', 15]],
    historico: [[null, 'teste', '2026-09-02', 'admin', 'Empresa cadastrada'], ['teste', 'ativa', '2026-10-02', 'asaas', 'Evento PAYMENT_CONFIRMED do Asaas'], ['ativa', 'atrasada', '2026-12-08', 'asaas', 'Evento PAYMENT_OVERDUE do Asaas']] },
  { id: 'ex-bompreco', nome: 'Rede Bom Preço', status: 'ativa', plano: 'anual', entrou: '2026-08-15', entrou_dono: true,
    desconto: { percentual: 15, ate: '2027-03-31', motivo: 'Indicou duas empresas' },
    lojas: [['Bom Preço Centro', 'Caruaru', 45], ['Bom Preço Salgado', 'Caruaru', 60], ['Bom Preço Atacado', 'Recife', 120]],
    historico: [[null, 'teste', '2026-08-15', 'admin', 'Empresa cadastrada'], ['teste', 'ativa', '2026-09-14', 'admin', 'Contrato anual assinado']] },
  { id: 'ex-gourmet', nome: 'Delicatessen Gourmet', status: 'suspensa', plano: 'mensal', entrou: '2026-07-01', entrou_dono: false,
    lojas: [['Gourmet Shopping', 'Recife', 6]],
    historico: [[null, 'teste', '2026-07-01', 'admin', 'Empresa cadastrada'], ['teste', 'ativa', '2026-07-31', 'admin', 'Primeiro pagamento'], ['ativa', 'suspensa', '2026-11-20', 'admin', 'Sem pagamento há 60 dias, avisado por telefone']] },
  { id: 'ex-boibom', nome: 'Açougue Boi Bom', status: 'cancelada', plano: 'mensal', entrou: '2026-06-10', entrou_dono: true,
    lojas: [['Boi Bom', 'Bezerros', 9]],
    historico: [[null, 'teste', '2026-06-10', 'admin', 'Empresa cadastrada'], ['teste', 'cancelada', '2026-07-12', 'admin', 'Desistiu depois do teste']] },
  { id: 'ex-verde', nome: 'Hortifruti Verde', status: 'isenta', plano: 'mensal', entrou: '2026-10-05', entrou_dono: true,
    lojas: [['Verde Feira', 'Caruaru', 18]],
    historico: [[null, 'teste', '2026-10-05', 'admin', 'Empresa cadastrada'], ['teste', 'isenta', '2026-10-20', 'admin', 'Parceiro do piloto: isento até o fim do piloto']] },
];
const STATUS_DA_LOJA: Record<string, string> = { teste: 'teste', ativa: 'ativa', atrasada: 'ativa', isenta: 'ativa', suspensa: 'suspensa', cancelada: 'cancelada' };

for (const e of EXEMPLOS) {
  const dono = await conta(`dono@${e.id}.test`, `Dono ${e.nome.split(' ').at(-1)}`, e.entrou_dono);
  const lote = db.batch();
  lote.set(db.doc(`orgs/${e.id}`), { nome: e.nome, cnpjRaiz: '', modoEquipe: 'independentes', criadaEm: ts(e.entrou) });
  lote.set(db.doc(`orgs/${e.id}/members/${dono}`), { uid: dono, nome: `Dono ${e.nome.split(' ').at(-1)}`, email: `dono@${e.id}.test`, papel: 'dono', lojas: [], ativo: true });
  lote.set(db.doc(`assinaturas/${e.id}`), {
    status: e.status, plano: e.plano, entrouEm: ts(e.entrou), atualizadaEm: ts(e.entrou),
    ...(e.testeAte ? { testeAte: e.testeAte } : {}), ...(e.desconto ? { desconto: e.desconto } : {}),
    historico: e.historico.map(([de, para, quando, origem, motivo]) => ({ de, para, quando: ts(quando), quem: origem === 'asaas' ? 'asaas' : admin, origem, motivo })),
  });
  await lote.commit();
  for (const [i, [nome, cidade, pessoas]] of e.lojas.entries()) {
    const loja = db.doc(`orgs/${e.id}/lojas/l${i + 1}`);
    await loja.set({ nome, cidade, cidadeId: cidade.toLowerCase(), uf: 'PE', segmento: 'comercio', cnpj: '', fuso: 'America/Sao_Paulo', assinatura: { status: STATUS_DA_LOJA[e.status], plano: e.plano } });
    const gravador = db.bulkWriter();
    for (let p = 1; p <= pessoas; p++) {
      void gravador.set(loja.collection('colaboradores').doc(`p${p}`), { nome: `Pessoa ${p}`, funcao: 'Função', setor: 'geral', turnoPadrao: 'manha', sexo: '', consentimentoWhatsApp: false, ativo: true, historicoLojas: [] });
    }
    await gravador.close();
  }
}

// A empresa do piloto: ativa desde o início do piloto.
if ((await db.doc('orgs/piloto').get()).exists) {
  await db.doc('assinaturas/piloto').set({
    status: 'ativa', plano: 'mensal', entrouEm: ts('2026-11-16'), atualizadaEm: ts('2026-12-01'),
    historico: [
      { de: null, para: 'teste', quando: ts('2026-11-16'), quem: admin, origem: 'admin', motivo: 'Empresa cadastrada' },
      { de: 'teste', para: 'ativa', quando: ts('2026-12-01'), quem: admin, origem: 'admin', motivo: 'Começo do piloto pago' },
    ],
  });
  const lojas = await db.collection('orgs/piloto/lojas').get();
  await Promise.all(lojas.docs.map(d => d.ref.update({ 'assinatura.status': 'ativa' })));
}
console.warn(`Pronto: admin@piloto.test (senha ${SENHA}) e ${EXEMPLOS.length} empresas de exemplo.`);
