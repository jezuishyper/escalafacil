// Auditoria antes do prod, frente 3 (papéis, convites, último dono, loja suspensa e assinaturas):
// testes das funções nos emuladores. Relatório: docs/auditoria-pre-prod/frente-3.md.
//
// Os testes "ACHADO" reproduzem um problema: passam HOJE, mostrando o comportamento que não deveria
// existir. Quando a correção entrar, eles devem ser invertidos. Os blocos "OK" conferem o que já
// funciona e que nenhum teste antigo cobria. A parte das regras do banco está em
// tests/regras/auditoria-papeis.test.ts (mesmo número de achado).
import { beforeEach, describe, expect, it } from 'vitest';
import { acaoDoAdmin, listarEmpresas, visaoGeral } from '../src/admin.js';
import { aprovarCobertura, cancelarCobertura, horasEmOutrasLojas, pedirCobertura } from '../src/coberturas.js';
import type { Contexto } from '../src/comum.js';
import { alterarModoEquipe, criarEmpresa } from '../src/empresa.js';
import { registrarEnvio } from '../src/envios.js';
import { cancelarFerias, marcarFerias } from '../src/ferias.js';
import { linkDoPdf } from '../src/links.js';
import { criarLoja } from '../src/lojas.js';
import { alterarAcesso, convidarMembro } from '../src/membros.js';
import { aoPublicar, gerarPdfDaSemana } from '../src/pdf.js';
import { atualizarHorarios, publicarSemana, reabrirSemana } from '../src/publicar.js';
import { F, T, aceitar, auth, balde, ctx, ctxAdmin, db, emailsEnviados, falha, limpar, usuario } from './ambiente.js';

const SEMANA = '2027-01-04'; // segunda; sem feriado
const CHAVE = 'chave-de-teste-dos-links';
const lojaDados = (nome: string) => ({ nome, cidade: 'Campinas', cidadeId: 'campinas', uf: 'SP', segmento: 'comercio' });
const cincoDias = [T(), T(), T(), T(), T(), F, F];

let org = '';
let loja1 = '';
let loja2 = '';

/** Empresa com 2 lojas, dono, supervisor das duas, gerente de cada uma e leitura da loja 1. */
async function montarEmpresa(): Promise<void> {
  await limpar();
  await usuario('dono');
  ({ org, lojaId: loja1 } = await criarEmpresa(ctxAdmin(), {
    nome: 'Mercado Bom', cnpjRaiz: '12345678', loja: lojaDados('Centro'), dono: { email: 'dono@teste.com', nome: 'dono' },
  }));
  await aceitar('dono', org);
  ({ lojaId: loja2 } = await criarLoja(ctx('dono'), { org, loja: lojaDados('Bairro') }));
  const membros = { sup: ['supervisor', [loja1, loja2]], g1: ['gerente', [loja1]], g2: ['gerente', [loja2]], leit: ['leitura', [loja1]] } as const;
  for (const [uid, [papel, lojas]] of Object.entries(membros)) {
    await db.doc(`orgs/${org}/members/${uid}`).set({ uid, nome: uid, email: `${uid}@teste.com`, papel, lojas: [...lojas], ativo: true });
  }
  for (const loja of [loja1, loja2]) {
    await db.doc(`orgs/${org}/lojas/${loja}/config/atual`).update({
      turnos: [{ id: 'manha', nome: 'Manhã', codigo: 'M', inicio: '07:00', fim: '15:20', pausaMin: 60 }], modo: 'unico',
    });
    await db.doc(`orgs/${org}/lojas/${loja}/colaboradores/ana`).set({
      nome: 'Ana Souza', funcao: 'Caixa', setor: 'geral', turnoPadrao: 'manha', sexo: 'F', consentimentoWhatsApp: false, ativo: true, historicoLojas: [],
    });
  }
}

async function rascunho(loja: string, semana = SEMANA): Promise<void> {
  await db.doc(`orgs/${org}/lojas/${loja}/semanas/${semana}`).set({ status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' });
  await db.doc(`orgs/${org}/lojas/${loja}/semanas/${semana}/linhas/ana`).set({ dias: cincoDias, ausencias: [], versao: 1, atualizadoPor: 'g1' });
}

/** Publica a semana na loja e gera os PDFs, como o gatilho faria. */
async function publicarComPdf(loja: string): Promise<string> {
  await rascunho(loja);
  const { publicacaoId } = await publicarSemana(ctx('dono'), { org, loja, semana: SEMANA });
  await aoPublicar(db, balde, org, loja, publicacaoId);
  return publicacaoId;
}

const acaoAdmin = (acao: string, extra: Record<string, unknown> = {}) =>
  acaoDoAdmin(ctxAdmin(), { org, acao, motivo: 'Teste da auditoria', ...extra });

const hostAuth = () => process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '';
async function identity(acao: string, corpo: object): Promise<{ ok: boolean; dados: Record<string, unknown> }> {
  const r = await fetch(`http://${hostAuth()}/identitytoolkit.googleapis.com/v1/accounts:${acao}?key=teste`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo),
  });
  return { ok: r.ok, dados: await r.json() as Record<string, unknown> };
}
/** Entra com e-mail e senha; devolve o uid da conta. */
const entrar = async (email: string, senha: string) => (await identity('signInWithPassword', { email, password: senha, returnSecureToken: true })).dados.localId;

describe('CORRIGIDO 3.1: o link de criar a senha vai só para o e-mail da pessoa, e ninguém vira membro sem aceitar', () => {
  beforeEach(montarEmpresa);

  it('o dono da A convida um e-mail novo: não recebe link; quando o admin cadastra a B com esse e-mail, o dono da B é só um convite pendente', async () => {
    // 1. O dono da A convida um e-mail que ainda não tem conta. A resposta não traz link: o e-mail de
    //    criar a senha vai para a caixa da pessoa convidada.
    const convite = await convidarMembro(ctx('dono'), { org, email: 'futuro.dono@teste.com', nome: 'Futuro', papel: 'leitura', lojas: [] });
    expect(convite).toEqual({ uid: convite.uid, enviadoPara: 'futuro.dono@teste.com' });
    expect(JSON.stringify(convite)).not.toContain('oobCode');
    expect(emailsEnviados).toEqual(['futuro.dono@teste.com']);
    // 2. Sem o link, o dono da A não define a senha da conta de outra pessoa: a conta não tem senha nem e-mail confirmado.
    expect(await entrar('futuro.dono@teste.com', 'qualquer-senha')).toBeUndefined();
    expect((await auth.getUser(convite.uid)).emailVerified).toBe(false);
    // E o convite na A não dá acesso nenhum até a pessoa aceitar.
    expect((await db.doc(`orgs/${org}/members/${convite.uid}`).get()).get('ativo')).toBe(false);

    // 3. O admin cadastra a empresa B com esse e-mail como dono. A conta já existe: vai sem link e o
    //    dono da B nasce como convite pendente, sem acesso.
    const b = await criarEmpresa(ctxAdmin(), { nome: 'Outra Empresa', loja: lojaDados('B1'), dono: { email: 'futuro.dono@teste.com', nome: 'Dono B' } });
    expect(b).toEqual({ org: b.org, lojaId: b.lojaId, donoUid: convite.uid, enviadoPara: 'futuro.dono@teste.com' });
    expect((await db.doc(`orgs/${b.org}/members/${convite.uid}`).get()).data()).toMatchObject({ papel: 'dono', ativo: false, convitePendente: { nomeEmpresa: 'Outra Empresa' } });

    // 4. Com a conta convidada (sem aceitar), nada se faz na B: nem convidar outro dono, nem ler horas.
    const naB = ctx(convite.uid);
    await falha(convidarMembro(naB, { org: b.org, email: 'dono@teste.com', nome: 'Sócio', papel: 'dono', lojas: [] }), 'permission-denied');
    expect((await db.doc(`orgs/${b.org}/members/dono`).get()).exists).toBe(false);
    await falha(horasEmOutrasLojas(ctx('dono'), { org: b.org, loja: b.lojaId, semana: SEMANA }), 'permission-denied');
  });

  it('o cadastro da empresa também não devolve link ao admin: o e-mail de criar a senha vai para o dono', async () => {
    const b = await criarEmpresa(ctxAdmin(), { nome: 'Outra Empresa', loja: lojaDados('B1'), dono: { email: 'dono.novo@teste.com', nome: 'Dono Novo' } });
    expect(JSON.stringify(b)).not.toContain('oobCode');
    expect(b.enviadoPara).toBe('dono.novo@teste.com');
    expect(emailsEnviados).toEqual(['dono.novo@teste.com']);
    expect(await entrar('dono.novo@teste.com', 'senha-de-quem-recebeu-o-link')).toBeUndefined();
  });
});

describe('CORRIGIDO 3.2: na loja suspensa, "gerar o PDF de novo" recusa sem mexer no PDF que já estava pronto', () => {
  beforeEach(montarEmpresa);

  it('o gerente pede para gerar de novo: recusa, e o PDF publicado continua baixando para o dono e a leitura', async () => {
    await publicarComPdf(loja1);
    await db.doc(`orgs/${org}/lojas/${loja1}`).update({ 'assinatura.status': 'suspensa' });
    await expect(linkDoPdf(ctx('leit'), { org, loja: loja1, semana: SEMANA }, CHAVE)).resolves.toMatchObject({ versao: 1 });

    await falha(gerarPdfDaSemana(ctx('g1'), { org, loja: loja1, semana: SEMANA }, balde), 'failed-precondition', 'suspensa');
    // Antes: a função trocava o estado por "bloqueado" e o caminho do arquivo pronto sumia da publicação.
    const pdf = (await db.doc(`orgs/${org}/lojas/${loja1}/publicacoes/${SEMANA}_v1`).get()).get('pdf');
    expect(pdf).toMatchObject({ status: 'pronto', loja: `orgs/${org}/lojas/${loja1}/pdf/${SEMANA}/v1/loja.pdf` });
    await expect(linkDoPdf(ctx('leit'), { org, loja: loja1, semana: SEMANA }, CHAVE)).resolves.toMatchObject({ versao: 1 });
    await expect(linkDoPdf(ctx('dono'), { org, loja: loja1, semana: SEMANA }, CHAVE)).resolves.toMatchObject({ versao: 1 });
    // E o gatilho, se rodar de novo com a loja suspensa, também não troca o PDF pronto.
    await aoPublicar(db, balde, org, loja1, `${SEMANA}_v1`);
    expect((await db.doc(`orgs/${org}/lojas/${loja1}/publicacoes/${SEMANA}_v1`).get()).get('pdf.status')).toBe('pronto');
  });
});

describe('CORRIGIDO 3.3: empresa suspensa ou cancelada fica só para consulta também no que é da empresa', () => {
  beforeEach(montarEmpresa);

  for (const acao of ['suspender', 'cancelar']) {
    it(`${acao}: o dono não convida (nem cria conta), não muda acessos, não cria loja nem troca o modo; ainda desativa um acesso`, async () => {
      await acaoAdmin(acao);
      const situacao = acao === 'suspender' ? 'suspensa' : 'cancelada';
      emailsEnviados.length = 0;
      await falha(convidarMembro(ctx('dono'), { org, email: 'nova.pessoa@teste.com', nome: 'Nova', papel: 'gerente', lojas: [loja1] }), 'failed-precondition', situacao);
      expect(emailsEnviados).toEqual([]);
      await expect(auth.getUserByEmail('nova.pessoa@teste.com')).rejects.toMatchObject({ code: 'auth/user-not-found' });
      await falha(alterarAcesso(ctx('dono'), { org, uid: 'g1', papel: 'supervisor', lojas: [loja1, loja2] }), 'failed-precondition', situacao);
      await falha(criarLoja(ctx('dono'), { org, loja: lojaDados('Nova loja') }), 'failed-precondition', situacao);
      await falha(alterarModoEquipe(ctx('dono'), { org, modo: 'compartilhada' }), 'failed-precondition', situacao);
      expect((await db.doc(`orgs/${org}`).get()).get('modoEquipe')).not.toBe('compartilhada');
      // Tirar acesso continua: é fechar, não abrir.
      await alterarAcesso(ctx('dono'), { org, uid: 'g1', ativo: false });
      expect((await db.doc(`orgs/${org}/members/g1`).get()).get('ativo')).toBe(false);
    });
  }
});

describe('CORRIGIDO 3.4 (em parte): o painel do admin destaca o teste vencido; suspender sozinho fica para decisão do Jezuis', () => {
  beforeEach(montarEmpresa);

  it('passado o "teste até", a visão geral conta e a lista marca a empresa com o teste vencido', async () => {
    const depois = new Date('2027-02-20T15:00:00Z');
    expect((await visaoGeral(ctxAdmin())).testeVencido).toBe(0);
    expect((await visaoGeral(ctxAdmin({ agora: depois }))).testeVencido).toBe(1);
    const { empresas } = await listarEmpresas(ctxAdmin({ agora: depois }));
    expect(empresas.find(e => e.org === org)).toMatchObject({ status: 'teste', testeVencido: true });
    expect((await listarEmpresas(ctxAdmin())).empresas.find(e => e.org === org)?.testeVencido).toBeUndefined();
  });

  it('(por decisão: passado o "teste até", a empresa segue em teste e as lojas seguem gravando e publicando)', async () => {
    const ass = (await db.doc(`assinaturas/${org}`).get()).data() as { status: string; testeAte: string };
    expect(ass).toMatchObject({ status: 'teste', testeAte: '2027-01-15' }); // 30 dias a partir de 16/12/2026
    const depois = new Date('2027-02-20T15:00:00Z'); // mais de um mês depois do fim do teste
    await rascunho(loja1, '2027-02-22');
    await expect(publicarSemana(ctx('g1', depois), { org, loja: loja1, semana: '2027-02-22' })).resolves.toMatchObject({ publicacaoId: '2027-02-22_v1' });
    expect((await db.doc(`assinaturas/${org}`).get()).get('status')).toBe('teste');
    expect((await db.doc(`orgs/${org}/lojas/${loja1}`).get()).get('assinatura.status')).toBe('teste');
  });
});

describe('OK: cada papel só chama o que a tabela de papéis permite', () => {
  beforeEach(async () => {
    await montarEmpresa();
    await rascunho(loja1);
  });

  /** Chamadas que gravam, com dados válidos, para a recusa vir do papel e não do formato. */
  const gravacoes = (c: Contexto): [string, () => Promise<unknown>][] => [
    ['publicarSemana', () => publicarSemana(c, { org, loja: loja1, semana: SEMANA })],
    ['reabrirSemana', () => reabrirSemana(c, { org, loja: loja1, semana: SEMANA, motivo: 'Mudança' })],
    ['atualizarHorarios', () => atualizarHorarios(c, { org, loja: loja1, semana: SEMANA })],
    ['marcarFerias', () => marcarFerias(c, { org, loja: loja1, colaboradorId: 'ana', inicio: '2027-01-11', fim: '2027-01-20' })],
    ['cancelarFerias', () => cancelarFerias(c, { org, loja: loja1, id: 'qualquer' })],
    ['pedirCobertura', () => pedirCobertura(c, { org, lojaBase: loja2, lojaDestino: loja1, colaboradorId: 'ana', turnoId: 'manha', setor: 'geral', dia: '2027-01-09' })],
    ['aprovarCobertura', () => aprovarCobertura(c, { org, id: 'qualquer' })],
    ['cancelarCobertura', () => cancelarCobertura(c, { org, id: 'qualquer', motivo: 'Não precisa' })],
    ['registrarEnvio', () => registrarEnvio(c, { org, loja: loja1, tipo: 'loja', canal: 'compartilhar', semana: SEMANA })],
    ['gerarPdf', () => gerarPdfDaSemana(c, { org, loja: loja1, semana: SEMANA }, balde)],
    ...donoSo(c),
  ];
  const donoSo = (c: Contexto): [string, () => Promise<unknown>][] => [
    ['criarLoja', () => criarLoja(c, { org, loja: lojaDados('Outra') })],
    ['convidarMembro', () => convidarMembro(c, { org, email: 'x@teste.com', nome: 'X', papel: 'dono', lojas: [] })],
    ['alterarAcesso', () => alterarAcesso(c, { org, uid: 'g2', papel: 'dono' })],
    ['alterarModoEquipe', () => alterarModoEquipe(c, { org, modo: 'compartilhada' })],
  ];
  async function todasRecusadas(lista: [string, () => Promise<unknown>][]): Promise<void> {
    for (const [nome, chamar] of lista) {
      const r = await chamar().then(() => 'deu certo', (e: { code?: string }) => e.code);
      expect(`${nome}: ${r}`).toBe(`${nome}: permission-denied`);
    }
  }

  it('leitura: nenhuma função que grava; ver horas e baixar PDF, sim', async () => {
    await todasRecusadas(gravacoes(ctx('leit')));
    await expect(horasEmOutrasLojas(ctx('leit'), { org, loja: loja1, semana: SEMANA })).resolves.toBeDefined();
  });

  it('gerente e supervisor: nada que é só do dono (lojas, pessoas, modo de equipe); o gerente também não aprova cobertura', async () => {
    await todasRecusadas(donoSo(ctx('sup')));
    await todasRecusadas([...donoSo(ctx('g1')), ['aprovarCobertura', () => aprovarCobertura(ctx('g1'), { org, id: 'qualquer' })]]);
  });

  it('gerente e supervisor de outra loja: nada na loja 1', async () => {
    await db.doc(`orgs/${org}/members/sup2`).set({ uid: 'sup2', nome: 'sup2', email: 'sup2@teste.com', papel: 'supervisor', lojas: [loja2], ativo: true });
    for (const uid of ['g2', 'sup2']) {
      await todasRecusadas(gravacoes(ctx(uid)).filter(([n]) => !['pedirCobertura', 'aprovarCobertura', 'cancelarCobertura', ...donoSo(ctx(uid)).map(([d]) => d)].includes(n)));
      await falha(linkDoPdf(ctx(uid), { org, loja: loja1, semana: SEMANA }, CHAVE), 'permission-denied');
    }
  });

  it('admin da plataforma, mesmo com as duas etapas: nada dentro da empresa', async () => {
    await todasRecusadas(gravacoes(ctxAdmin()));
    await falha(linkDoPdf(ctxAdmin(), { org, loja: loja1, semana: SEMANA }, CHAVE), 'permission-denied');
    await falha(horasEmOutrasLojas(ctxAdmin(), { org, loja: loja1, semana: SEMANA }), 'permission-denied');
  });

  it('dono desativado: nada, nem o que é só do dono', async () => {
    await db.doc(`orgs/${org}/members/dono2`).set({ uid: 'dono2', nome: 'dono2', email: 'dono2@teste.com', papel: 'dono', lojas: [], ativo: false });
    await todasRecusadas(gravacoes(ctx('dono2')));
  });

  it('papel fora da lista é recusado no convite e na troca de acesso', async () => {
    for (const papel of ['admin', 'Dono', '', 'superdono']) {
      await falha(convidarMembro(ctx('dono'), { org, email: 'y@teste.com', nome: 'Y', papel, lojas: [] }), 'invalid-argument', 'Papel inválido');
      await falha(alterarAcesso(ctx('dono'), { org, uid: 'g1', papel }), 'invalid-argument', 'Papel inválido');
    }
  });
});

describe('OK: último dono', () => {
  beforeEach(montarEmpresa);

  it('com dois donos, nenhum sai sozinho; o supervisor e o gerente não mexem no acesso de dono nenhum', async () => {
    await db.doc(`orgs/${org}/members/dono2`).set({ uid: 'dono2', nome: 'dono2', email: 'dono2@teste.com', papel: 'dono', lojas: [], ativo: true });
    await falha(alterarAcesso(ctx('dono'), { org, uid: 'dono', ativo: false }), 'failed-precondition', 'próprio acesso');
    await falha(alterarAcesso(ctx('dono2'), { org, uid: 'dono2', papel: 'leitura' }), 'failed-precondition', 'próprio acesso');
    for (const uid of ['sup', 'g1', 'leit']) {
      await falha(alterarAcesso(ctx(uid), { org, uid: 'dono', ativo: false }), 'permission-denied');
      await falha(alterarAcesso(ctx(uid), { org, uid, papel: 'dono' }), 'failed-precondition', 'próprio acesso');
    }
    const donos = await db.collection(`orgs/${org}/members`).where('papel', '==', 'dono').where('ativo', '==', true).get();
    expect(donos.size).toBe(2);
  });

  it('o admin da plataforma também não tira o dono (não há ação para isso no painel)', async () => {
    await falha(alterarAcesso(ctxAdmin(), { org, uid: 'dono', ativo: false }), 'permission-denied');
    await falha(acaoDoAdmin(ctxAdmin(), { org, acao: 'trocarDono', motivo: 'Teste da auditoria' }), 'invalid-argument', 'Ação inválida');
  });
});

describe('OK: loja suspensa fica só em leitura em todos os caminhos de gravação das funções', () => {
  beforeEach(montarEmpresa);

  it('marcar e cancelar férias, atualizar horários, publicar, reabrir e gerar PDF são recusados; a outra loja segue normal', async () => {
    await publicarComPdf(loja1);
    const { id: feriasId } = await marcarFerias(ctx('g1'), { org, loja: loja1, colaboradorId: 'ana', inicio: '2027-01-18', fim: '2027-01-27' });
    await rascunho(loja1, '2027-01-11');
    await db.doc(`orgs/${org}/lojas/${loja1}/semanas/2027-01-11`).update({ retrato: { turnos: [], dias: [], modo: 'unico', setores: [], feriados: [] } });
    await db.doc(`orgs/${org}/lojas/${loja1}`).update({ 'assinatura.status': 'suspensa' });

    const d = ctx('dono');
    await falha(marcarFerias(d, { org, loja: loja1, colaboradorId: 'ana', inicio: '2027-02-01', fim: '2027-02-05' }), 'failed-precondition', 'só para consulta');
    await falha(cancelarFerias(d, { org, loja: loja1, id: feriasId }), 'failed-precondition', 'só para consulta');
    await falha(atualizarHorarios(d, { org, loja: loja1, semana: '2027-01-11' }), 'failed-precondition', 'só para consulta');
    await falha(publicarSemana(d, { org, loja: loja1, semana: '2027-01-11' }), 'failed-precondition', 'só para consulta');
    await falha(reabrirSemana(d, { org, loja: loja1, semana: SEMANA, motivo: 'Mudança' }), 'failed-precondition', 'só para consulta');
    expect((await db.doc(`orgs/${org}/lojas/${loja1}/ferias/${feriasId}`).get()).exists).toBe(true);

    // A loja 2 da mesma empresa segue gravando.
    await expect(marcarFerias(ctx('g2'), { org, loja: loja2, colaboradorId: 'ana', inicio: '2027-02-01', fim: '2027-02-05' })).resolves.toBeDefined();
    await rascunho(loja2);
    await expect(publicarSemana(ctx('g2'), { org, loja: loja2, semana: SEMANA })).resolves.toBeDefined();
  });

  it('o que é ler continua: baixar o PDF já publicado e registrar que ele foi enviado (por desenho)', async () => {
    await publicarComPdf(loja1);
    await db.doc(`orgs/${org}/lojas/${loja1}`).update({ 'assinatura.status': 'suspensa' });
    await expect(linkDoPdf(ctx('g1'), { org, loja: loja1, semana: SEMANA, para: 'whatsapp' }, CHAVE)).resolves.toMatchObject({ validadeMin: 1440 });
    await expect(registrarEnvio(ctx('g1'), { org, loja: loja1, tipo: 'loja', canal: 'compartilhar', semana: SEMANA })).resolves.toHaveProperty('id');
  });
});

describe('OK: o status da empresa vai para todas as lojas (atrasada e isenta gravam; suspensa e cancelada não)', () => {
  beforeEach(montarEmpresa);

  it('cada ação do admin espelha nas duas lojas, e a loja grava ou não conforme o espelho', async () => {
    // Ação do admin, status que a loja recebe, se a loja grava e uma segunda-feira para publicar.
    const passos: [string, string, boolean, string][] = [
      ['isentar', 'ativa', true, '2027-01-11'], ['suspender', 'suspensa', false, '2027-01-18'],
      ['reativar', 'ativa', true, '2027-01-25'], ['cancelar', 'cancelada', false, '2027-02-01'],
      ['reativar', 'ativa', true, '2027-02-08'],
    ];
    for (const [acao, naLoja, grava, segunda] of passos) {
      await acaoAdmin(acao);
      for (const l of [loja1, loja2]) expect((await db.doc(`orgs/${org}/lojas/${l}`).get()).get('assinatura.status')).toBe(naLoja);
      await rascunho(loja1, segunda);
      const r = await publicarSemana(ctx('g1'), { org, loja: loja1, semana: segunda }).then(() => true, () => false);
      expect(`${acao}: ${r}`).toBe(`${acao}: ${grava}`);
    }
  });
});
