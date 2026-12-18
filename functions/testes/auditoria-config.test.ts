// Auditoria antes do prod, frente 6 (configuração, App Check, limite de tentativas e funções do admin):
// testes das funções nos emuladores. Relatório: docs/auditoria-pre-prod/frente-6.md.
//
// Os testes "ACHADO" reproduzem um problema: passam HOJE, mostrando o comportamento que não deveria
// existir. Quando a correção entrar, eles devem ser invertidos.
//
// O primeiro import é o index.ts de verdade (as funções como são publicadas). Ele chama initializeApp()
// com o FIREBASE_CONFIG que o emulators:exec põe no ambiente (o mesmo projeto e o mesmo balde do
// ambiente.ts, que então não inicializa de novo).
import * as funcoes from '../src/index.js';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { onCall } from 'firebase-functions/v2/https';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { acaoDoAdmin } from '../src/admin.js';
import { criarEmpresa } from '../src/empresa.js';
import { convidarMembro } from '../src/membros.js';
import { aoPublicar, gerarPdfDaSemana, pastaDaPublicacao } from '../src/pdf.js';
import { publicarSemana } from '../src/publicar.js';
import { codigosDoAdmin, recuperarDuasEtapas } from '../src/recuperacao.js';
import { AGORA, F, T, auth, balde, ctx, ctxAdmin, db, falha, limpar, usuario } from './ambiente.js';

const SEMANA = '2027-01-04'; // segunda; sem feriado
const lojaDados = (nome: string) => ({ nome, cidade: 'Campinas', cidadeId: 'campinas', uf: 'SP', segmento: 'comercio' });

// ---------- Auth do emulador pela API pública (o que qualquer pessoa faz com a apiKey do init.json) ----------
const AUTH = () => `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST ?? ''}/identitytoolkit.googleapis.com/v1`;
async function identitytoolkit(metodo: string, corpo: object): Promise<Record<string, unknown>> {
  const r = await fetch(`${AUTH()}/accounts:${metodo}?key=chave-publica`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...corpo, returnSecureToken: true }),
  });
  return await r.json() as Record<string, unknown>;
}
/** Cadastro pelo navegador (createUserWithEmailAndPassword): o Auth aceita, porque o cadastro não está desligado. */
const cadastrar = async (email: string, password: string) => (await identitytoolkit('signUp', { email, password })).localId as string;
const entrar = async (email: string, password: string) => (await identitytoolkit('signInWithPassword', { email, password })).localId as string | undefined;

/** Empresa com uma loja e o dono "dono" (dono@teste.com), já com uma pessoa e o CPF dela. */
async function empresaComDados(): Promise<{ org: string; loja: string }> {
  await usuario('dono');
  const { org, lojaId: loja } = await criarEmpresa(ctxAdmin(), {
    nome: 'Mercado Bom', cnpjRaiz: '12345678', loja: lojaDados('Centro'), dono: { email: 'dono@teste.com', nome: 'Dono' },
  });
  await db.doc(`orgs/${org}/lojas/${loja}/config/atual`).update({
    turnos: [{ id: 'manha', nome: 'Manhã', codigo: 'M', inicio: '07:00', fim: '15:20', pausaMin: 60 }], modo: 'unico',
  });
  await db.doc(`orgs/${org}/lojas/${loja}/colaboradores/ana`).set({
    nome: 'Ana Souza', funcao: 'Caixa', setor: 'geral', turnoPadrao: 'manha', sexo: 'F', consentimentoWhatsApp: false, ativo: true, historicoLojas: [],
  });
  await db.doc(`orgs/${org}/lojas/${loja}/documentos/ana`).set({ telefone: '81990000001' });
  return { org, loja };
}

describe('ACHADO 6.1: conta criada pelo cadastro aberto, antes do convite, vira dono ou gerente com a senha de quem criou', () => {
  beforeEach(limpar);

  it('quem cadastra antes o e-mail do dono entra como dono da empresa que o admin cria depois, e fica para sempre', async () => {
    // Alguém que sabe (ou adivinha) o e-mail do futuro dono cria a conta antes, com a senha dele.
    const uidDoAtacante = await cadastrar('dono@cliente.com.br', 'senha-de-quem-criou');
    expect((await auth.getUser(uidDoAtacante)).emailVerified).toBe(false);
    // O admin cadastra a empresa com esse e-mail: a conta já existe, então não sai link e ninguém é avisado.
    const r = await criarEmpresa(ctxAdmin(), {
      nome: 'Cliente Real', loja: lojaDados('Centro'), dono: { email: 'dono@cliente.com.br', nome: 'Dono de Verdade' },
    });
    expect(r.link).toBeUndefined();
    expect(r.donoUid).toBe(uidDoAtacante);
    expect((await db.doc(`orgs/${r.org}/members/${uidDoAtacante}`).get()).data()).toMatchObject({ papel: 'dono', ativo: true });
    // Quem criou a conta entra com a própria senha: é o dono.
    expect(await entrar('dono@cliente.com.br', 'senha-de-quem-criou')).toBe(uidDoAtacante);
    // E põe uma conta só dele como segundo dono: o acesso fica mesmo depois que o dono de verdade trocar a senha.
    const extra = await convidarMembro(ctx(uidDoAtacante), { org: r.org, email: 'outra@atacante.com', nome: 'Sócio', papel: 'dono', lojas: [] });
    expect((await db.doc(`orgs/${r.org}/members/${extra.uid}`).get()).get('papel')).toBe('dono');
  });

  it('o mesmo no convite do dono: o e-mail do gerente cadastrado antes vira gerente da loja, sem link', async () => {
    const { org, loja } = await empresaComDados();
    const uidDoAtacante = await cadastrar('gerente.centro@cliente.com.br', 'senha-de-quem-criou');
    const r = await convidarMembro(ctx('dono'), { org, email: 'gerente.centro@cliente.com.br', nome: 'Gerente', papel: 'gerente', lojas: [loja] });
    expect(r).toEqual({ uid: uidDoAtacante });
    expect(await entrar('gerente.centro@cliente.com.br', 'senha-de-quem-criou')).toBe(uidDoAtacante);
    expect((await db.doc(`orgs/${org}/members/${uidDoAtacante}`).get()).data()).toMatchObject({ papel: 'gerente', lojas: [loja], ativo: true });
  });
});

// ---------- servidor HTTP de verdade em volta das funções publicadas ----------
type Resposta = { status: number; corpo: { error?: { status: string; message: string }; result?: unknown } };
let servidor: ReturnType<typeof createServer> | undefined;
let porta = 0;
let alvo: (req: unknown, res: unknown) => unknown = () => undefined;

/** Adapta o http do Node ao que o onCall espera do Express (req.header, req.body, res.status().send()). */
function adaptar(req: IncomingMessage, res: ServerResponse, corpo: string): [unknown, unknown] {
  const r = Object.assign(req, {
    body: corpo ? JSON.parse(corpo) as unknown : undefined,
    header: (nome: string) => req.headers[nome.toLowerCase()],
    get: (nome: string) => req.headers[nome.toLowerCase()],
  });
  const s = Object.assign(res, {
    status: (c: number) => { res.statusCode = c; return s; },
    send: (b: unknown) => { res.end(typeof b === 'string' || Buffer.isBuffer(b) ? b : JSON.stringify(b)); return s; },
    json: (b: unknown) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(b)); return s; },
  });
  return [r, s];
}

async function chamarPorHttp(funcao: unknown, dados: object, cabecalhos: Record<string, string> = {}): Promise<Resposta> {
  alvo = funcao as typeof alvo;
  const r = await fetch(`http://127.0.0.1:${porta}/`, {
    method: 'POST', headers: { 'content-type': 'application/json', ...cabecalhos }, body: JSON.stringify({ data: dados }),
  });
  return { status: r.status, corpo: await r.json() as Resposta['corpo'] };
}

/** As funções chamáveis publicadas (index.ts), sem as de Firestore e o baixarPdf, que é HTTP comum. */
const CHAMAVEIS = [
  'criarEmpresa', 'criarLoja', 'convidarMembro', 'alterarAcesso', 'alterarModoEquipe', 'publicarSemana', 'reabrirSemana',
  'atualizarHorarios', 'marcarFerias', 'cancelarFerias', 'pedirCobertura', 'aprovarCobertura', 'cancelarCobertura',
  'horasEmOutrasLojas', 'registrarEnvio', 'linkDoPdf', 'gerarPdf', 'adminVisaoGeral', 'adminEmpresas', 'adminFicha',
  'adminAcao', 'adminSaude', 'adminCodigos', 'recuperarDuasEtapas',
] as const;

describe('ACHADO 6.2: nenhuma função chamável exige App Check', () => {
  beforeAll(async () => {
    servidor = createServer((req, res) => {
      let corpo = '';
      req.on('data', (p: Buffer) => { corpo += p.toString(); });
      req.on('end', () => { const [a, b] = adaptar(req, res, corpo); void alvo(a, b); });
    });
    await new Promise<void>(ok => servidor?.listen(0, '127.0.0.1', ok));
    porta = (servidor.address() as AddressInfo).port;
  });
  afterAll(async () => { await new Promise(ok => servidor?.close(ok)); });
  beforeEach(limpar);

  it('controle: uma função com enforceAppCheck recusa o pedido sem o token do App Check antes de rodar', async () => {
    const comAppCheck = onCall({ enforceAppCheck: true }, () => 'rodou');
    const r = await chamarPorHttp(comAppCheck, {});
    expect(r.status).toBe(401);
    expect(r.corpo.error).toEqual({ status: 'UNAUTHENTICATED', message: 'Unauthenticated' });
  });

  it('as 24 funções chamáveis do index.ts rodam a lógica para um pedido sem o token do App Check (e sem login)', async () => {
    const exportadas = funcoes as unknown as Record<string, unknown>;
    for (const nome of CHAMAVEIS) {
      expect(exportadas[nome], nome).toBeTypeOf('function');
      const r = await chamarPorHttp(exportadas[nome], {});
      // A recusa veio da própria função (ex.: "Entre na sua conta", "Preencha a empresa"), não da conferência do App Check.
      expect(r.corpo.error?.message, nome).not.toBe('Unauthenticated');
      expect(r.corpo.error?.message, nome).toBeTruthy();
    }
  });

  it('recuperarDuasEtapas, que não pede login, responde a um script qualquer, sem App Check', async () => {
    const r = await chamarPorHttp(funcoes.recuperarDuasEtapas, { email: 'qualquer@coisa.com', codigo: 'AAAAA-BBBBB' });
    expect(r.status).toBe(403);
    expect(r.corpo.error).toEqual({ status: 'PERMISSION_DENIED', message: 'Código de recuperação inválido.' });
    // Um token falso também passa: sem enforceAppCheck, o token inválido só vira um aviso no log.
    const falso = await chamarPorHttp(funcoes.recuperarDuasEtapas, { email: 'qualquer@coisa.com', codigo: 'AAAAA-BBBBB' }, { 'X-Firebase-AppCheck': 'falso' });
    expect(falso.corpo.error?.message).toBe('Código de recuperação inválido.');
  });
});

describe('ACHADO 6.3: o bloqueio da recuperação diz qual e-mail é do admin, e qualquer pessoa trava a recuperação dele', () => {
  const EMAIL = 'admin@teste.com';
  let codigos: string[] = [];
  const recuperar = (email: string, codigo: string, agora = AGORA) => recuperarDuasEtapas(ctx('', agora), { email, codigo });

  beforeEach(async () => {
    await limpar();
    await auth.createUser({ uid: 'admin', email: EMAIL, emailVerified: true, password: 'senha-de-teste-123' });
    await auth.setCustomUserClaims('admin', { admin: true });
    await auth.updateUser('admin', { multiFactor: { enrolledFactors: [{ uid: 'fator-1', factorId: 'phone', phoneNumber: '+5581999990000' }] } });
    await usuario('dono', 'dono@teste.com');
    codigos = (await codigosDoAdmin(ctxAdmin(), { gerar: true })).codigos ?? [];
  });

  it('sem login: na 6ª tentativa errada só o e-mail do admin muda de resposta ("Muitas tentativas")', async () => {
    const sexta = async (email: string) => {
      for (let i = 0; i < 5; i++) await falha(recuperar(email, 'AAAAA-BBBBB'), 'permission-denied', 'Código de recuperação inválido');
      return recuperar(email, 'AAAAA-BBBBB');
    };
    await falha(sexta('dono@teste.com'), 'permission-denied', 'Código de recuperação inválido');
    await falha(sexta('ninguem@teste.com'), 'permission-denied', 'Código de recuperação inválido');
    await falha(sexta(EMAIL), 'resource-exhausted', 'Muitas tentativas');
  });

  it('quem sabe o e-mail do admin segura a recuperação dele por 1 hora, quantas vezes quiser, até com o código certo', async () => {
    for (let i = 0; i < 5; i++) await falha(recuperar(EMAIL, 'AAAAA-BBBBB'), 'permission-denied');
    await falha(recuperar(EMAIL, codigos[0] ?? ''), 'resource-exhausted');
    // Passada 1 hora, mais 5 tentativas erradas travam de novo antes que o admin consiga.
    const depois = new Date(AGORA.getTime() + 61 * 60_000);
    for (let i = 0; i < 5; i++) await falha(recuperar(EMAIL, 'AAAAA-BBBBB', depois), 'permission-denied');
    await falha(recuperar(EMAIL, codigos[0] ?? '', depois), 'resource-exhausted');
    expect((await auth.getUser('admin')).multiFactor?.enrolledFactors).toHaveLength(1);
  });
});

describe('ACHADO 6.4: funções caras ou que criam contas não têm limite de chamadas', () => {
  beforeEach(limpar);

  it('o dono cria 20 contas no Auth em seguida, cada uma com link de senha', async () => {
    const { org } = await empresaComDados();
    for (let i = 0; i < 20; i++) {
      const r = await convidarMembro(ctx('dono'), { org, email: `pessoa${i}@qualquer.com`, nome: `Pessoa ${i}`, papel: 'leitura', lojas: [] });
      expect(r.link).toContain('oobCode=');
    }
    expect((await auth.listUsers()).users.length).toBe(21);
  });

  it('gerarPdf refaz todos os PDFs da semana a cada chamada, sem limite e sem registro na Auditoria', async () => {
    const { org, loja } = await empresaComDados();
    await db.doc(`orgs/${org}/lojas/${loja}/semanas/${SEMANA}`).set({ status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' });
    await db.doc(`orgs/${org}/lojas/${loja}/semanas/${SEMANA}/linhas/ana`).set({ dias: [T(), T(), T(), T(), T(), F, F], ausencias: [], versao: 1, atualizadoPor: 'dono' });
    const { publicacaoId } = await publicarSemana(ctx('dono'), { org, loja, semana: SEMANA });
    await aoPublicar(db, balde, org, loja, publicacaoId);
    const auditoriaAntes = (await db.collection(`orgs/${org}/auditoria`).get()).size;
    // Cada geração grava de novo o PDF da loja e o de cada pessoa e carimba publicacao.pdf.geradoEm com a hora do banco.
    const publicacao = db.doc(`orgs/${org}/lojas/${loja}/publicacoes/${publicacaoId}`);
    const geradoEm = async () => String((await publicacao.get()).get('pdf.geradoEm')?.valueOf());
    const geracoes = [await geradoEm()];
    for (let i = 0; i < 3; i++) {
      expect(await gerarPdfDaSemana(ctx('dono'), { org, loja, semana: SEMANA }, balde)).toEqual({ status: 'pronto' });
      geracoes.push(await geradoEm());
    }
    expect(new Set(geracoes).size).toBe(4); // gerado de novo nas 3 chamadas, mesmo já estando pronto
    expect((await balde.file(`${pastaDaPublicacao(org, loja, { semana: SEMANA, versao: 1 })}/loja.pdf`).exists())[0]).toBe(true);
    expect((await db.collection(`orgs/${org}/auditoria`).get()).size).toBe(auditoriaAntes);
  });
});

describe('ACHADO 6.5: "reenviar convite" dá ao admin o link de senha de um dono que nunca entrou, numa empresa com dados', () => {
  beforeEach(limpar);

  it('com dois donos, o admin recebe o link do que não entrou, define a senha e entra como dono', async () => {
    const { org } = await empresaComDados();
    // O dono de verdade já usa o app.
    await auth.updateUser('dono', { password: 'senha-do-dono-1' });
    expect(await entrar('dono@teste.com', 'senha-do-dono-1')).toBe('dono');
    // Ele põe a sócia como dona; ela ainda não entrou. (Os uids saem por ordem: "aa-socia" vem antes de "dono".)
    await usuario('aa-socia', 'socia@teste.com');
    await convidarMembro(ctx('dono'), { org, email: 'socia@teste.com', nome: 'Sócia', papel: 'dono', lojas: [] });
    // O admin pede para reenviar o convite: a ficha escolhe a sócia, que nunca entrou, e o link vem para o admin.
    const r = await acaoDoAdmin(ctxAdmin({ correio: { linkDeSenha: async () => undefined } }), { org, acao: 'reenviarConvite', motivo: 'Teste da auditoria' });
    expect(r.ficha.dono?.email).toBe('socia@teste.com');
    const oobCode = new URL(r.link ?? 'http://x').searchParams.get('oobCode');
    expect(oobCode).toBeTruthy();
    // Com o link, o admin define a senha da sócia e entra: é dono de uma empresa com pessoas e documentos.
    const redefinir = await fetch(`${AUTH()}/accounts:resetPassword?key=chave-publica`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ oobCode, newPassword: 'senha-do-admin-1' }),
    });
    expect(redefinir.ok).toBe(true);
    expect(await entrar('socia@teste.com', 'senha-do-admin-1')).toBe('aa-socia');
    expect((await db.doc(`orgs/${org}/members/aa-socia`).get()).data()).toMatchObject({ papel: 'dono', ativo: true });
  });
});
