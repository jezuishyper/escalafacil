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
import { aceitarConvite, convidarMembro, CONVITES_POR_DIA, recusarConvite } from '../src/membros.js';
import { aoPublicar, gerarPdfDaSemana, pastaDaPublicacao } from '../src/pdf.js';
import { publicarSemana } from '../src/publicar.js';
import { codigosDoAdmin, recuperarDuasEtapas } from '../src/recuperacao.js';
import { AGORA, F, T, aceitar, auth, balde, ctx, ctxAdmin, db, emailsEnviados, falha, limpar, usuario } from './ambiente.js';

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
/** A dona do e-mail abre o link de criar a senha que o convite mandou (sendOobCode PASSWORD_RESET, como em google.ts) e escolhe a senha. */
async function criarSenhaPeloLink(email: string, newPassword: string): Promise<void> {
  await identitytoolkit('sendOobCode', { requestType: 'PASSWORD_RESET', email });
  const r = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST ?? ''}/emulator/v1/projects/demo-escalafacil/oobCodes`);
  const codigos = ((await r.json()) as { oobCodes: { email: string; oobCode: string; requestType: string }[] }).oobCodes;
  const oobCode = codigos.filter(c => c.email === email && c.requestType === 'PASSWORD_RESET').pop()?.oobCode;
  expect(oobCode).toBeTruthy();
  await identitytoolkit('resetPassword', { oobCode, newPassword });
}

/** Empresa com uma loja e o dono "dono" (dono@teste.com), já com uma pessoa e o CPF dela. */
async function empresaComDados(): Promise<{ org: string; loja: string }> {
  await usuario('dono');
  const { org, lojaId: loja } = await criarEmpresa(ctxAdmin(), {
    nome: 'Mercado Bom', cnpjRaiz: '12345678', loja: lojaDados('Centro'), dono: { email: 'dono@teste.com', nome: 'Dono' },
  });
  await aceitar('dono', org);
  await db.doc(`orgs/${org}/lojas/${loja}/config/atual`).update({
    turnos: [{ id: 'manha', nome: 'Manhã', codigo: 'M', inicio: '07:00', fim: '15:20', pausaMin: 60 }], modo: 'unico',
  });
  await db.doc(`orgs/${org}/lojas/${loja}/colaboradores/ana`).set({
    nome: 'Ana Souza', funcao: 'Caixa', setor: 'geral', turnoPadrao: 'manha', sexo: 'F', consentimentoWhatsApp: false, ativo: true, historicoLojas: [],
  });
  await db.doc(`orgs/${org}/lojas/${loja}/documentos/ana`).set({ telefone: '81990000001' });
  return { org, loja };
}

describe('CORRIGIDO 6.1: conta criada pelo cadastro aberto, antes do convite, não vira dono nem gerente', () => {
  beforeEach(limpar);
  const CONFIRME = 'Confirme o seu e-mail';

  it('quem cadastra antes o e-mail do dono não aceita o convite; a dona do e-mail recebe o link, cria a senha e aceita', async () => {
    // Alguém que sabe (ou adivinha) o e-mail do futuro dono cria a conta antes, com a senha dele.
    const uidDoAtacante = await cadastrar('dono@cliente.com.br', 'senha-de-quem-criou');
    expect((await auth.getUser(uidDoAtacante)).emailVerified).toBe(false);
    const r = await criarEmpresa(ctxAdmin(), {
      nome: 'Cliente Real', loja: lojaDados('Centro'), dono: { email: 'dono@cliente.com.br', nome: 'Dono de Verdade' },
    });
    // Antes: a conta já existia, então não saía link e o membro nascia ativo. Agora: convite pendente e o link vai para o e-mail.
    expect(r.donoUid).toBe(uidDoAtacante);
    expect(emailsEnviados).toEqual(['dono@cliente.com.br']);
    expect((await db.doc(`orgs/${r.org}/members/${uidDoAtacante}`).get()).data()).toMatchObject({ papel: 'dono', ativo: false });
    // Quem criou a conta entra com a própria senha, mas não aceita (nem recusa) o convite sem o e-mail confirmado.
    expect(await entrar('dono@cliente.com.br', 'senha-de-quem-criou')).toBe(uidDoAtacante);
    await falha(aceitarConvite(ctx(uidDoAtacante), { org: r.org }), 'failed-precondition', CONFIRME);
    await falha(recusarConvite(ctx(uidDoAtacante), { org: r.org }), 'failed-precondition', CONFIRME);
    await falha(convidarMembro(ctx(uidDoAtacante), { org: r.org, email: 'outra@atacante.com', nome: 'Sócio', papel: 'dono', lojas: [] }), 'permission-denied');
    // A dona do e-mail abre o link e cria a senha: o e-mail fica confirmado e a senha de quem criou a conta para de valer.
    await criarSenhaPeloLink('dono@cliente.com.br', 'senha-da-dona-de-verdade');
    expect((await auth.getUser(uidDoAtacante)).emailVerified).toBe(true);
    expect(await entrar('dono@cliente.com.br', 'senha-de-quem-criou')).toBeUndefined();
    expect(await entrar('dono@cliente.com.br', 'senha-da-dona-de-verdade')).toBe(uidDoAtacante);
    await aceitarConvite(ctx(uidDoAtacante), { org: r.org });
    expect((await db.doc(`orgs/${r.org}/members/${uidDoAtacante}`).get()).data()).toMatchObject({ papel: 'dono', ativo: true });
  });

  it('o mesmo no convite do dono: o e-mail do gerente cadastrado antes recebe o link e fica pendente até ser confirmado', async () => {
    const { org, loja } = await empresaComDados();
    const uidDoAtacante = await cadastrar('gerente.centro@cliente.com.br', 'senha-de-quem-criou');
    emailsEnviados.length = 0;
    const r = await convidarMembro(ctx('dono'), { org, email: 'gerente.centro@cliente.com.br', nome: 'Gerente', papel: 'gerente', lojas: [loja] });
    expect(r).toEqual({ uid: uidDoAtacante, enviadoPara: 'gerente.centro@cliente.com.br' });
    expect(emailsEnviados).toEqual(['gerente.centro@cliente.com.br']);
    await falha(aceitarConvite(ctx(uidDoAtacante), { org }), 'failed-precondition', CONFIRME);
    expect((await db.doc(`orgs/${org}/members/${uidDoAtacante}`).get()).data()).toMatchObject({ papel: 'gerente', lojas: [loja], ativo: false });
  });

  it('conta que já existe com o e-mail confirmado não recebe link: entra com a senha dela e aceita', async () => {
    const { org, loja } = await empresaComDados();
    await usuario('gerente', 'gerente@teste.com');
    emailsEnviados.length = 0;
    await convidarMembro(ctx('dono'), { org, email: 'gerente@teste.com', nome: 'Gerente', papel: 'gerente', lojas: [loja] });
    expect(emailsEnviados).toEqual([]);
    await aceitarConvite(ctx('gerente'), { org });
    expect((await db.doc(`orgs/${org}/members/gerente`).get()).get('ativo')).toBe(true);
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

describe('CORRIGIDO 6.3: o bloqueio da recuperação não revela o e-mail do admin, e conta por origem', () => {
  const EMAIL = 'admin@teste.com';
  let codigos: string[] = [];
  const recuperar = (email: string, codigo: string, agora = AGORA, origem = '203.0.113.7') => recuperarDuasEtapas({ ...ctx('', agora), origem }, { email, codigo });

  beforeEach(async () => {
    await limpar();
    await auth.createUser({ uid: 'admin', email: EMAIL, emailVerified: true, password: 'senha-de-teste-123' });
    await auth.setCustomUserClaims('admin', { admin: true });
    await auth.updateUser('admin', { multiFactor: { enrolledFactors: [{ uid: 'fator-1', factorId: 'phone', phoneNumber: '+5581999990000' }] } });
    await usuario('dono', 'dono@teste.com');
    codigos = (await codigosDoAdmin(ctxAdmin(), { gerar: true })).codigos ?? [];
  });

  it('sem login: na 6ª tentativa errada a resposta é a mesma para qualquer e-mail, inclusive o do admin', async () => {
    const sexta = async (email: string) => {
      for (let i = 0; i < 5; i++) await falha(recuperar(email, 'AAAAA-BBBBB'), 'permission-denied', 'Código de recuperação inválido');
      return recuperar(email, 'AAAAA-BBBBB');
    };
    await falha(sexta('dono@teste.com'), 'permission-denied', 'Código de recuperação inválido');
    await falha(sexta('ninguem@teste.com'), 'permission-denied', 'Código de recuperação inválido');
    // Antes: só o e-mail do admin recebia "Muitas tentativas... Espere 1 hora".
    await falha(sexta(EMAIL), 'permission-denied', 'Código de recuperação inválido');
  });

  it('quem sabe o e-mail do admin trava só a própria origem: o admin, de outro endereço, recupera com o código certo', async () => {
    for (let i = 0; i < 5; i++) await falha(recuperar(EMAIL, 'AAAAA-BBBBB'), 'permission-denied');
    // A origem que errou 5 vezes fica segurada (sem conferir o código), com a mesma resposta.
    await falha(recuperar(EMAIL, codigos[0] ?? ''), 'permission-denied', 'Código de recuperação inválido');
    expect((await auth.getUser('admin')).multiFactor?.enrolledFactors).toHaveLength(1);
    // Antes: a conta toda ficava travada por 1 hora, até com o código certo.
    expect(await recuperar(EMAIL, codigos[1] ?? '', AGORA, '198.51.100.20')).toEqual({ restantes: 9 });
    expect((await auth.getUser('admin')).multiFactor?.enrolledFactors ?? []).toHaveLength(0);
    // O IP não fica gravado: só um hash curto da origem, e as tentativas somem depois do código certo.
    const r = (await db.doc('admins/admin').get()).data() ?? {};
    expect(JSON.stringify(r)).not.toContain('203.0.113.7');
    expect(r.porOrigem).toBeUndefined();
  });

  it('de muitas origens, a conta inteira segura depois de 30 códigos errados em 1 hora', async () => {
    for (let i = 0; i < 30; i++) await falha(recuperar(EMAIL, 'AAAAA-BBBBB', AGORA, `10.0.0.${i}`), 'permission-denied');
    await falha(recuperar(EMAIL, codigos[0] ?? '', AGORA, '198.51.100.20'), 'permission-denied', 'Código de recuperação inválido');
    expect((await auth.getUser('admin')).multiFactor?.enrolledFactors).toHaveLength(1);
    expect(await recuperar(EMAIL, codigos[0] ?? '', new Date(AGORA.getTime() + 61 * 60_000), '198.51.100.20')).toEqual({ restantes: 9 });
  });
});

describe('CORRIGIDO 6.4: convites com limite por dia, e o PDF pronto não é refeito', () => {
  beforeEach(limpar);

  it('o dono convida até 30 por dia; o 31º é recusado antes de criar a conta; no dia seguinte volta a convidar', async () => {
    const { org } = await empresaComDados();
    const contasAntes = (await auth.listUsers()).users.length;
    for (let i = 0; i < CONVITES_POR_DIA; i++) {
      await convidarMembro(ctx('dono'), { org, email: `pessoa${i}@qualquer.com`, nome: `Pessoa ${i}`, papel: 'leitura', lojas: [] });
    }
    // Antes: sem limite, cada convite criava uma conta no Auth e mandava o e-mail.
    await falha(convidarMembro(ctx('dono'), { org, email: 'mais.uma@qualquer.com', nome: 'Mais uma', papel: 'leitura', lojas: [] }), 'resource-exhausted', 'amanhã');
    expect(emailsEnviados.filter(e => e.endsWith('@qualquer.com'))).toHaveLength(CONVITES_POR_DIA);
    expect((await auth.listUsers()).users.length).toBe(contasAntes + CONVITES_POR_DIA);
    const amanha = new Date(AGORA.getTime() + 24 * 60 * 60_000);
    await expect(convidarMembro(ctx('dono', amanha), { org, email: 'mais.uma@qualquer.com', nome: 'Mais uma', papel: 'leitura', lojas: [] })).resolves.toMatchObject({ enviadoPara: 'mais.uma@qualquer.com' });
  });

  it('gerarPdf não refaz o PDF pronto; com o PDF em erro, gera de novo e registra na Auditoria', async () => {
    const { org, loja } = await empresaComDados();
    await db.doc(`orgs/${org}/lojas/${loja}/semanas/${SEMANA}`).set({ status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' });
    await db.doc(`orgs/${org}/lojas/${loja}/semanas/${SEMANA}/linhas/ana`).set({ dias: [T(), T(), T(), T(), T(), F, F], ausencias: [], versao: 1, atualizadoPor: 'dono' });
    const { publicacaoId } = await publicarSemana(ctx('dono'), { org, loja, semana: SEMANA });
    await aoPublicar(db, balde, org, loja, publicacaoId);
    const publicacao = db.doc(`orgs/${org}/lojas/${loja}/publicacoes/${publicacaoId}`);
    const geradoEm = async () => String((await publicacao.get()).get('pdf.geradoEm')?.valueOf());
    const auditoria = async () => (await db.collection(`orgs/${org}/auditoria`).get()).docs.map(d => String(d.get('oQue')));
    const antes = await geradoEm();
    const registrosAntes = (await auditoria()).length;
    // Antes: cada chamada refazia o PDF da loja e o de cada pessoa, sem registro.
    for (let i = 0; i < 3; i++) expect(await gerarPdfDaSemana(ctx('dono'), { org, loja, semana: SEMANA }, balde)).toEqual({ status: 'pronto' });
    expect(await geradoEm()).toBe(antes);
    expect(await auditoria()).toHaveLength(registrosAntes);
    // Com o PDF em erro, "gerar de novo" refaz e fica na Auditoria.
    await publicacao.update({ 'pdf.status': 'erro' });
    expect(await gerarPdfDaSemana(ctx('dono'), { org, loja, semana: SEMANA }, balde)).toEqual({ status: 'pronto' });
    expect(await geradoEm()).not.toBe(antes);
    expect((await auditoria()).filter(o => o.startsWith('gerou de novo o PDF'))).toHaveLength(1);
    expect((await balde.file(`${pastaDaPublicacao(org, loja, { semana: SEMANA, versao: 1 })}/loja.pdf`).exists())[0]).toBe(true);
  });
});

describe('CORRIGIDO 6.5: "reenviar convite" nunca dá ao admin o link de senha (corrigido junto com o 3.1, no PR #14)', () => {
  beforeEach(limpar);

  it('com dois donos, o reenviar manda o e-mail para a caixa do dono que já entrou e não devolve link nenhum', async () => {
    const { org } = await empresaComDados();
    // O dono de verdade já usa o app e põe a sócia como dona; ela ainda não aceitou. ("aa-socia" vem antes de "dono" pelo uid.)
    await usuario('aa-socia', 'socia@teste.com');
    await convidarMembro(ctx('dono'), { org, email: 'socia@teste.com', nome: 'Sócia', papel: 'dono', lojas: [] });
    const enviados: string[] = [];
    const r = await acaoDoAdmin(ctxAdmin({ correio: { linkDeSenha: async (e: string) => { enviados.push(e); } } }), { org, acao: 'reenviarConvite', motivo: 'Teste da auditoria' });
    // Antes: a ficha escolhia a sócia pela ordem do uid e o link dela voltava para o admin.
    expect(Object.keys(r)).not.toContain('link');
    expect(JSON.stringify(r)).not.toContain('oobCode');
    expect(r.ficha.dono?.email).toBe('dono@teste.com');
    expect(enviados).toEqual(['dono@teste.com']);
    expect((await db.doc(`orgs/${org}/members/aa-socia`).get()).data()).toMatchObject({ papel: 'dono', ativo: false });
  });
});
