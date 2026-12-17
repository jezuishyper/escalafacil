// Acompanhamento semanal do piloto: só LÊ o banco (não grava nada).
// Uso: node acompanhamento/acompanhamento.ts --destino emulador|dev|prod --org piloto [--semana 2027-01-04]
// Sem --semana, usa a semana que começa na próxima segunda (a que os gerentes estão montando).
// Erros do servidor não ficam no banco: veja o Error Reporting do projeto (link no fim).
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, type Timestamp } from 'firebase-admin/firestore';
import { linhaDaLoja, relatorio, type DadosDaLoja } from './metricas.ts';

const PROJETOS: Record<string, string> = { emulador: 'demo-escalafacil', dev: 'escalafacil-dev-44012', prod: 'escalafacil-prod-83fed' };
const arg = (nome: string) => { const i = process.argv.indexOf(nome); return i >= 0 ? process.argv[i + 1] ?? '' : ''; };
const destino = arg('--destino');
const org = arg('--org');
const projectId = PROJETOS[destino];
if (!projectId || !org) {
  console.error('Use: node acompanhamento/acompanhamento.ts --destino emulador|dev|prod --org <empresa> [--semana AAAA-MM-DD]');
  process.exit(1);
}
if (destino === 'emulador') process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';

/** Próxima segunda (ou hoje, se for segunda), no horário de Pernambuco. */
function proximaSegunda(): string {
  const hoje = new Date(Date.now() - 3 * 3_600_000);
  const d = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), hoje.getUTCDate()));
  d.setUTCDate(d.getUTCDate() + ((8 - d.getUTCDay()) % 7));
  return d.toISOString().slice(0, 10);
}
const semana = arg('--semana') || proximaSegunda();
if (!/^\d{4}-\d{2}-\d{2}$/.test(semana) || new Date(`${semana}T12:00:00Z`).getUTCDay() !== 1) {
  console.error('A semana é a data da segunda-feira, como 2027-01-04.');
  process.exit(1);
}

const db = getFirestore(initializeApp({ projectId }));
const data = (t: unknown) => (t && typeof (t as Timestamp).toDate === 'function' ? (t as Timestamp).toDate() : undefined);
const lojas = await db.collection(`orgs/${org}/lojas`).get();
const dados: DadosDaLoja[] = await Promise.all(lojas.docs.map(async l => {
  const L = `orgs/${org}/lojas/${l.id}`;
  const [s, r, p, e] = await Promise.all([
    db.doc(`${L}/semanas/${semana}`).get(),
    db.doc(`${L}/resumos/${semana}`).get(),
    db.doc(`${L}/publicacoes/${semana}_v1`).get(),
    db.collection(`${L}/envios`).where('semana', '==', semana).count().get(),
  ]);
  return {
    id: l.id,
    nome: String(l.get('nome') ?? l.id),
    semana: s.exists ? { status: s.get('status') as 'rascunho' | 'publicada', versao: Number(s.get('versao') ?? 1), criadaEm: data(s.get('criadaEm')) } : undefined,
    primeiraPublicacao: data(p.get('publicadaEm')),
    resumo: r.exists ? { bloqueios: Number(r.get('bloqueios') ?? 0), alertas: Number(r.get('alertas') ?? 0), coberturas: Number(r.get('coberturas') ?? 0) } : undefined,
    envios: e.data().count,
  };
}));
dados.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
process.stdout.write(`${relatorio(semana, dados.map(d => linhaDaLoja(semana, d)))}\n`);
if (destino !== 'emulador') process.stdout.write(`\nErros do servidor: https://console.cloud.google.com/errors?project=${projectId}\n`);
