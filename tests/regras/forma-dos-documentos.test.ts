// Teste de forma, parte 2: com documentos na forma real (scripts/producao/formas.ts: mesmos campos e tipos, valores
// inventados), faz no emulador, com as regras daqui, as gravações que o app faz, pelas funções do próprio app:
// Salvar da Loja, importar configuração, editar e desligar colaborador, montar a semana e mudar um dia.
// FORMAS=<arquivo> usa a cópia do dev ou do prod; sem ela, um exemplo inventado (assim roda sempre na bateria).
import { readFileSync } from 'node:fs';
import { deleteApp as fecharAdmin, initializeApp as iniciarAdmin } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { montarSemana, paraEntrada, paraPacote, type Celula } from '@escalafacil/motor';
import type { Colaborador, ConfigLoja, LinhaDaSemana, Loja, RetratoDaConfig, TurnoPronto } from '@escalafacil/tipos';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { conectarNoEmulador, PROJETO_DE_TESTE, type ConexaoDeTeste } from '../../apps/web/testes/emulador.js';
import { REGRAS } from '../../scripts/sementes/regras.js';

const app = vi.hoisted(() => {
  const memoria = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => memoria.get(k) ?? null, setItem: (k: string, v: string) => { memoria.set(k, String(v)); },
      removeItem: (k: string) => { memoria.delete(k); }, clear: () => memoria.clear(), key: () => null, get length() { return memoria.size; },
    },
  });
  return { conexao: undefined as unknown };
});
vi.mock('../../apps/web/src/dados/firebase.js', () => ({ fb: () => app.conexao }));

const { lerDocumento, observarDocumentosDe, observarEquipe, salvarColaborador } = await import('../../apps/web/src/dados/equipe.js');
const { garantirRascunho, gravarLinha, lerLinha, marcarTurnoPronto, observarTurnosProntos } = await import('../../apps/web/src/dados/escala.js');
const { observarConfig, salvarConfig } = await import('../../apps/web/src/dados/lojas.js');
const { cadastroParaGravar } = await import('../../apps/web/src/equipe/cadastro.js');
const { domingosDoCadastro } = await import('../../apps/web/src/equipe/domingos-antes.js');
const { ehDoMeuTurno, possoGravar } = await import('../../apps/web/src/escala/gerente-de-turno.js');
const { linhasDoTurno } = await import('../../apps/web/src/escala/turno-pronto.js');
const { linhaNova } = await import('../../apps/web/src/escala/gravacoes.js');
const { configParaSalvar } = await import('../../apps/web/src/loja/salvar-config.js');
const { lerAbaLoja, planejarConfig } = await import('../../apps/web/src/loja/importar-config.js');

type Doc = Record<string, unknown>;
type FormaDaLoja = { config: Doc | null; colaboradores: Record<string, Doc>; semanas: Record<string, { semana: Doc; linhas: Record<string, Doc> }> };

const HOJE = '2027-12-28';
/** Semana que nenhuma loja tem: é a que o teste cria e monta. */
const NOVA = '2028-02-06';
const FOLGA: Celula = { tipo: 'FOLGA', turnoId: '' };
const EXEMPLO: FormaDaLoja[] = [{
  config: {
    dias: [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: true, inicio: '07:00', fim: '20:00' })), modo: 'turnos', pacoteRegras: '2026-12', anteciparFase40h: false, historico: [], feriados: [], turnosArquivados: [],
    turnos: [{ id: 't1', nome: 'Abertura', codigo: 'T1', inicio: '07:00', fim: '15:20', pausaMin: 60, pausaInicio: '11:00', setores: ['cx'] }, { id: 't2', nome: 'Tarde', codigo: 'T2', inicio: '11:40', fim: '20:00', pausaMin: 60 }],
    setores: [{ id: 'cx', nome: 'Caixa', minimo: 1, modoMinimo: 'dia', minimoPorDia: { sab: 2 } }],
    datasEspeciais: [{ data: '2027-12-24', nome: 'Véspera', minimos: { cx: 2 } }],
  },
  colaboradores: {
    ana: { nome: 'Ana Teste', funcao: 'Caixa', setor: 'cx', turnoPadrao: 't1', sexo: 'F', consentimentoWhatsApp: false, ativo: true, historicoLojas: [], tipo: 'fixa', domingosSeguidosAntes: 1, semanaDoHistorico: '2027-12-27' },
    bia: { nome: 'Bia Teste', funcao: '', setor: '', turnoPadrao: '', sexo: '', consentimentoWhatsApp: false, ativo: true, historicoLojas: [], tipo: 'folguista' },
  },
  semanas: {
    '2027-12-26': { semana: { status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' }, linhas: { ana: { dias: [1, 2, 3, 4, 5, 6, 7].map(d => (d > 1 && d < 7 ? { tipo: 'TURNO', turnoId: 't1', manual: true } : FOLGA)), ausencias: [], versao: 3, atualizadoPor: 'x' } } },
    '2027-12-19': { semana: { status: 'publicada', versao: 1, pacoteUsado: '2026-12-42h', publicadaPor: 'x', publicadaEm: { __carimbo__: true } }, linhas: { ana: { dias: Array(7).fill(FOLGA), ausencias: [], versao: 1, atualizadoPor: 'x' } } },
  },
}];
const LOJAS = process.env.FORMAS ? JSON.parse(readFileSync(process.env.FORMAS, 'utf8')) as FormaDaLoja[] : EXEMPLO;

/** O turno do gerente de turno de cada loja: o da primeira pessoa da equipe fixa que tem um. */
const turnoDoGerente = (l: FormaDaLoja) => String(Object.values(l.colaboradores).find(c => c.tipo !== 'folguista' && c.turnoPadrao)?.turnoPadrao ?? '');

const HOST = process.env.FIRESTORE_EMULATOR_HOST ?? '';
const admin = iniciarAdmin({ projectId: PROJETO_DE_TESTE }, 'servidor-formas');
const db = getFirestore(admin);
const ORG = 'E';
const conexoes = new Map<string, ConexaoDeTeste>();
const entrar = (uid: string) => {
  const c = conexoes.get(uid) ?? conectarNoEmulador(uid, HOST, '127.0.0.1:1');
  conexoes.set(uid, c);
  app.conexao = c;
};
const comCarimbo = (v: unknown): unknown => {
  if (Array.isArray(v)) return v.map(comCarimbo);
  if (!v || typeof v !== 'object') return v;
  return '__carimbo__' in v ? Timestamp.fromMillis(0) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, comCarimbo(x)]));
};
const primeira = <T>(assinar: (ok: (v: T) => void, falhou: (e: unknown) => void) => () => void, aceitar: (v: T) => boolean) => new Promise<T>((ok, falhou) => {
  let pronto = false;
  const desligar = assinar(v => { if (!pronto && aceitar(v)) { pronto = true; ok(v); queueMicrotask(() => desligar()); } }, falhou);
});
/** Roda para cada item e junta as recusas: a lista diz a posição e os campos, nunca um valor. */
async function semRecusa(itens: [string, unknown, () => Promise<unknown>][]): Promise<number> {
  const recusas: string[] = [];
  for (const [onde, d, f] of itens) await f().catch((e: { code?: string; message?: string }) => recusas.push(`${onde} [${Object.keys(d as object).sort().join(',')}]: ${e.code ?? e.message}`));
  expect(recusas).toEqual([]);
  return itens.length;
}

beforeAll(async () => {
  if (!/^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(HOST)) throw new Error('Rode com o emulador: npm test -w tests/regras');
  await fetch(`http://${HOST}/emulator/v1/projects/${PROJETO_DE_TESTE}/databases/(default)/documents`, { method: 'DELETE' });
  const w = db.bulkWriter();
  void w.set(db.doc(`orgs/${ORG}`), { nome: 'E', cnpjRaiz: '', modoEquipe: 'independentes' });
  void w.set(db.doc(`orgs/${ORG}/members/dono`), { uid: 'dono', nome: 'dono', email: '', papel: 'dono', lojas: [], ativo: true });
  LOJAS.forEach((l, i) => {
    const L = `orgs/${ORG}/lojas/l${i}`;
    void w.set(db.doc(`orgs/${ORG}/members/sup${i}`), { uid: `sup${i}`, nome: 's', email: '', papel: 'supervisor', lojas: [`l${i}`], ativo: true });
    void w.set(db.doc(`orgs/${ORG}/members/ger${i}`), { uid: `ger${i}`, nome: 'g', email: '', papel: 'gerente', lojas: [`l${i}`], ativo: true });
    void w.set(db.doc(`orgs/${ORG}/members/gt${i}`), { uid: `gt${i}`, nome: 'gt', email: '', papel: 'gerente', lojas: [`l${i}`], ativo: true, turnosPorLoja: { [`l${i}`]: [turnoDoGerente(l)] } });
    void w.set(db.doc(L), { nome: 'L', cidade: 'C', cidadeId: 'c', uf: 'PE', segmento: 'comercio', cnpj: '', fuso: 'America/Recife', assinatura: { status: 'ativa', plano: 'mensal' } } satisfies Loja);
    if (l.config) void w.set(db.doc(`${L}/config/atual`), comCarimbo(l.config) as Doc);
    for (const [id, c] of Object.entries(l.colaboradores)) void w.set(db.doc(`${L}/colaboradores/${id}`), comCarimbo(c) as Doc);
    for (const [s, x] of Object.entries(l.semanas)) {
      void w.set(db.doc(`${L}/semanas/${s}`), comCarimbo(x.semana) as Doc);
      for (const [id, linha] of Object.entries(x.linhas)) void w.set(db.doc(`${L}/semanas/${s}/linhas/${id}`), comCarimbo(linha) as Doc);
    }
  });
  await w.close();
}, 120_000);
afterAll(async () => { for (const c of conexoes.values()) await c.fechar(); await fecharAdmin(admin); });

const lerConfig = (loja: string) => primeira<ConfigLoja | null>((ok, erro) => observarConfig(ORG, loja, ok, erro), c => !!c) as Promise<ConfigLoja>;
const mudarUmDia = async (loja: string, semana: string, colab: string) => {
  const atual = await lerLinha(ORG, loja, semana, colab);
  if (!atual) throw new Error('linha sumiu');
  const dias = atual.dias.map((c, d): Celula => (d === 0 ? { ...FOLGA, manual: true } : c));
  await gravarLinha(ORG, loja, linhaNova(semana, colab, dias, atual));
};

describe.each(LOJAS.map((l, i) => ({ l, i, loja: `l${i}` })))('Forma dos documentos, loja $i: as regras aceitam o que o app grava', ({ l, i, loja }) => {
  it.runIf(l.config)('Loja: importar a configuração e salvar, com o dono', async () => {
    let n = 0;
    for (const uid of ['dono']) {
      entrar(uid);
      const antes = await lerConfig(loja);
      const lida = lerAbaLoja([
        ['Dia', 'Abre', 'Fecha', 'Fechado'], ['Todos os dias', '07:00', '20:00', ''], ['Código', 'Nome', 'Entrada', 'Saída', 'Pausa (min)'], ['X1', `Turno ${uid}`, '08:00', '16:20', '60'],
        ['Setor', 'Mínimo', 'Tipo de mínimo'], ...antes.setores.map(s => [s.nome, '1', 'por dia']),
      ]);
      expect(lida.erros).toEqual([]);
      const pacote = paraPacote(REGRAS[0] as Parameters<typeof paraPacote>[0]);
      const r = planejarConfig(antes, lida.lida, { pacote, equipe: [], novoId: p => `${p}_novo${++n}` });
      if (!r.plano) throw new Error(`a importação achou ${r.erros.length} erro(s)`);
      await salvarConfig(ORG, loja, configParaSalvar(antes, r.plano.nova, HOJE));
      // Salvar da Loja, por cima da configuração na forma real.
      const rascunho = JSON.parse(JSON.stringify(antes)) as ConfigLoja;
      if (rascunho.dias[0]) rascunho.dias[0].aberto = !rascunho.dias[0].aberto;
      await salvarConfig(ORG, loja, configParaSalvar(antes, rascunho, HOJE));
    }
  }, 60_000);

  it('Equipe: editar cada pessoa, marcar os domingos, desligar e religar, com o gerente', async () => {
    entrar(`ger${i}`);
    const equipe = await primeira<(Colaborador & { id: string })[]>((ok, erro) => observarEquipe(ORG, loja, ok, erro), e => e.length === Object.keys(l.colaboradores).length);
    const form = (c: Colaborador) => ({ nome: c.nome, funcao: c.funcao, setor: c.setor, turnoPadrao: c.turnoPadrao, sexo: c.sexo, consentimentoWhatsApp: c.consentimentoWhatsApp, tipo: c.tipo ?? 'fixa' as const, ...domingosDoCadastro(c, HOJE) });
    expect(await semRecusa(equipe.map((c, n) => [`pessoa ${n}`, l.colaboradores[c.id], async () => {
      const gravar = (f: ReturnType<typeof form>, ativo?: boolean) => salvarColaborador(ORG, loja, c.id, cadastroParaGravar(c, f, { temTelefone: false, ...(ativo === undefined ? {} : { ativo }) }), { cpf: '', telefone: '' });
      await gravar(form(c));
      await gravar({ ...form(c), domingosSeguidosAntes: 1, semanaDoHistorico: '2027-12-27' });
      await gravar(form(c), false);
      await gravar(form(c), c.ativo);
    }]))).toBe(equipe.length);
  }, 180_000);

  it('Equipe: o supervisor edita cada pessoa sem documento; o gerente de turno, só as do turno dele', async () => {
    const meus = [turnoDoGerente(l)];
    for (const uid of [`sup${i}`, `gt${i}`]) {
      entrar(uid);
      const equipe = await primeira<(Colaborador & { id: string })[]>((ok, erro) => observarEquipe(ORG, loja, ok, erro), e => e.length === Object.keys(l.colaboradores).length);
      await semRecusa(equipe.map((c, n) => [`${uid.slice(0, 2)}, pessoa ${n}`, l.colaboradores[c.id], async () => {
        const f = { nome: c.nome, funcao: c.funcao, setor: c.setor, turnoPadrao: c.turnoPadrao, sexo: c.sexo, consentimentoWhatsApp: c.consentimentoWhatsApp, tipo: c.tipo ?? 'fixa' as const, ...domingosDoCadastro(c, HOJE) };
        const gravacao = salvarColaborador(ORG, loja, c.id, cadastroParaGravar(c, f, { temTelefone: true }), null);
        if (uid.startsWith('sup') || ehDoMeuTurno(c, meus)) await gravacao;
        else await expect(gravacao).rejects.toMatchObject({ code: 'permission-denied' });
      }]));
    }
  }, 180_000);

  it('Documentos (C2): o gerente de turno lê só os das pessoas dele; o da loja inteira lê todos; o supervisor, nenhum', async () => {
    const ids = Object.keys(l.colaboradores);
    // Celular inventado: os Documentos de verdade nunca são lidos do prod.
    await Promise.all(ids.map(id => db.doc(`orgs/${ORG}/lojas/${loja}/documentos/${id}`).set({ telefone: '81900000000' })));
    const dele = ids.filter(id => ehDoMeuTurno(l.colaboradores[id] as unknown as Colaborador, [turnoDoGerente(l)]));
    entrar(`gt${i}`);
    let vistos: Record<string, object> = {};
    const o = observarDocumentosDe(ORG, loja, d => { vistos = d; });
    o.ver(ids);
    await vi.waitFor(() => { expect(Object.keys(vistos).sort()).toEqual([...dele].sort()); }, { timeout: 20_000, interval: 50 });
    o.desligar();
    await semRecusa(ids.filter(id => !dele.includes(id)).map((id, n) => [`gerente de turno, documento ${n}`, l.colaboradores[id], () => expect(lerDocumento(ORG, loja, id)).rejects.toMatchObject({ code: 'permission-denied' })]));
    entrar(`ger${i}`);
    await semRecusa(ids.map((id, n) => [`gerente, documento ${n}`, l.colaboradores[id], () => lerDocumento(ORG, loja, id)]));
    entrar(`sup${i}`);
    await semRecusa(ids.map((id, n) => [`supervisor, documento ${n}`, l.colaboradores[id], () => expect(lerDocumento(ORG, loja, id)).rejects.toMatchObject({ code: 'permission-denied' })]));
    if (process.env.FORMAS) console.warn(`loja ${i}, documentos: ${dele.length} lidos pelo gerente de turno, ${ids.length - dele.length} recusados`);
  }, 120_000);

  it('Escala: mudar um dia em cada linha de cada semana; a publicada recusa e, reaberta, aceita', async () => {
    entrar(`ger${i}`);
    for (const [semana, x] of Object.entries(l.semanas)) {
      const ids = Object.keys(x.linhas);
      if (x.semana.status === 'publicada') {
        if (ids[0]) await expect(mudarUmDia(loja, semana, ids[0])).rejects.toMatchObject({ code: 'permission-denied' });
        // Como o servidor reabre: rascunho, mais uma versão e o retrato continua.
        await db.doc(`orgs/${ORG}/lojas/${loja}/semanas/${semana}`).update({ status: 'rascunho', versao: Number(x.semana.versao) + 1 });
      }
      await semRecusa(ids.map((id, n) => [`semana ${semana.slice(5)}, linha ${n}`, x.linhas[id], () => mudarUmDia(loja, semana, id)]));
    }
  }, 180_000);

  it.runIf(l.config)('Escala: criar a semana, montar com o motor e gravar todas as linhas', async () => {
    entrar(`ger${i}`);
    await garantirRascunho(ORG, loja, NOVA);
    const config = await lerConfig(loja);
    const semanas = new Map(Object.entries(l.semanas).map(([s, x]) => [s, Object.fromEntries(Object.entries(x.linhas).map(([id, d]) => [id, (d as unknown as LinhaDaSemana).dias]))]));
    const retratos = new Map(Object.entries(l.semanas).flatMap(([s, x]) => (x.semana.retrato ? [[s, x.semana.retrato as RetratoDaConfig] as const] : [])));
    const lojaDoc = (await db.doc(`orgs/${ORG}/lojas/${loja}`).get()).data() as Loja;
    const entrada = paraEntrada({ loja: lojaDoc, config, colaboradores: l.colaboradores as unknown as Record<string, Colaborador>, pacotes: REGRAS.map(r => paraPacote(r as Parameters<typeof paraPacote>[0])), ferias: [] }, loja, NOVA, HOJE, semanas, {}, retratos);
    const linhas = Object.entries(montarSemana(entrada));
    await semRecusa(linhas.map(([id, dias], n) => [`linha nova ${n}`, l.colaboradores[id], () => gravarLinha(ORG, loja, linhaNova(NOVA, id, dias, undefined))]));
    const gravadas = await db.collection(`orgs/${ORG}/lojas/${loja}/semanas/${NOVA}/linhas`).get();
    expect(gravadas.size).toBe(linhas.length);
    // Gerente de turno: muda a segunda de cada linha para folga; o banco aceita só o que a tela deixa. Depois, marca o turno pronto.
    entrar(`gt${i}`);
    const meu = turnoDoGerente(l);
    let dele = 0;
    await semRecusa(linhas.map(([id, dias], n) => [`gerente de turno, linha ${n}`, l.colaboradores[id], async () => {
      const novos = dias.map((c, d): Celula => (d === 0 ? { ...FOLGA, manual: true } : c));
      const pode = possoGravar(l.colaboradores[id] as unknown as Colaborador, dias, novos, [meu]);
      if (!pode) { await expect(mudarUmDia(loja, NOVA, id)).rejects.toMatchObject({ code: 'permission-denied' }); return; }
      dele++;
      await mudarUmDia(loja, NOVA, id);
    }]));
    if (meu) {
      const agora = Object.fromEntries((await db.collection(`orgs/${ORG}/lojas/${loja}/semanas/${NOVA}/linhas`).get()).docs.map(d => [d.id, d.data() as LinhaDaSemana]));
      const pessoas = Object.entries(l.colaboradores).map(([id, c]) => ({ id, turnoPadrao: String(c.turnoPadrao ?? '') }));
      await marcarTurnoPronto(ORG, loja, NOVA, meu, { porNome: 'gt', versaoDaSemana: 1, linhas: linhasDoTurno(pessoas, meu, agora) });
      await primeira<Record<string, TurnoPronto>>(ok => observarTurnosProntos(ORG, loja, NOVA, ok), m => !!m[meu]);
    }
    if (process.env.FORMAS) console.warn(`loja ${i}, gerente de turno: ${dele} linha(s) dele, ${linhas.length - dele} recusada(s)`);
    if (process.env.FORMAS) console.warn(`loja ${i}: ${Object.keys(l.colaboradores).length} pessoas, ${Object.keys(l.semanas).length} semanas, ${linhas.length} linhas montadas e gravadas`);
  }, 180_000);
});
