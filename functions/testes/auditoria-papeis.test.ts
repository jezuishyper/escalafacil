// Auditoria antes do prod, frente 3 (papéis, convites, último dono, loja suspensa e assinaturas):
// testes das funções nos emuladores. Relatório: docs/auditoria-pre-prod/frente-3.md.
//
// Os testes "ACHADO" reproduzem um problema: passam HOJE, mostrando o comportamento que não deveria
// existir. Quando a correção entrar, eles devem ser invertidos. Os blocos "OK" conferem o que já
// funciona e que nenhum teste antigo cobria. A parte das regras do banco está em
// tests/regras/auditoria-papeis.test.ts (mesmo número de achado).
import { beforeEach, describe, expect, it } from 'vitest';
import { acaoDoAdmin } from '../src/admin.js';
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
import { F, T, auth, balde, ctx, ctxAdmin, db, falha, limpar, usuario } from './ambiente.js';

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
/** Usa o link de convite (definir a senha) como o navegador faria. */
const usarLink = (link: string, senha: string) => identity('resetPassword', { oobCode: new URL(link).searchParams.get('oobCode'), newPassword: senha });
/** Entra com e-mail e senha; devolve o uid da conta. */
const entrar = async (email: string, senha: string) => (await identity('signInWithPassword', { email, password: senha, returnSecureToken: true })).dados.localId;

describe('ACHADO 3.1: o link do convite volta para quem convida, e a conta fica com quem usar o link primeiro', () => {
  beforeEach(montarEmpresa);

  it('o dono da A cria a senha da conta convidada, entra com ela e, quando o admin cadastra a empresa B com esse e-mail, vira dono da B', async () => {
    // 1. O dono da A convida um e-mail que ainda não tem conta. O link de criar a senha vem na resposta, para ele.
    const convite = await convidarMembro(ctx('dono'), { org, email: 'futuro.dono@teste.com', nome: 'Futuro', papel: 'leitura', lojas: [] });
    expect(convite.link).toContain('oobCode=');

    // 2. Ele mesmo usa o link: define a senha e entra na conta do e-mail de outra pessoa.
    expect((await usarLink(convite.link ?? '', 'senha-que-o-dono-da-a-escolheu')).ok).toBe(true);
    expect(await entrar('futuro.dono@teste.com', 'senha-que-o-dono-da-a-escolheu')).toBe(convite.uid);
    // A conta passa a valer como "e-mail confirmado", sem que o dono do e-mail tenha visto nada.
    expect((await auth.getUser(convite.uid)).emailVerified).toBe(true);
    // A pessoa de verdade, se recebesse o link depois, não consegue mais usá-lo.
    expect((await usarLink(convite.link ?? '', 'senha-da-pessoa')).ok).toBe(false);

    // 3. Depois, o admin cadastra a empresa B com esse e-mail como dono. A conta já existe: vai sem link,
    //    e o dono da B é a conta cuja senha o dono da A escolheu.
    const b = await criarEmpresa(ctxAdmin(), { nome: 'Outra Empresa', loja: lojaDados('B1'), dono: { email: 'futuro.dono@teste.com', nome: 'Dono B' } });
    expect(b.link).toBeUndefined();
    expect(b.donoUid).toBe(convite.uid);

    // 4. Com essa conta, o dono da A faz tudo na B. Por exemplo, põe a conta dele mesmo como dono da B,
    //    e o acesso fica mesmo que a pessoa de verdade troque a senha depois ("esqueci a senha").
    const naB = ctx(convite.uid);
    await convidarMembro(naB, { org: b.org, email: 'dono@teste.com', nome: 'Sócio', papel: 'dono', lojas: [] });
    expect((await db.doc(`orgs/${b.org}/members/dono`).get()).data()).toMatchObject({ papel: 'dono', ativo: true });
    await expect(horasEmOutrasLojas(ctx('dono'), { org: b.org, loja: b.lojaId, semana: SEMANA })).resolves.toBeDefined();
  });

  it('o mesmo acontece com o link do admin ao cadastrar a empresa: quem tem o link escolhe a senha do dono', async () => {
    const b = await criarEmpresa(ctxAdmin(), { nome: 'Outra Empresa', loja: lojaDados('B1'), dono: { email: 'dono.novo@teste.com', nome: 'Dono Novo' } });
    expect((await usarLink(b.link ?? '', 'senha-de-quem-recebeu-o-link')).ok).toBe(true);
    expect(await entrar('dono.novo@teste.com', 'senha-de-quem-recebeu-o-link')).toBe(b.donoUid);
  });
});

describe('ACHADO 3.2: "gerar o PDF de novo" na loja suspensa tira do ar o PDF que já estava pronto', () => {
  beforeEach(montarEmpresa);

  it('antes de gerar de novo, o PDF publicado baixa; depois, nem o dono nem a leitura baixam mais', async () => {
    await publicarComPdf(loja1);
    await db.doc(`orgs/${org}/lojas/${loja1}`).update({ 'assinatura.status': 'suspensa' });

    // Loja suspensa fica só em leitura: baixar o PDF já publicado continua (é ler).
    await expect(linkDoPdf(ctx('leit'), { org, loja: loja1, semana: SEMANA }, CHAVE)).resolves.toMatchObject({ versao: 1 });

    // O gerente (pelo console, ou por uma aba aberta antes da suspensão) pede para gerar de novo.
    await falha(gerarPdfDaSemana(ctx('g1'), { org, loja: loja1, semana: SEMANA }, balde), 'failed-precondition', 'suspensa');
    // A função recusa, mas antes troca o estado do PDF: o caminho do arquivo pronto some da publicação.
    const pdf = (await db.doc(`orgs/${org}/lojas/${loja1}/publicacoes/${SEMANA}_v1`).get()).get('pdf');
    expect(pdf).toMatchObject({ status: 'bloqueado' });
    expect(pdf.loja).toBeUndefined();
    await falha(linkDoPdf(ctx('leit'), { org, loja: loja1, semana: SEMANA }, CHAVE), 'failed-precondition', 'suspensa');
    await falha(linkDoPdf(ctx('dono'), { org, loja: loja1, semana: SEMANA }, CHAVE), 'failed-precondition', 'suspensa');
    // O arquivo continua no Storage, mas ninguém chega mais nele pelo app.
    expect((await balde.file(`orgs/${org}/lojas/${loja1}/pdf/${SEMANA}/v1/loja.pdf`).exists())[0]).toBe(true);
  });
});

describe('ACHADO 3.3: empresa suspensa ou cancelada continua gravando o que é da empresa', () => {
  beforeEach(montarEmpresa);

  for (const acao of ['suspender', 'cancelar']) {
    it(`${acao}: o dono ainda convida (cria conta), muda acessos, cria loja e troca o modo de equipe`, async () => {
      await acaoAdmin(acao);
      for (const l of [loja1, loja2]) {
        expect((await db.doc(`orgs/${org}/lojas/${l}`).get()).get('assinatura.status')).toBe(acao === 'suspender' ? 'suspensa' : 'cancelada');
      }
      const r = await convidarMembro(ctx('dono'), { org, email: 'nova.pessoa@teste.com', nome: 'Nova', papel: 'gerente', lojas: [loja1] });
      expect(r.link).toBeTruthy();
      expect((await auth.getUser(r.uid)).email).toBe('nova.pessoa@teste.com');
      await alterarAcesso(ctx('dono'), { org, uid: 'g1', papel: 'supervisor', lojas: [loja1, loja2] });
      const { lojaId } = await criarLoja(ctx('dono'), { org, loja: lojaDados('Nova loja') });
      expect((await db.doc(`orgs/${org}/lojas/${lojaId}/config/atual`).get()).exists).toBe(true);
      await alterarModoEquipe(ctx('dono'), { org, modo: 'compartilhada' });
      expect((await db.doc(`orgs/${org}`).get()).get('modoEquipe')).toBe('compartilhada');
    });
  }
});

describe('ACHADO 3.4: o fim do teste não muda nada sozinho', () => {
  beforeEach(montarEmpresa);

  it('passado o "teste até", a empresa segue em teste e as lojas seguem gravando e publicando', async () => {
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
