// Acompanhamento semanal do piloto: só LÊ o banco (não grava nada).
// Uso: node acompanhamento/acompanhamento.ts --destino emulador|dev|prod --org piloto [--semana 2027-01-04]
// Sem --semana, usa a semana que começa na próxima segunda (a que os gerentes estão montando).
// Erros do servidor não ficam no banco: veja o Error Reporting do projeto (link no fim).
// Em cada loja que publicou, refaz a conta da lei sobre a última publicação da semana (lei.ts),
// sem usar o resumo do servidor: é a rede de segurança do piloto.
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore, type Timestamp } from 'firebase-admin/firestore';
import { NOMES_DIAS, paraPacote, semanasParaLer, type DadosDaLoja as DadosDoMotor, type HorasExternas, type Linhas } from '@escalafacil/motor';
import type { Cobertura, Colaborador, ConfigLoja, DocRegras, Empresa, Ferias, Jornada, LinhaDaSemana, Loja, Publicacao, RetratoDaConfig, Semana } from '@escalafacil/tipos';
import { conferirLei } from './lei.ts';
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

/** A última publicação da semana, conferida de novo pelo motor, só com dados das caixas. */
async function conferirLoja(db: Firestore, lojaId: string, loja: Loja): Promise<DadosDaLoja['lei']> {
  const L = `orgs/${org}/lojas/${lojaId}`;
  const pubs = await db.collection(`${L}/publicacoes`).where('semana', '==', semana).get();
  const publicacao = pubs.docs.map(d => d.data() as Publicacao).sort((a, b) => b.versao - a.versao)[0];
  if (!publicacao) return undefined;
  const [configSnap, colabs, ferias, empresa] = await Promise.all([
    db.doc(`${L}/config/atual`).get(),
    db.collection(`${L}/colaboradores`).get(),
    db.collection(`${L}/ferias`).get(),
    db.doc(`orgs/${org}`).get(),
  ]);
  const config = configSnap.data() as ConfigLoja | undefined;
  if (!config) return { versao: publicacao.versao, bloqueios: 0, semCadastro: 0, problemas: ['sem configuração da loja: conferência não feita'] };
  const regras = await db.collection('regras').where('conjunto', '==', config.pacoteRegras).get();
  const datas = semanasParaLer(semana);
  const [semanasDocs, linhas, coberturas] = await Promise.all([
    Promise.all(datas.map(s => db.doc(`${L}/semanas/${s}`).get())),
    Promise.all(datas.map(s => db.collection(`${L}/semanas/${s}/linhas`).get())),
    db.collection(`orgs/${org}/coberturas`).where('lojaDestino', '==', lojaId).where('status', '==', 'aprovada').get(),
  ]);
  // Como no servidor: rascunho que vem depois não aponta problema na semana publicada.
  const conta = (s: string, i: number) => s <= semana || (semanasDocs[i]?.data() as Semana | undefined)?.status === 'publicada';
  const semanas = new Map<string, Linhas>(datas.filter(conta).map(s => [s, datas.indexOf(s)] as const).map(([s, i]) => [s, Object.fromEntries((linhas[i]?.docs ?? []).map(d => [d.id, (d.data() as LinhaDaSemana).dias]))]));
  const retratos = new Map<string, RetratoDaConfig>(datas.flatMap((s, i) => {
    const r = (semanasDocs[i]?.data() as Semana | undefined)?.retrato;
    return r && s !== semana ? [[s, r] as const] : [];
  }));
  const externas: HorasExternas = {};
  if ((empresa.data() as Empresa | undefined)?.modoEquipe === 'compartilhada') {
    const jornadas = await db.collection(`orgs/${org}/jornadas`).where('lojaBase', '==', lojaId).get();
    jornadas.docs.map(d => d.data() as Jornada).filter(j => datas.includes(j.semana)).forEach(j => {
      const fora = j.dias.filter(x => x.lojaId !== lojaId);
      if (fora.length) (externas[j.colaboradorId] ??= []).push(...fora);
    });
  }
  const primeira = await db.collection(`${L}/publicacoes`).orderBy('semana').limit(1).select('semana').get();
  const dados: DadosDoMotor = {
    loja, config,
    primeiraPublicada: (primeira.docs[0]?.get('semana') as string | undefined) ?? null,
    colaboradores: Object.fromEntries(colabs.docs.map(d => [d.id, d.data() as Colaborador])),
    pacotes: regras.docs.map(d => paraPacote(d.data() as DocRegras)),
    ferias: ferias.docs.map(d => d.data() as Ferias),
    coberturas: coberturas.docs.map(d => d.data() as Cobertura),
  };
  if (!dados.pacotes.length) return { versao: publicacao.versao, bloqueios: 0, semCadastro: 0, problemas: [`pacote de regras "${config.pacoteRegras}" não encontrado: conferência não feita`] };
  const r = conferirLei(dados, lojaId, publicacao, semanas, externas, retratos);
  return {
    versao: r.versao, bloqueios: r.bloqueios, semCadastro: r.semCadastro.length,
    problemas: r.problemas.map(p => `${p.pessoa}${p.dia === null ? '' : `, ${NOMES_DIAS[p.dia] ?? p.dia}`}: ${p.mensagem}`),
  };
}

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
    lei: await conferirLoja(db, l.id, l.data() as Loja),
  };
}));
dados.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
process.stdout.write(`${relatorio(semana, dados.map(d => linhaDaLoja(semana, d)))}\n`);
if (destino !== 'emulador') process.stdout.write(`\nErros do servidor: https://console.cloud.google.com/errors?project=${projectId}\n`);
