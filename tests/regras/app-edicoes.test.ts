// Caminhos de edição do app contra o emulador, com as regras de verdade (firestore.rules).
// Cada teste faz o que a tela faz: lê o documento do banco com a função de leitura do app,
// monta a gravação com a função da tela e grava com a função de gravação do app, logado como
// a pessoa. As chamadas ao servidor (publicar, reabrir, cobertura) saem pelo httpsCallable do app
// e chegam ao código real das functions, num servidor pequeno deste processo.
// Pega o erro de 18/12/2026: a Equipe espalhava a pessoa lida (com o id) e o banco recusava.
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { deleteApp as fecharAdmin, initializeApp as iniciarAdmin } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import type { HttpsError } from 'firebase-functions/v2/https';
import type { Colaborador, ConfigLoja, Membro, TurnoPronto } from '@escalafacil/tipos';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { aprovarCobertura, pedirCobertura } from '../../functions/src/coberturas.js';
import type { Contexto } from '../../functions/src/comum.js';
import { renomear } from '../../functions/src/empresa.js';
import { configInicial } from '../../functions/src/padroes.js';
import { publicarSemana, reabrirSemana } from '../../functions/src/publicar.js';
import { FERIADOS } from '../../scripts/sementes/feriados.js';
import { REGRAS } from '../../scripts/sementes/regras.js';
import { conectarNoEmulador, PROJETO_DE_TESTE, type ConexaoDeTeste } from '../../apps/web/testes/emulador.js';
import type { EstadoSemana } from '../../apps/web/src/dados/escala.js';
import type { Existente, LinhaLida } from '../../apps/web/src/equipe/importacao.js';

// O app lê a conexão em fb() e guarda mudanças no localStorage do aparelho: aqui, as do teste.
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
vi.mock('../../apps/web/src/dados/firebase.js', () => ({
  fb: () => { if (!app.conexao) throw new Error('Ninguém entrou.'); return app.conexao; },
}));

const { importarColaboradores, observarDocumentos, observarDocumentosDe, observarEquipe, salvarColaborador, lerDocumento } = await import('../../apps/web/src/dados/equipe.js');
const { desmarcarTurnoPronto, gravarLinha, lerVariasSemanas, marcarTurnoPronto, observarSemana, observarTurnosProntos } = await import('../../apps/web/src/dados/escala.js');
const funcoesDoApp = await import('../../apps/web/src/dados/funcoes.js');
const { observarCoberturas } = await import('../../apps/web/src/dados/coberturas.js');
const { observarConfig, salvarConfig } = await import('../../apps/web/src/dados/lojas.js');
const { CAMPOS_DO_CADASTRO, cadastroParaGravar } = await import('../../apps/web/src/equipe/cadastro.js');
const { domingosDoCadastro } = await import('../../apps/web/src/equipe/domingos-antes.js');
const { linhaNova } = await import('../../apps/web/src/escala/gravacoes.js');
const { linhasDoTurno, situacaoDosTurnos } = await import('../../apps/web/src/escala/turno-pronto.js');
const { trocasParaOCadastro } = await import('../../apps/web/src/escala/turno-do-cadastro.js');
const { CAMPOS_DA_CONFIG, configParaSalvar } = await import('../../apps/web/src/loja/salvar-config.js');
const { gravacoesDaImportacao, planejar } = await import('../../apps/web/src/equipe/importacao.js');
const { lerAbaLoja, planejarConfig } = await import('../../apps/web/src/loja/importar-config.js');
const { arrumarDatasEspeciais, conferirMinimosDoDia, mudarMinimoDaData, mudarMinimoDoDia, novaDataEspecial } = await import('../../apps/web/src/loja/minimos-do-dia.js');
const { conferirHoraDaPausa, mudarHoraDaPausa } = await import('../../apps/web/src/loja/hora-da-pausa.js');
const { arrumarSetoresDosTurnos, conferirSetoresDosTurnos, marcarSetorNoTurno } = await import('../../apps/web/src/loja/setores-do-turno.js');
const { paraHorario, paraMinutos } = await import('@escalafacil/motor');

const HOST_DB = process.env.FIRESTORE_EMULATOR_HOST ?? '';
const AGORA = new Date('2026-12-16T15:00:00Z'); // quarta, meio-dia em São Paulo
const HOJE = '2026-12-16';
const SEMANA = '2027-01-04';
const ORG = 'E';
const L1 = 'loja1';
const L2 = 'loja2';
const T = (turnoId = 'manha') => ({ tipo: 'TURNO' as const, turnoId });
const F = { tipo: 'FOLGA' as const, turnoId: '' };
const CINCO_DIAS = [T(), T(), T(), T(), T(), F, F];

// ---------- servidor (admin) ----------
const admin = iniciarAdmin({ projectId: PROJETO_DE_TESTE }, 'servidor-app-edicoes');
const db = getFirestore(admin);
const ctx = (uid: string): Contexto => ({ db, auth: getAuth(admin), uid, admin: false, agora: AGORA });

type Logica = (c: Contexto, dados: Record<string, unknown>) => Promise<unknown>;
const NO_SERVIDOR: Record<string, Logica> = {
  publicarSemana: (c, d) => publicarSemana(c, d),
  reabrirSemana: (c, d) => reabrirSemana(c, d),
  pedirCobertura: (c, d) => pedirCobertura(c, d),
  aprovarCobertura: (c, d) => aprovarCobertura(c, d),
  renomear: (c, d) => renomear(c, d),
};

/** Servidor que fala o protocolo das funções chamáveis (como o emulador): um por pessoa, que é quem chama. */
async function servidorDeFuncoes(uid: string): Promise<Server> {
  const servidor = createServer((req, res) => {
    let corpo = '';
    req.on('data', p => { corpo += String(p); });
    req.on('end', () => {
      const nome = (req.url ?? '').split('/').pop() ?? '';
      const responder = (status: number, json: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(json)); };
      const logica = NO_SERVIDOR[nome];
      if (!logica) { responder(404, { error: { status: 'NOT_FOUND', message: `função ${nome} fora do teste` } }); return; }
      const dados = (JSON.parse(corpo || '{}') as { data?: Record<string, unknown> }).data ?? {};
      logica(ctx(uid), dados).then(
        r => responder(200, { result: r ?? null }),
        (e: unknown) => {
          const h = e as HttpsError;
          if (h?.httpErrorCode) responder(h.httpErrorCode.status, { error: h.toJSON() });
          else responder(500, { error: { status: 'INTERNAL', message: String(e) } });
        },
      );
    });
  });
  await new Promise<void>(ok => servidor.listen(0, '127.0.0.1', ok));
  return servidor;
}

// ---------- quem está no app ----------
const conexoes = new Map<string, { c: ConexaoDeTeste; s: Server }>();
async function entrar(uid: string): Promise<void> {
  let x = conexoes.get(uid);
  if (!x) {
    const s = await servidorDeFuncoes(uid);
    x = { s, c: conectarNoEmulador(uid, HOST_DB, `127.0.0.1:${(s.address() as AddressInfo).port}`) };
    conexoes.set(uid, x);
  }
  app.conexao = x.c;
}

/** Primeira resposta de uma função observar* do app que passa no filtro (e desliga a escuta). */
function primeira<T>(assinar: (ok: (v: T) => void, falhou: (e: unknown) => void) => () => void, aceitar: (v: T) => boolean = () => true): Promise<T> {
  return new Promise((ok, falhou) => {
    let pronto = false;
    // A resposta pode vir antes de assinar() devolver: desliga depois, numa microtarefa.
    const desligar = assinar(v => { if (!pronto && aceitar(v)) { pronto = true; ok(v); queueMicrotask(() => desligar()); } }, falhou);
  });
}

// ---------- dados ----------
const membro = (uid: string, papel: Membro['papel'], lojas: string[]): Membro => ({ uid, nome: uid, email: `${uid}@teste.com`, papel, lojas, ativo: true });
const MEMBROS = [membro('dono', 'dono', []), membro('sup', 'supervisor', [L1, L2]), membro('g1', 'gerente', [L1]), membro('g2', 'gerente', [L2])];

async function semear(): Promise<void> {
  const r = await fetch(`http://${HOST_DB}/emulator/v1/projects/${PROJETO_DE_TESTE}/databases/(default)/documents`, { method: 'DELETE' });
  expect(r.ok).toBe(true);
  const lote = db.batch();
  REGRAS.forEach(x => lote.set(db.doc(`regras/${x.id}`), x));
  Object.entries(FERIADOS).forEach(([id, f]) => lote.set(db.doc(`feriados/${id}`), f));
  lote.set(db.doc(`orgs/${ORG}`), { nome: 'Mercado de Teste', cnpjRaiz: '12345678', modoEquipe: 'independentes' });
  MEMBROS.forEach(m => lote.set(db.doc(`orgs/${ORG}/members/${m.uid}`), m));
  for (const loja of [L1, L2]) {
    lote.set(db.doc(`orgs/${ORG}/lojas/${loja}`), {
      nome: loja, cidade: 'Campinas', cidadeId: 'campinas', uf: 'SP', segmento: 'comercio', cnpj: '', fuso: 'America/Sao_Paulo',
      assinatura: { status: 'ativa', plano: 'mensal' },
    });
    const config: ConfigLoja = { ...configInicial([]), turnos: [{ id: 'manha', nome: 'Manhã', codigo: 'M', inicio: '07:00', fim: '15:20', pausaMin: 60 }], modo: 'unico' };
    lote.set(db.doc(`orgs/${ORG}/lojas/${loja}/config/atual`), config);
    const base = { funcao: 'Caixa', setor: 'geral', turnoPadrao: 'manha', consentimentoWhatsApp: false, ativo: true, historicoLojas: [] };
    lote.set(db.doc(`orgs/${ORG}/lojas/${loja}/colaboradores/ana`), { ...base, nome: 'Ana Souza', sexo: 'F' } satisfies Colaborador);
    // Bruno tem todos os campos que a tela não mostra: precisam continuar lá depois de editar.
    lote.set(db.doc(`orgs/${ORG}/lojas/${loja}/colaboradores/bruno`), {
      ...base, nome: 'Bruno Lima', sexo: 'M', consentimentoWhatsApp: true, historicoLojas: [{ ate: '2026-11-30', lojaId: 'antiga' }],
      diasSeguidosAntes: 2, domingosSeguidosAntes: 1, semanaDoHistorico: '2026-12-28',
    } satisfies Colaborador);
  }
  // Como os 75 do escalafacil-dev depois do remover-cpf-invalido: documento que ficou vazio.
  lote.set(db.doc(`orgs/${ORG}/lojas/${L1}/documentos/ana`), {});
  lote.set(db.doc(`orgs/${ORG}/lojas/${L1}/documentos/bruno`), { telefone: '81990000002' });
  await lote.commit();
}

const lerNoBanco = async (caminho: string) => (await db.doc(caminho).get()).data();

/** O que a tela Equipe põe no formulário ao abrir "Editar" (telas/equipe.ts, abrirForm). */
const formularioDe = (c: Colaborador) => ({ nome: c.nome, funcao: c.funcao, setor: c.setor, turnoPadrao: c.turnoPadrao, sexo: c.sexo, consentimentoWhatsApp: c.consentimentoWhatsApp, tipo: c.tipo ?? 'fixa' as const, ...domingosDoCadastro(c, '2026-12-30') });

beforeAll(() => {
  if (!/^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(HOST_DB)) throw new Error('Rode com o emulador: npm test -w tests/regras');
});
beforeEach(semear);
afterAll(async () => {
  for (const { c, s } of conexoes.values()) { await c.fechar(); await new Promise(ok => s.close(ok)); }
  await fecharAdmin(admin);
});

describe('Equipe: editar e desligar', () => {
  it('a lista de campos do cadastro é a mesma que as regras aceitam (colaboradorValido)', () => {
    const regras = readFileSync(fileURLToPath(new URL('../../firestore.rules', import.meta.url)), 'utf8');
    const trecho = /function colaboradorValido\(d\)\s*\{\s*return d\.keys\(\)\.hasOnly\(\[([^\]]*)\]/.exec(regras)?.[1] ?? '';
    const nasRegras = [...trecho.matchAll(/'([^']+)'/g)].map(m => m[1]).sort();
    expect(nasRegras.length).toBeGreaterThan(0);
    expect([...CAMPOS_DO_CADASTRO].sort()).toEqual(nasRegras);
  });

  it('editar uma pessoa lida do banco: grava, sem o id e sem perder os campos que a tela não mostra', async () => {
    await entrar('g1');
    const equipe = await primeira<(Colaborador & { id: string })[]>((ok, erro) => observarEquipe(ORG, L1, ok, erro));
    const docs = await primeira<Record<string, { telefone?: string }>>((ok, erro) => observarDocumentos(ORG, L1, ok, erro));
    const antes = equipe.find(c => c.id === 'bruno');
    expect(antes?.id).toBe('bruno'); // a leitura do app traz o id junto
    if (!antes) return;
    const telefone = docs.bruno?.telefone ?? '';
    const dados = cadastroParaGravar(antes, { ...formularioDe(antes), funcao: 'Fiscal de caixa' }, { temTelefone: !!telefone });
    await salvarColaborador(ORG, L1, antes.id, dados, { cpf: '', telefone });
    expect(await lerNoBanco(`orgs/${ORG}/lojas/${L1}/colaboradores/bruno`)).toEqual({
      nome: 'Bruno Lima', funcao: 'Fiscal de caixa', setor: 'geral', turnoPadrao: 'manha', sexo: 'M', consentimentoWhatsApp: true, ativo: true,
      historicoLojas: [{ ate: '2026-11-30', lojaId: 'antiga' }], diasSeguidosAntes: 2, domingosSeguidosAntes: 1, semanaDoHistorico: '2026-12-28', tipo: 'fixa',
    });
    expect(await lerNoBanco(`orgs/${ORG}/lojas/${L1}/documentos/bruno`)).toEqual({ telefone: '81990000002' });
  });

  it('domingos trabalhados antes do sistema: grava a quantidade e a semana, e "nenhum" tira os dois', async () => {
    await entrar('g1');
    const lerAna = (aceitar: (c: Colaborador | undefined) => boolean) => primeira<(Colaborador & { id: string })[]>(
      (ok, erro) => observarEquipe(ORG, L1, ok, erro), l => aceitar(l.find(c => c.id === 'ana'))).then(l => l.find(c => c.id === 'ana') as Colaborador & { id: string });
    const antes = await lerAna(c => !!c && c.domingosSeguidosAntes === undefined);
    await salvarColaborador(ORG, L1, 'ana', cadastroParaGravar(antes, { ...formularioDe(antes), domingosSeguidosAntes: 1 }, { temTelefone: false }), { cpf: '', telefone: '' });
    expect(await lerNoBanco(`orgs/${ORG}/lojas/${L1}/colaboradores/ana`)).toMatchObject({ nome: 'Ana Souza', domingosSeguidosAntes: 1, semanaDoHistorico: '2026-12-28' });
    const lida = await lerAna(c => c?.domingosSeguidosAntes === 1);
    await salvarColaborador(ORG, L1, 'ana', cadastroParaGravar(lida, { ...formularioDe(lida), domingosSeguidosAntes: 0 }, { temTelefone: false }), { cpf: '', telefone: '' });
    const depois = await lerNoBanco(`orgs/${ORG}/lojas/${L1}/colaboradores/ana`);
    expect(depois).not.toHaveProperty('domingosSeguidosAntes');
    expect(depois).not.toHaveProperty('semanaDoHistorico');
  });

  it('o jeito antigo (espalhar a pessoa lida, com o id) é recusado pelo banco: este teste pegaria o erro', async () => {
    await entrar('g1');
    const equipe = await primeira<{ id: string }[]>((ok, erro) => observarEquipe(ORG, L1, ok, erro));
    const antes = equipe.find(c => c.id === 'bruno') as (Colaborador & { id: string }) | undefined;
    if (!antes) throw new Error('sem bruno');
    await expect(salvarColaborador(ORG, L1, antes.id, { ...antes, funcao: 'Fiscal de caixa' }, { telefone: '81990000002' }))
      .rejects.toMatchObject({ code: 'permission-denied' });
    expect((await lerNoBanco(`orgs/${ORG}/lojas/${L1}/colaboradores/bruno`))?.funcao).toBe('Caixa');
  });

  it('desligar uma pessoa lida do banco: fica ativo false e o resto igual', async () => {
    await entrar('g1');
    const equipe = await primeira<(Colaborador & { id: string })[]>((ok, erro) => observarEquipe(ORG, L1, ok, erro));
    const antes = equipe.find(c => c.id === 'bruno');
    if (!antes) throw new Error('sem bruno');
    await salvarColaborador(ORG, L1, antes.id, cadastroParaGravar(antes, formularioDe(antes), { ativo: false, temTelefone: true }), { cpf: '', telefone: '81990000002' });
    const depois = await lerNoBanco(`orgs/${ORG}/lojas/${L1}/colaboradores/bruno`);
    expect(depois).toMatchObject({ ativo: false, nome: 'Bruno Lima', diasSeguidosAntes: 2, semanaDoHistorico: '2026-12-28' });
    expect(depois).not.toHaveProperty('id');
  });

  it('pessoa com o documento vazio (como os 75 do dev): a Equipe e o envio leem sem quebrar, e editar salva', async () => {
    await entrar('g1');
    const docs = await primeira<Record<string, { cpf?: string; telefone?: string }>>((ok, erro) => observarDocumentos(ORG, L1, ok, erro), d => 'ana' in d); // a primeira pode vir do cache do teste anterior
    expect(docs.ana).toEqual({});
    expect(docs.ana?.cpf ?? '').toBe(''); // a tela mostra "—"
    expect((await lerDocumento(ORG, L1, 'ana')).telefone).toBeUndefined(); // o envio segue sem celular
    const equipe = await primeira<(Colaborador & { id: string })[]>((ok, erro) => observarEquipe(ORG, L1, ok, erro));
    const ana = equipe.find(c => c.id === 'ana');
    if (!ana) throw new Error('sem ana');
    await salvarColaborador(ORG, L1, ana.id, cadastroParaGravar(ana, { ...formularioDe(ana), turnoPadrao: 'manha', nome: 'Ana  Souza ' }, { temTelefone: false }), { cpf: '', telefone: '' });
    expect((await lerNoBanco(`orgs/${ORG}/lojas/${L1}/colaboradores/ana`))?.nome).toBe('Ana Souza');
    // Sem CPF e sem celular, a tela tira o documento (vazio = apaga), como sempre fez.
    expect(await lerNoBanco(`orgs/${ORG}/lojas/${L1}/documentos/ana`)).toBeUndefined();
  });
});

describe('Equipe: atualizar pela planilha', () => {
  /**
   * O que a tela Equipe monta para a importação (telas/equipe.ts, existentes): a pessoa lida, sem o id.
   * Espera a leitura que já traz o campo a mais (a primeira pode vir do cache da conexão do teste anterior).
   */
  async function existentesLidos(): Promise<Existente[]> {
    const equipe = await primeira<(Colaborador & { id: string })[]>(
      (ok, erro) => observarEquipe(ORG, L1, ok, erro), l => l.some(c => c.id === 'bruno' && 'apelido' in c));
    const docs = await primeira<Record<string, { cpf?: string; telefone?: string }>>((ok, erro) => observarDocumentos(ORG, L1, ok, erro));
    return equipe.map(({ id, ...dados }) => ({
      id, dados, ...(docs[id]?.cpf ? { cpf: docs[id]?.cpf } : {}), ...(docs[id]?.telefone ? { telefone: docs[id]?.telefone } : {}),
    }));
  }
  // Bruno na planilha com o celular novo: a importação reconhece por nome + função e atualiza.
  const linha: LinhaLida = { linha: 2, nome: 'Bruno Lima', funcao: 'Caixa', setor: 'geral', turnoPadrao: 'manha', sexo: undefined, telefone: '81990000009', cpf: '', tipo: undefined };

  it('pessoa com um campo a mais no banco: grava sem erro, o campo sai e o resto fica', async () => {
    await db.doc(`orgs/${ORG}/lojas/${L1}/colaboradores/bruno`).update({ apelido: 'Bruninho' });
    await entrar('g1');
    const existentes = await existentesLidos();
    expect(existentes.find(e => e.id === 'bruno')?.dados).toHaveProperty('apelido', 'Bruninho');
    const { plano } = planejar([linha], existentes, { setores: [{ id: 'geral', nome: 'Geral', minimo: 1, modoMinimo: 'dia' }], turnos: [] });
    expect(plano[0]).toMatchObject({ tipo: 'atualizar', id: 'bruno', mudancas: ['telefone'] });
    const { gravacoes } = gravacoesDaImportacao(plano, existentes, {});
    expect(await importarColaboradores(ORG, L1, gravacoes)).toBe(1);
    expect(await lerNoBanco(`orgs/${ORG}/lojas/${L1}/colaboradores/bruno`)).toEqual({
      nome: 'Bruno Lima', funcao: 'Caixa', setor: 'geral', turnoPadrao: 'manha', sexo: 'M', consentimentoWhatsApp: true, ativo: true,
      historicoLojas: [{ ate: '2026-11-30', lojaId: 'antiga' }], diasSeguidosAntes: 2, domingosSeguidosAntes: 1, semanaDoHistorico: '2026-12-28',
    });
    expect(await lerNoBanco(`orgs/${ORG}/lojas/${L1}/documentos/bruno`)).toEqual({ telefone: '81990000009' });
  });

  it('o jeito antigo (espalhar a pessoa lida, com o campo a mais) é recusado pelo banco: este teste pegaria o erro', async () => {
    await db.doc(`orgs/${ORG}/lojas/${L1}/colaboradores/bruno`).update({ apelido: 'Bruninho' });
    await entrar('g1');
    const bruno = (await existentesLidos()).find(e => e.id === 'bruno');
    if (!bruno) throw new Error('sem bruno');
    await expect(importarColaboradores(ORG, L1, [{ id: bruno.id, dados: { ...bruno.dados, ativo: true }, telefone: '81990000009' }]))
      .rejects.toMatchObject({ code: 'permission-denied' });
    expect(await lerNoBanco(`orgs/${ORG}/lojas/${L1}/colaboradores/bruno`)).toHaveProperty('apelido', 'Bruninho');
  });
});

describe('Escala: editar e republicar', () => {
  it('publica, reabre, muda a linha lida do banco e publica a versão 2', async () => {
    await db.doc(`orgs/${ORG}/lojas/${L1}/semanas/${SEMANA}`).set({ status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' });
    await db.doc(`orgs/${ORG}/lojas/${L1}/semanas/${SEMANA}/linhas/ana`).set({ dias: CINCO_DIAS, ausencias: [], versao: 1, atualizadoPor: 'g1' });
    await entrar('g1');
    expect(await funcoesDoApp.publicarSemana(ORG, L1, SEMANA)).toMatchObject({ publicacaoId: `${SEMANA}_v1` });
    expect(await funcoesDoApp.reabrirSemana(ORG, L1, SEMANA, 'Ana trocou a folga')).toEqual({ versao: 2 });
    const tela = await primeira<EstadoSemana>(
      (ok, erro) => observarSemana(ORG, L1, SEMANA, ok, erro), e => e.carregada && e.semana?.versao === 2);
    expect(tela.semana?.status).toBe('rascunho');
    const novos = [F, T(), T(), T(), T(), T(), F];
    await gravarLinha(ORG, L1, linhaNova(SEMANA, 'ana', novos, tela.linhas.ana));
    expect(await lerNoBanco(`orgs/${ORG}/lojas/${L1}/semanas/${SEMANA}/linhas/ana`)).toEqual({ dias: novos, ausencias: [], versao: 2, atualizadoPor: 'g1' });
    expect(await funcoesDoApp.publicarSemana(ORG, L1, SEMANA)).toMatchObject({ publicacaoId: `${SEMANA}_v2` });
    expect((await lerNoBanco(`orgs/${ORG}/lojas/${L1}/publicacoes/${SEMANA}_v2`))?.linhas.ana).toEqual(novos);
  });
});

describe('Escala: usar o turno do cadastro (semana reaberta)', () => {
  it('troca só o turno dos dias não mudados à mão; o banco aceita a linha e a publicação passa', async () => {
    const turnos = [{ id: 'manha', nome: 'Manhã', codigo: 'M', inicio: '07:00', fim: '15:20', pausaMin: 60 }, { id: 't2', nome: 'T2', codigo: 'T2', inicio: '08:00', fim: '16:20', pausaMin: 60 }];
    const cfg = await lerNoBanco(`orgs/${ORG}/lojas/${L1}/config/atual`);
    await db.doc(`orgs/${ORG}/lojas/${L1}/config/atual`).update({ turnos: [...(cfg?.turnos ?? []).filter((t: { id: string }) => t.id !== 't2'), turnos[1]] });
    await db.doc(`orgs/${ORG}/lojas/${L1}/semanas/${SEMANA}`).set({ status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' });
    const manual = { ...T(), manual: true };
    await db.doc(`orgs/${ORG}/lojas/${L1}/semanas/${SEMANA}/linhas/ana`).set({ dias: [manual, T(), T(), T(), T(), F, F], ausencias: [], versao: 1, atualizadoPor: 'g1' });
    await entrar('g1');
    expect(await funcoesDoApp.publicarSemana(ORG, L1, SEMANA)).toMatchObject({ publicacaoId: `${SEMANA}_v1` });
    expect(await funcoesDoApp.reabrirSemana(ORG, L1, SEMANA, 'Ana mudou de turno no cadastro')).toEqual({ versao: 2 });
    const tela = await primeira<EstadoSemana>((ok, erro) => observarSemana(ORG, L1, SEMANA, ok, erro), // a primeira leitura pode vir do cache do teste anterior (mesma semana, também versão 2)
      e => e.carregada && e.semana?.versao === 2 && !!e.semana.retrato?.turnos.some(t => t.id === 't2') && !!e.linhas.ana?.dias[0]?.manual);
    expect(tela.semana?.retrato?.turnos.map(t => t.id)).toEqual(['manha', 't2']);
    expect(tela.linhas.ana?.dias).toEqual([manual, T(), T(), T(), T(), F, F]);
    const trocas = trocasParaOCadastro({
      linhas: Object.fromEntries(Object.entries(tela.linhas).map(([id, l]) => [id, l.dias])),
      equipe: [{ id: 'ana', turnoPadrao: 't2', ativo: true }], turnos: tela.semana?.retrato?.turnos ?? [],
      passou: () => false, ferias: () => [],
    });
    expect(trocas.map(t => [t.colab, t.dias])).toEqual([['ana', [1, 2, 3, 4]]]);
    await gravarLinha(ORG, L1, linhaNova(SEMANA, 'ana', trocas[0]?.depois ?? [], tela.linhas.ana));
    const depois = [manual, T('t2'), T('t2'), T('t2'), T('t2'), F, F];
    expect(await lerNoBanco(`orgs/${ORG}/lojas/${L1}/semanas/${SEMANA}/linhas/ana`)).toEqual({ dias: depois, ausencias: [], versao: 2, atualizadoPor: 'g1' });
    expect(await funcoesDoApp.publicarSemana(ORG, L1, SEMANA)).toMatchObject({ publicacaoId: `${SEMANA}_v2` });
    expect((await lerNoBanco(`orgs/${ORG}/lojas/${L1}/publicacoes/${SEMANA}_v2`))?.linhas.ana).toEqual(depois);
  });
});

describe('Folguista: cadastrar, escalar pela falta e publicar', () => {
  it('cadastro sem setor nem turno, escalado no setor da falta por 6 dias seguidos: o banco aceita e a publicação passa', async () => {
    await entrar('g1');
    const form = { nome: 'Zeca Lima', funcao: 'Operador de caixa', setor: '', turnoPadrao: '', sexo: 'M' as const, consentimentoWhatsApp: false, tipo: 'folguista' as const, ...domingosDoCadastro(undefined, '2026-12-30') };
    const id = await salvarColaborador(ORG, L1, undefined, cadastroParaGravar(undefined, form, { temTelefone: false }), { cpf: '', telefone: '' });
    expect(await lerNoBanco(`orgs/${ORG}/lojas/${L1}/colaboradores/${id}`)).toEqual({
      nome: 'Zeca Lima', funcao: 'Operador de caixa', setor: '', turnoPadrao: '', sexo: 'M', consentimentoWhatsApp: false, ativo: true, historicoLojas: [], tipo: 'folguista',
    });
    await db.doc(`orgs/${ORG}/lojas/${L1}/semanas/${SEMANA}`).set({ status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' });
    const tela = await primeira<EstadoSemana>((ok, erro) => observarSemana(ORG, L1, SEMANA, ok, erro), e => e.carregada);
    const Z = { tipo: 'TURNO' as const, turnoId: 'manha', manual: true, setorId: 'geral' };
    const dias = [Z, Z, Z, Z, Z, Z, F];
    await gravarLinha(ORG, L1, linhaNova(SEMANA, id, dias, tela.linhas[id]));
    expect((await lerNoBanco(`orgs/${ORG}/lojas/${L1}/semanas/${SEMANA}/linhas/${id}`))?.dias).toEqual(dias);
    expect(await funcoesDoApp.publicarSemana(ORG, L1, SEMANA)).toMatchObject({ publicacaoId: `${SEMANA}_v1` });
    const pub = await lerNoBanco(`orgs/${ORG}/lojas/${L1}/publicacoes/${SEMANA}_v1`);
    expect(pub?.folha.pessoas[id]).toMatchObject({ nome: 'Zeca Lima', folguista: true });
  });
});

describe('Coberturas: aprovar', () => {
  it('o gerente pede pela tela, o supervisor lê o pedido do banco e aprova', async () => {
    await db.doc(`orgs/${ORG}`).update({ modoEquipe: 'compartilhada' });
    await db.doc(`orgs/${ORG}/grupos/g`).set({ nome: 'Campinas', lojas: [L1, L2] });
    await entrar('g2');
    const { id } = await funcoesDoApp.pedirCobertura(ORG, { lojaBase: L1, lojaDestino: L2, colaboradorId: 'ana', turnoId: 'manha', setor: 'geral', dia: '2027-01-09' });
    await entrar('sup');
    const sup = MEMBROS.find(m => m.uid === 'sup');
    if (!sup) throw new Error('sem supervisor');
    const lista = await primeira<{ id: string; status: string }[]>((ok, erro) => observarCoberturas(ORG, sup, HOJE, ok, erro), l => l.length > 0);
    const pedido = lista.find(c => c.id === id);
    expect(pedido?.status).toBe('pedida');
    expect(await funcoesDoApp.responderCobertura(ORG, pedido?.id ?? '', true)).toEqual({ status: 'aprovada' });
    expect((await lerNoBanco(`orgs/${ORG}/coberturas/${id}`))?.status).toBe('aprovada');
  });
});

describe('Empresa: renomear (pela função do servidor)', () => {
  it('o dono renomeia a empresa e a loja pela tela; o supervisor não', async () => {
    await entrar('dono');
    expect(await funcoesDoApp.renomear(ORG, 'Mercado Novo')).toEqual({ nome: 'Mercado Novo' });
    expect(await funcoesDoApp.renomear(ORG, 'Loja Nova', L1)).toEqual({ nome: 'Loja Nova' });
    expect((await lerNoBanco(`orgs/${ORG}`))?.nome).toBe('Mercado Novo');
    expect((await lerNoBanco(`orgs/${ORG}/lojas/${L1}`))?.nome).toBe('Loja Nova');
    await entrar('sup');
    await expect(funcoesDoApp.renomear(ORG, 'Outro', L1)).rejects.toMatchObject({ code: 'functions/permission-denied' });
  });
});

describe('Loja: editar a configuração', () => {
  it('a lista de campos da configuração é a mesma que as regras aceitam (config/atual)', () => {
    const regras = readFileSync(fileURLToPath(new URL('../../firestore.rules', import.meta.url)), 'utf8');
    const trecho = /match \/config\/\{doc\}[\s\S]*?keys\(\)\.hasOnly\(\[([^\]]*)\]/.exec(regras)?.[1] ?? '';
    const nasRegras = [...trecho.matchAll(/'([^']+)'/g)].map(m => m[1]).sort();
    expect(nasRegras.length).toBeGreaterThan(0);
    expect([...CAMPOS_DA_CONFIG].sort()).toEqual(nasRegras);
  });

  it('configuração com um campo a mais no banco: salva sem erro e o campo sai', async () => {
    await db.doc(`orgs/${ORG}/lojas/${L1}/config/atual`).update({ campoAntigo: true });
    await entrar('dono');
    const antes = await primeira<ConfigLoja | null>((ok, erro) => observarConfig(ORG, L1, ok, erro), c => !!c && 'campoAntigo' in c);
    if (!antes) throw new Error('sem configuração');
    expect(antes).toHaveProperty('campoAntigo', true);
    const rascunho: ConfigLoja = JSON.parse(JSON.stringify(antes)) as ConfigLoja;
    const [setor] = rascunho.setores;
    if (!setor) throw new Error('configuração sem setor');
    setor.minimo = 3;
    await salvarConfig(ORG, L1, configParaSalvar(antes, rascunho, HOJE));
    const salva = await lerNoBanco(`orgs/${ORG}/lojas/${L1}/config/atual`);
    expect(salva).not.toHaveProperty('campoAntigo');
    expect((salva as ConfigLoja).setores[0]?.minimo).toBe(3);
  });

  it('mínimo por dia da semana e data especial: grava pela tela; apagar a última data tira o campo', async () => {
    await db.doc(`orgs/${ORG}/lojas/${L1}/config/atual`).update({ campoAntigo: true });
    await entrar('dono');
    const antes = await primeira<ConfigLoja | null>((ok, erro) => observarConfig(ORG, L1, ok, erro), c => !!c && 'campoAntigo' in c);
    if (!antes) throw new Error('sem configuração');
    const rascunho: ConfigLoja = JSON.parse(JSON.stringify(antes)) as ConfigLoja;
    const [setor] = rascunho.setores;
    if (!setor) throw new Error('configuração sem setor');
    mudarMinimoDoDia(setor, 'sab', '3');
    const data = novaDataEspecial();
    data.data = '2026-12-24';
    data.nome = 'Véspera de Natal';
    mudarMinimoDaData(data, setor.id, '4');
    rascunho.datasEspeciais = [data];
    expect(conferirMinimosDoDia(rascunho)).toEqual([]);
    await salvarConfig(ORG, L1, configParaSalvar(antes, rascunho, HOJE));
    const salva = await lerNoBanco(`orgs/${ORG}/lojas/${L1}/config/atual`) as ConfigLoja;
    expect(salva).not.toHaveProperty('campoAntigo');
    expect(salva.setores[0]?.minimoPorDia).toEqual({ sab: 3 });
    expect(salva.datasEspeciais).toEqual([{ data: '2026-12-24', nome: 'Véspera de Natal', minimos: { [setor.id]: 4 } }]);

    const depois = await primeira<ConfigLoja | null>((ok, erro) => observarConfig(ORG, L1, ok, erro), c => !!c?.datasEspeciais?.length);
    if (!depois) throw new Error('sem configuração');
    const sem: ConfigLoja = JSON.parse(JSON.stringify(depois)) as ConfigLoja;
    sem.datasEspeciais = [];
    arrumarDatasEspeciais(sem);
    const [s0] = sem.setores;
    if (s0) mudarMinimoDoDia(s0, 'sab', '');
    await salvarConfig(ORG, L1, configParaSalvar(depois, sem, HOJE));
    const limpa = await lerNoBanco(`orgs/${ORG}/lojas/${L1}/config/atual`) as ConfigLoja;
    expect(limpa).not.toHaveProperty('datasEspeciais');
    expect(limpa.setores[0]).not.toHaveProperty('minimoPorDia');
  });

  it('hora da pausa: grava a saída pela tela; apagar a saída tira o campo e a pausa em minutos fica', async () => {
    await entrar('dono');
    const antes = await primeira<ConfigLoja | null>((ok, erro) => observarConfig(ORG, L1, ok, erro), c => !!c?.turnos.length);
    if (!antes) throw new Error('sem configuração');
    const rascunho: ConfigLoja = JSON.parse(JSON.stringify(antes)) as ConfigLoja;
    const [turno] = rascunho.turnos;
    if (!turno) throw new Error('configuração sem turno');
    const meio = paraHorario(paraMinutos(turno.inicio) + 120);
    mudarHoraDaPausa(turno, 'saida', meio);
    mudarHoraDaPausa(turno, 'volta', paraHorario(paraMinutos(meio) + 60));
    expect(conferirHoraDaPausa(turno, turno.nome)).toBeNull();
    await salvarConfig(ORG, L1, configParaSalvar(antes, rascunho, HOJE));
    const salva = await lerNoBanco(`orgs/${ORG}/lojas/${L1}/config/atual`) as ConfigLoja;
    expect(salva.turnos[0]).toMatchObject({ pausaInicio: meio, pausaMin: 60 });

    const depois = await primeira<ConfigLoja | null>((ok, erro) => observarConfig(ORG, L1, ok, erro), c => !!c?.turnos[0]?.pausaInicio);
    if (!depois) throw new Error('sem configuração');
    const sem: ConfigLoja = JSON.parse(JSON.stringify(depois)) as ConfigLoja;
    const [t0] = sem.turnos;
    if (t0) mudarHoraDaPausa(t0, 'saida', '');
    await salvarConfig(ORG, L1, configParaSalvar(depois, sem, HOJE));
    const limpa = await lerNoBanco(`orgs/${ORG}/lojas/${L1}/config/atual`) as ConfigLoja;
    expect(limpa.turnos[0]).not.toHaveProperty('pausaInicio');
    expect(limpa.turnos[0]?.pausaMin).toBe(60);
  });

  it('turno só para alguns setores: o banco aceita o campo, a semana publica com ele no retrato, e "Todos" tira o campo', async () => {
    const cfg = await lerNoBanco(`orgs/${ORG}/lojas/${L1}/config/atual`) as ConfigLoja;
    const geral = cfg.setores[0];
    if (!geral) throw new Error('configuração sem setor');
    await db.doc(`orgs/${ORG}/lojas/${L1}/config/atual`).update({ setores: [geral, { id: 'ac', nome: 'Açougue', minimo: 1, modoMinimo: 'turno' }] });
    await entrar('dono');
    const antes = await primeira<ConfigLoja | null>((ok, erro) => observarConfig(ORG, L1, ok, erro), c => !!c?.setores.some(x => x.id === 'ac'));
    if (!antes) throw new Error('sem configuração');
    const rascunho: ConfigLoja = JSON.parse(JSON.stringify(antes)) as ConfigLoja;
    const [turno] = rascunho.turnos;
    if (!turno) throw new Error('configuração sem turno');
    marcarSetorNoTurno(rascunho, turno, 'ac', false);
    expect(conferirSetoresDosTurnos(rascunho)).toEqual([]);
    await salvarConfig(ORG, L1, configParaSalvar(antes, rascunho, HOJE));
    const salva = await lerNoBanco(`orgs/${ORG}/lojas/${L1}/config/atual`) as ConfigLoja;
    expect(salva.turnos[0]?.setores).toEqual([geral.id]);
    expect(salva.historico.at(-1)?.turnos[0]).not.toHaveProperty('setores');

    await db.doc(`orgs/${ORG}/lojas/${L1}/semanas/${SEMANA}`).set({ status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' });
    await db.doc(`orgs/${ORG}/lojas/${L1}/semanas/${SEMANA}/linhas/ana`).set({ dias: CINCO_DIAS, ausencias: [], versao: 1, atualizadoPor: 'g1' });
    expect(await funcoesDoApp.publicarSemana(ORG, L1, SEMANA)).toMatchObject({ publicacaoId: `${SEMANA}_v1` });
    expect((await lerNoBanco(`orgs/${ORG}/lojas/${L1}/semanas/${SEMANA}`))?.retrato.turnos[0].setores).toEqual([geral.id]);

    const depois = await primeira<ConfigLoja | null>((ok, erro) => observarConfig(ORG, L1, ok, erro), c => !!c?.turnos[0]?.setores);
    if (!depois) throw new Error('sem configuração');
    const todos: ConfigLoja = JSON.parse(JSON.stringify(depois)) as ConfigLoja;
    if (todos.turnos[0]) marcarSetorNoTurno(todos, todos.turnos[0], 'ac', true);
    arrumarSetoresDosTurnos(todos);
    await salvarConfig(ORG, L1, configParaSalvar(depois, todos, HOJE));
    expect((await lerNoBanco(`orgs/${ORG}/lojas/${L1}/config/atual`) as ConfigLoja).turnos[0]).not.toHaveProperty('setores');
  });

  it('importar a configuração pela planilha: lê do banco (com um campo a mais), grava T1 a T4 e arquiva o turno antigo', async () => {
    await db.doc(`orgs/${ORG}/lojas/${L1}/config/atual`).update({ campoAntigo: true });
    await entrar('dono');
    const antes = await primeira<ConfigLoja | null>((ok, erro) => observarConfig(ORG, L1, ok, erro), c => !!c && 'campoAntigo' in c);
    if (!antes) throw new Error('sem configuração');
    const lida = lerAbaLoja([
      ['Dia', 'Abre', 'Fecha', 'Fechado'], ['Todos os dias', '07:00', '20:00'], ['Domingo', '', '', 'Sim'],
      ['Código', 'Nome', 'Entrada', 'Saída', 'Pausa (min)'],
      ['T1', 'Fechamento', '09:36', '20:00', '120'], ['T2', 'Intermediário', '08:36', '19:00', '120'],
      ['T3', 'Atendimento', '08:00', '18:24', '120'], ['T4', 'Abertura', '07:00', '17:24', '120'],
      ['Setor', 'Mínimo', 'Tipo de mínimo'], ...antes.setores.map(x => [x.nome, '0', 'por dia']),
    ]);
    expect(lida.erros).toEqual([]);
    const pacote = {
      id: '2026-12-42h', versao: 1, inicio: '2026-12-16', limiteSemanalMin: 2520, limiteDiarioMin: 504, divisorSalarioHora: 210, folgasPorSemana: 2, maxDiasSeguidos: 6,
      descansoMin: { semFolga: 660, umaFolga: 2100, duasFolgas: 3540 }, domingosSeguidos: { homemComercio: 2, homemServicos: 3, mulher: 1, naoInformado: 1 },
      pausa: { acimaDeMinCurta: 240, pausaCurtaMin: 15, acimaDeMinLonga: 360, pausaLongaMin: 60, pausaMaximaMin: 120 },
    };
    let n = 0;
    const r = planejarConfig(antes, lida.lida, { pacote, equipe: [], novoId: p => `${p}_imp${++n}` });
    if (!r.plano) throw new Error(r.erros.join('; '));
    await salvarConfig(ORG, L1, configParaSalvar(antes, r.plano.nova, HOJE));
    const salva = await lerNoBanco(`orgs/${ORG}/lojas/${L1}/config/atual`) as ConfigLoja;
    expect(salva).not.toHaveProperty('campoAntigo');
    expect(salva.turnos.map(t => [t.codigo, t.inicio, t.fim, t.pausaMin])).toEqual([['T1', '09:36', '20:00', 120], ['T2', '08:36', '19:00', 120], ['T3', '08:00', '18:24', 120], ['T4', '07:00', '17:24', 120]]);
    expect(salva.turnosArquivados.map(t => t.id)).toEqual(antes.turnos.map(t => t.id));
    expect(salva.dias[6]?.aberto).toBe(false);
    expect(salva.setores.map(x => x.id)).toEqual(antes.setores.map(x => x.id));
    expect(salva.feriados).toEqual(antes.feriados);
  });

  it('o dono lê a configuração do banco, muda turno e mínimo e salva com o histórico', async () => {
    await entrar('dono');
    const antes = await primeira<ConfigLoja | null>((ok, erro) => observarConfig(ORG, L1, ok, erro));
    if (!antes) throw new Error('sem configuração');
    const rascunho: ConfigLoja = JSON.parse(JSON.stringify(antes)) as ConfigLoja;
    const [turno] = rascunho.turnos;
    const [setor] = rascunho.setores;
    if (!turno || !setor) throw new Error('configuração sem turno ou setor');
    turno.fim = '15:00';
    setor.minimo = 2;
    await salvarConfig(ORG, L1, configParaSalvar(antes, rascunho, HOJE));
    const salva = await lerNoBanco(`orgs/${ORG}/lojas/${L1}/config/atual`) as ConfigLoja;
    expect(salva.turnos[0]?.fim).toBe('15:00');
    expect(salva.setores[0]?.minimo).toBe(2);
    expect(salva.historico).toEqual([{ ate: HOJE, dias: antes.dias, turnos: antes.turnos, modo: antes.modo }]);
  });

  it('o supervisor lê, mas não salva: só o dono configura a loja', async () => {
    await entrar('sup');
    const antes = await primeira<ConfigLoja | null>((ok, erro) => observarConfig(ORG, L1, ok, erro), c => !!c);
    if (!antes) throw new Error('sem configuração');
    await expect(salvarConfig(ORG, L1, configParaSalvar(antes, { ...antes, modo: 'turnos' }, HOJE))).rejects.toMatchObject({ code: 'permission-denied' });
  });
});

describe('Etapa C: supervisor na Equipe e gerente de turno, pelas funções da tela', () => {
  it('o supervisor edita a pessoa sem ler nem mexer no CPF, no celular e na autorização de WhatsApp', async () => {
    await entrar('sup');
    const equipe = await primeira<(Colaborador & { id: string })[]>((ok, erro) => observarEquipe(ORG, L1, ok, erro));
    const antes = equipe.find(c => c.id === 'bruno');
    if (!antes) throw new Error('sem bruno');
    // Como telas/equipe.ts faz para quem não vê o celular: a autorização fica a que estava e o documento não vai.
    await salvarColaborador(ORG, L1, 'bruno', cadastroParaGravar(antes, { ...formularioDe(antes), funcao: 'Fiscal' }, { temTelefone: true }), null);
    expect(await lerNoBanco(`orgs/${ORG}/lojas/${L1}/colaboradores/bruno`)).toMatchObject({ funcao: 'Fiscal', consentimentoWhatsApp: true });
    expect(await lerNoBanco(`orgs/${ORG}/lojas/${L1}/documentos/bruno`)).toEqual({ telefone: '81990000002' });
    const id = await salvarColaborador(ORG, L1, undefined, cadastroParaGravar(undefined, { ...formularioDe(antes), nome: 'Nova', consentimentoWhatsApp: false }, { temTelefone: true }), null);
    expect(await lerNoBanco(`orgs/${ORG}/lojas/${L1}/colaboradores/${id}`)).toMatchObject({ nome: 'Nova', consentimentoWhatsApp: false });
  });

  it('de onde a contagem começa: o app acha a primeira semana publicada, com o acesso de cada papel', async () => {
    const [ANTES, DEPOIS, LONGE] = ['2026-12-28', '2027-01-11', '2027-06-07'];
    for (const s of [ANTES, SEMANA, DEPOIS, LONGE]) {
      await db.doc(`orgs/${ORG}/lojas/${L1}/semanas/${s}`).set({ status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' });
      await db.doc(`orgs/${ORG}/lojas/${L1}/semanas/${s}/linhas/ana`).set({ dias: CINCO_DIAS, ausencias: [], versao: 1, atualizadoPor: 'g1' });
    }
    const ler = async (semanas: string[]) => (await lerVariasSemanas(ORG, L1, semanas)).primeiraPublicada;
    await entrar('g1');
    expect(await ler([ANTES, DEPOIS])).toBeNull();
    await funcoesDoApp.publicarSemana(ORG, L1, SEMANA);
    for (const quem of ['dono', 'sup', 'g1']) {
      await entrar(quem);
      expect(await ler([ANTES, SEMANA, DEPOIS])).toBe(SEMANA);
      // Sem nenhuma publicada por perto, vale a publicação mais antiga da loja.
      expect(await ler([LONGE])).toBe(SEMANA);
    }
  });

  it('o gerente de turno marca o turno dele como pronto e desmarca; a marca lida de volta vale com as mesmas linhas', async () => {
    await db.doc(`orgs/${ORG}/members/g1`).update({ turnosPorLoja: { [L1]: ['manha'] } });
    await db.doc(`orgs/${ORG}/lojas/${L1}/semanas/${SEMANA}`).set({ status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' });
    await entrar('g1');
    const linhas = { ana: { dias: [], versao: 3 } };
    const pessoas = [{ id: 'ana', turnoPadrao: 'manha' }, { id: 'bruno', turnoPadrao: 'manha' }];
    await marcarTurnoPronto(ORG, L1, SEMANA, 'manha', { porNome: 'g1', versaoDaSemana: 1, linhas: linhasDoTurno(pessoas, 'manha', linhas) });
    const marcas = await primeira<Record<string, TurnoPronto>>(ok => observarTurnosProntos(ORG, L1, SEMANA, ok), m => !!m.manha);
    expect(marcas.manha).toMatchObject({ por: 'g1', porNome: 'g1', linhas: { ana: 3, bruno: 0 } });
    const turnos = [{ id: 'manha', nome: 'Manhã', codigo: 'M', inicio: '07:00', fim: '15:20', pausaMin: 60 }];
    const ver = (l: typeof linhas) => situacaoDosTurnos({ turnos, turnosComGerente: ['manha'], marcas, versaoDaSemana: 1, pessoas, linhas: l })[0]?.situacao;
    expect([ver(linhas), ver({ ana: { dias: [], versao: 4 } })]).toEqual(['pronto', 'mudou']);
    await expect(marcarTurnoPronto(ORG, L1, SEMANA, 'tarde', { porNome: 'g1', versaoDaSemana: 1, linhas: {} })).rejects.toMatchObject({ code: 'permission-denied' });
    await desmarcarTurnoPronto(ORG, L1, SEMANA, 'manha');
    expect(await lerNoBanco(`orgs/${ORG}/lojas/${L1}/semanas/${SEMANA}/turnosProntos/manha`)).toBeUndefined();
  });

  it('C2: o gerente de turno recebe o CPF e o celular só das pessoas dele; o de pessoa nova chega ao pedir de novo', async () => {
    await db.doc(`orgs/${ORG}/members/g1`).update({ turnosPorLoja: { [L1]: ['manha'] } });
    await db.doc(`orgs/${ORG}/lojas/${L1}/colaboradores/bruno`).update({ turnoPadrao: 'tarde' });
    await entrar('g1');
    // A lista: o banco recusa (antes da recusa pode vir o que o aparelho já tinha guardado).
    await expect(new Promise((_ok, erro) => { observarDocumentos(ORG, L1, () => undefined, erro); })).rejects.toMatchObject({ code: 'permission-denied' });
    let vistos: Record<string, object> = {};
    const o = observarDocumentosDe(ORG, L1, d => { vistos = d; });
    const esperar = (f: () => void) => vi.waitFor(f, { timeout: 8000, interval: 50 });
    o.ver(['ana', 'bruno', 'nova']);
    const daAna = await lerNoBanco(`orgs/${ORG}/lojas/${L1}/documentos/ana`);
    await esperar(() => { expect(vistos).toEqual({ ana: daAna ?? {} }); });
    await db.doc(`orgs/${ORG}/lojas/${L1}/colaboradores/nova`).set({ ...(await lerNoBanco(`orgs/${ORG}/lojas/${L1}/colaboradores/ana`)), nome: 'Nova' });
    o.ver(['ana', 'nova']);
    await esperar(() => { expect(vistos).toEqual({ ana: daAna ?? {}, nova: {} }); });
    o.ver(['nova']);
    expect(vistos).toEqual({ nova: {} });
    o.desligar();
  });
});
