// Grava a semente do piloto NO EMULADOR (Auth e Firestore). Apaga o que houver lá antes.
// Uso: npm run semente:piloto -w scripts   (sobe o emulador, grava e guarda em firebase-export-piloto/)
// Nunca grava em projeto de verdade: o ID é fixo (demo-*, que o Firebase só aceita no emulador)
// e os endereços precisam ser desta máquina.
// Publicar, reabrir e coberturas passam pelas funções do servidor, para a semente respeitar as mesmas regras.
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, type DocumentReference } from 'firebase-admin/firestore';
import {
  montarSemana, paraEntrada, paraPacote, retratoDaConfig, segundaDaSemana, semanasParaLer, somarDias, validarSemana,
  type Celula, type HorasExternas, type Linhas, type PacoteRegras,
} from '@escalafacil/motor';
import type { Colaborador, ConfigLoja, LinhaDaSemana } from '../../../packages/tipos/src/index.ts';
import { aprovarCobertura, pedirCobertura } from '../../../functions/src/coberturas.ts';
import type { Contexto } from '../../../functions/src/comum.ts';
import { feriadosDaLoja } from '../../../functions/src/padroes.ts';
import { hashDaPublicacao, publicarSemana, reabrirSemana } from '../../../functions/src/publicar.ts';
import { atualizarResumo } from '../../../functions/src/resumos.ts';
import { FERIADOS } from '../feriados.ts';
import { REGRAS } from '../regras.ts';
import {
  FERIAS as FERIAS_DO_PILOTO, GRUPO, HOJE, LOGINS, MARCACOES, ORG, SEMANA_ATUAL, SEMANAS_ANTES, SEMANAS_DEPOIS, SENHA_DO_EMULADOR, gerarLojas, type LojaDoPiloto,
} from './dados.ts';

const PROJETO = 'demo-escalafacil';
for (const nome of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST']) {
  const endereco = process.env[nome] ?? '';
  if (!/^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(endereco)) {
    console.error(`A semente do piloto só grava no emulador desta máquina, e ${nome} está "${endereco}". Use: npm run semente:piloto -w scripts`);
    process.exit(1);
  }
}
const app = initializeApp({ projectId: PROJETO });
const db = getFirestore(app);
const auth = getAuth(app);

await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJETO}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/${PROJETO}/accounts`, { method: 'DELETE' });

const AGORA = new Date(`${HOJE}T15:00:00Z`);
const como = (uid: string): Contexto => ({ db, auth, uid, admin: false, agora: AGORA });
const E = `orgs/${ORG}`;
const L = (loja: string) => `${E}/lojas/${loja}`;

const gravador = db.bulkWriter();
const gravar = (ref: DocumentReference, dados: object): void => { void gravador.set(ref, dados); };

// ---------- plataforma, empresa, lojas, equipe e logins ----------
REGRAS.forEach(r => gravar(db.doc(`regras/${r.id}`), r));
Object.entries(FERIADOS).forEach(([id, f]) => gravar(db.doc(`feriados/${id}`), f));
gravar(db.doc(E), { nome: 'Rede Piloto (dados de teste)', cnpjRaiz: '00000000', modoEquipe: 'compartilhada', criadaEm: AGORA });
gravar(db.doc(`${E}/grupos/${GRUPO.id}`), { nome: GRUPO.nome, lojas: GRUPO.lojas });

const lojas = gerarLojas(feriadosDaLoja([FERIADOS.nacional_2026, FERIADOS.nacional_2027]));
const feriasDe = (l: LojaDoPiloto) => [{ colaboradorId: l.pessoas[FERIAS_DO_PILOTO.indice]?.id ?? '', inicio: FERIAS_DO_PILOTO.inicio, fim: FERIAS_DO_PILOTO.fim }];
for (const l of lojas) {
  gravar(db.doc(L(l.id)), l.loja);
  gravar(db.doc(`${L(l.id)}/config/atual`), l.config);
  feriasDe(l).forEach(f => gravar(db.doc(`${L(l.id)}/ferias/ferias-1`), { ...f, criadaPor: `gerente-${l.id}`, criadaEm: AGORA }));
  l.pessoas.forEach(p => {
    gravar(db.doc(`${L(l.id)}/colaboradores/${p.id}`), p.dados);
    gravar(db.doc(`${L(l.id)}/documentos/${p.id}`), { cpf: p.cpf });
  });
}
for (const { uid, email, nome, papel, lojas: lista } of LOGINS) {
  await auth.createUser({ uid, email, displayName: nome, password: SENHA_DO_EMULADOR, emailVerified: true });
  gravar(db.doc(`${E}/members/${uid}`), { uid, nome, email, papel, lojas: lista, ativo: true });
}

// ---------- quem cobre a outra loja do grupo ----------
type Cobertura = { pessoa: string; base: string; destino: string; dia: string; turno: string; setor: string };
const doGrupo = (id: string) => lojas.find(l => l.id === id) as LojaDoPiloto;
const [lojaA, lojaB] = [doGrupo(GRUPO.lojas[0] ?? ''), doGrupo(GRUPO.lojas[1] ?? '')];
/** Em cada semana: 6 pessoas do Centro cobrem 1 dia na Boa Vista, e 4 da Boa Vista cobrem 1 dia no Centro. */
const coberturas: Cobertura[] = [SEMANA_ATUAL, ...SEMANAS_DEPOIS].flatMap(semana => [[lojaA, lojaB, 6], [lojaB, lojaA, 4]].flatMap(x => {
  const [base, destino, quantas] = x as [LojaDoPiloto, LojaDoPiloto, number];
  return Array.from({ length: quantas }, (_, i): Cobertura => {
    const p = base.pessoas[15 + i * 2];
    const setores = destino.config.setores;
    // Dia 3 (quinta) ou 5 (sábado) para não cair em feriado nem em dia que já passou.
    return { pessoa: p?.id ?? '', base: base.id, destino: destino.id, dia: somarDias(semana, i % 2 ? 5 : 3), turno: p?.dados.turnoPadrao ?? '', setor: (setores.find(s => s.id === p?.dados.setor) ?? setores[0])?.id ?? '' };
  });
}));
const externasDe = (l: LojaDoPiloto): HorasExternas => {
  const x: HorasExternas = {};
  coberturas.filter(c => c.base === l.id).forEach(c => {
    const t = doGrupo(c.destino).config.turnos.find(y => y.id === c.turno);
    if (t) (x[c.pessoa] ??= []).push({ data: c.dia, lojaId: c.destino, inicio: t.inicio, fim: t.fim, pausaMin: t.pausaMin });
  });
  return x;
};

// ---------- semanas ----------
const pacotes = REGRAS.map(paraPacote);
/** Antes de 16/12/2026 não há pacote de regras. Este vale só aqui, para montar semanas de 44h parecidas com as de verdade. */
const pacoteAntes: PacoteRegras = { ...(pacotes[0] as PacoteRegras), id: 'antes-da-5x2', inicio: '2020-01-01', fim: somarDias(SEMANA_ATUAL, -1), limiteSemanalMin: 44 * 60, limiteDiarioMin: 8 * 60 + 48 };
const FOLGA: Celula = { tipo: 'FOLGA', turnoId: '' };
/** Semanas que ficam sem escala, para testar "Montar a escala". */
const NAO_MONTADAS = new Set(['gravata-matriz|2026-12-28', 'gravata-delicatessen|2026-12-28']);

/** As férias ficam na caixa delas: a linha da semana guarda só o que estava escalado. */
const semFerias = (linhas: Linhas): Linhas => Object.fromEntries(Object.entries(linhas).map(([id, dias]) => [id, dias.map(c => (c.ferias ? { ...FOLGA } : c))]));

function montarLoja(l: LojaDoPiloto): Map<string, Linhas> {
  const semanas = new Map<string, Linhas>();
  const colaboradores = (config: ConfigLoja): Record<string, Colaborador> => Object.fromEntries(l.pessoas.map(p => {
    const i = l.config.turnos.findIndex(t => t.id === p.dados.turnoPadrao);
    return [p.id, { ...p.dados, turnoPadrao: config.turnos[i]?.id ?? '' }];
  }));
  for (const semana of [...SEMANAS_ANTES, SEMANA_ATUAL, ...SEMANAS_DEPOIS]) {
    if (NAO_MONTADAS.has(`${l.id}|${semana}`)) continue;
    const antes = semana < SEMANA_ATUAL;
    const config = antes ? { ...l.configAntes, historico: [] } : l.config;
    const base: Linhas = {};
    MARCACOES.filter(m => m.semana === semana).forEach(m => {
      const id = l.pessoas[m.indice]?.id ?? '';
      base[id] = Array.from({ length: 7 }, (_, d): Celula => (!m.dias.includes(d) ? { ...FOLGA }
        : m.motivo === 'Folga' ? { ...FOLGA, manual: true } : { tipo: 'AUSENCIA', turnoId: '' }));
    });
    semanas.set(semana, base);
    const dados = { loja: l.loja, config, colaboradores: colaboradores(config), pacotes: antes ? [pacoteAntes] : pacotes, ferias: feriasDe(l) };
    semanas.set(semana, montarSemana(paraEntrada(dados, l.id, semana, semana, semanas, externasDe(l)), { manterManual: true }));
    semanas.set(semana, semFerias(semanas.get(semana) ?? {}));
  }
  return semanas;
}

function ausenciasDe(l: LojaDoPiloto, semana: string, id: string, dias: Celula[]): LinhaDaSemana['ausencias'] {
  const m = MARCACOES.filter(x => x.semana === semana && l.pessoas[x.indice]?.id === id && x.motivo !== 'Folga');
  return dias.flatMap((c, dia) => (c.tipo === 'AUSENCIA' ? [{ dia, motivo: m[0]?.motivo ?? 'Ausência' }] : []));
}

/** Problemas de propósito na Delicatessen Gravatá, para o Escaleto ter o que explicar. */
function estragar(semanas: Map<string, Linhas>, l: LojaDoPiloto): void {
  const s = semanas.get(SEMANA_ATUAL);
  const trabalham = Object.entries(s ?? {}).filter(([, d]) => d.filter(c => c.tipo === 'TURNO').length === 5);
  const [semFolga, semDomingo] = [trabalham[0], trabalham.find(([id, d], i) => i > 0 && d[6]?.tipo === 'FOLGA' && l.pessoas.find(p => p.id === id)?.dados.sexo === 'F')];
  // Sexto dia de trabalho: passa das 42h e fica com 1 folga só.
  const livre = semFolga?.[1].findIndex(c => c.tipo === 'FOLGA') ?? -1;
  if (semFolga && livre >= 0) semFolga[1][livre] = { tipo: 'TURNO', turnoId: l.pessoas.find(p => p.id === semFolga[0])?.dados.turnoPadrao ?? '', manual: true };
  // Só 4 dias de trabalho: folgas demais.
  const dia = semDomingo?.[1].findIndex(c => c.tipo === 'TURNO') ?? -1;
  if (semDomingo && dia >= 0) semDomingo[1][dia] = { ...FOLGA, manual: true };
}

for (const l of lojas) {
  const semanas = montarLoja(l);
  if (l.id === 'gravata-delicatessen') estragar(semanas, l);
  for (const [semana, linhas] of semanas) {
    const ref = db.doc(`${L(l.id)}/semanas/${semana}`);
    const antes = semana < SEMANA_ATUAL;
    const domingo = new Date(`${somarDias(semana, -3)}T18:00:00Z`);
    const retrato = retratoDaConfig({ ...l.configAntes, historico: [] }, semana, linhas);
    gravar(ref, antes
      ? { status: 'publicada', retrato, versao: 1, pacoteUsado: pacoteAntes.id, publicadaPor: `gerente-${l.id}`, publicadaEm: domingo }
      : { status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' });
    Object.entries(linhas).forEach(([id, dias]) => gravar(ref.collection('linhas').doc(id),
      { dias, ausencias: ausenciasDe(l, semana, id, dias), versao: 1, atualizadoPor: `gerente-${l.id}` }));
    if (antes) {
      gravar(db.doc(`${L(l.id)}/publicacoes/${semana}_v1`), {
        semana, versao: 1, linhas, config: retrato, hash: hashDaPublicacao(semana, linhas, pacoteAntes.id, retrato), pacote: pacoteAntes.id,
        publicadaPor: `gerente-${l.id}`, publicadaEm: domingo,
      });
      const colaboradores = Object.fromEntries(l.pessoas.map(p => [p.id, p.dados]));
      const { resumo } = validarSemana(paraEntrada({ loja: l.loja, config: l.config, colaboradores, pacotes: [pacoteAntes] }, l.id, semana, HOJE,
        new Map(semanasParaLer(semana).flatMap(w => (w < SEMANA_ATUAL && semanas.has(w) ? [[w, semanas.get(w) ?? {}] as const] : []))), {}));
      gravar(db.doc(`${L(l.id)}/resumos/${semana}`), {
        semana, status: 'publicada', coberturas: 0, alertas: 0, bloqueios: 0, atualizadoEm: domingo,
        minutosPorColaborador: Object.fromEntries(Object.entries(resumo.porColaborador).map(([id, r]) => [id, r.minutosTrabalhados])),
      });
    }
  }
}
await gravador.close();

// ---------- pelas funções do servidor: coberturas, publicar e reabrir ----------
const falhas: string[] = [];
async function tentar(oQue: string, f: () => Promise<unknown>): Promise<void> {
  try { await f(); } catch (e) {
    const det = (e as { details?: { problemas?: { mensagem: string }[] } }).details?.problemas ?? [];
    falhas.push(`${oQue}: ${(e as Error).message}${det.length ? ` [${[...new Set(det.map(p => p.mensagem))].slice(0, 3).join(' | ')}]` : ''}`);
  }
}
for (const c of coberturas) {
  await tentar(`Cobertura de ${c.pessoa} em ${c.dia}`, async () => {
    const { id } = await pedirCobertura(como(`supervisor-${c.destino}`), { org: ORG, lojaBase: c.base, lojaDestino: c.destino, colaboradorId: c.pessoa, dia: c.dia, turnoId: c.turno, setor: c.setor });
    // A última semana fica esperando resposta, para testar aprovar e recusar na tela.
    if (segundaDaSemana(c.dia) !== SEMANAS_DEPOIS.at(-1)) await aprovarCobertura(como('dono'), { org: ORG, id });
  });
}
const publicar = (loja: string, semana: string) => tentar(`Publicar ${loja} em ${semana}`, () => publicarSemana(como(`gerente-${loja}`), { org: ORG, loja, semana }));
for (const loja of ['caruaru-centro', 'caruaru-boa-vista', 'caruaru-salgado', 'gravata-matriz', 'caruaru-delicatessen']) await publicar(loja, SEMANA_ATUAL);
await publicar('caruaru-salgado', '2026-12-21');
// Uma semana com duas versões, para o Histórico.
await tentar('Reabrir gravata-matriz', () => reabrirSemana(como('supervisor-gravata-matriz'), { org: ORG, loja: 'gravata-matriz', semana: SEMANA_ATUAL, motivo: 'Troca de folga pedida pela equipe da padaria.' }));
await publicar('gravata-matriz', SEMANA_ATUAL);
for (const l of lojas) for (const semana of [SEMANA_ATUAL, ...SEMANAS_DEPOIS]) await atualizarResumo(db, ORG, l.id, semana, AGORA);

// ---------- conferência ----------
const pessoas = lojas.reduce((n, l) => n + l.pessoas.length, 0);
console.warn(`\nSemente do piloto gravada no emulador (${PROJETO}): ${lojas.length} lojas, ${pessoas} pessoas, ${LOGINS.length} logins.`);
for (const l of lojas) {
  const r = await db.collection(`${L(l.id)}/resumos`).where('semana', '>=', SEMANA_ATUAL).get();
  console.warn(`  ${l.loja.nome} (${l.loja.cidade}), ${l.pessoas.length} pessoas: ${r.docs.map(d => `${d.id} ${d.get('status')}, ${d.get('bloqueios')} bloqueios, ${d.get('alertas')} alertas`).join(' · ')}`);
}
if (falhas.length) { console.error(`\n${falhas.length} passos recusados pelo servidor:\n- ${falhas.join('\n- ')}`); process.exitCode = 1; }
