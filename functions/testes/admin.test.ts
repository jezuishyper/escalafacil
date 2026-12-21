// Painel do admin da plataforma: acesso só com as duas etapas, ações com motivo e auditoria,
// números agregados e a prova de que o admin não recebe dado de funcionário.
import { Timestamp } from 'firebase-admin/firestore';
import { digitosVerificadoresCpf } from '@escalafacil/motor';
import { beforeEach, describe, expect, it } from 'vitest';
import { acaoDoAdmin, fichaDaEmpresa, listarEmpresas, saudeDasFuncoes, visaoGeral } from '../src/admin.js';
import { aplicarEventoDoAsaas, statusPeloEvento } from '../src/asaas.js';
import { lojaGravavel, type Contexto } from '../src/comum.js';
import { criarEmpresa } from '../src/empresa.js';
import { criarLoja } from '../src/lojas.js';
import { faixaDe, valorDaEmpresa, valorDaLoja } from '../src/precos.js';
import { AGORA, aceitar, auth, ctx, ctxAdmin, ctxAdminSemDuasEtapas, db, falha, limpar } from './ambiente.js';

/** CPF válido só para teste: dígitos calculados na hora (nenhum CPF válido escrito no código). */
const CPF = `100200300${digitosVerificadoresCpf('100200300')}`;

const lojaDados = (nome: string, cidade = 'Caruaru') => ({ nome, cidade, cidadeId: cidade.toLowerCase(), uf: 'PE', segmento: 'comercio' });
/** Dados de funcionário que nunca podem aparecer no que o admin recebe. */
const SENSIVEIS = ['Ana Souza', 'Bruno Lima', 'Operadora de Caixa', CPF, '81990000001', 'gerente.privado@teste.com', 'TURNO', 'minutosPorColaborador'];

let org = '';
let loja1 = '';
let loja2 = '';
let enviados: string[] = [];
const correio = { linkDeSenha: async (email: string) => { enviados.push(email); } };
const admin = (extra: Partial<Contexto> = {}) => ctxAdmin({ correio, ...extra });
const acao = (dados: Record<string, unknown>) => acaoDoAdmin(admin(), { org, motivo: 'Pedido do cliente por e-mail', ...dados });
const auditoria = async () => (await db.collection(`orgs/${org}/auditoria`).get()).docs.map(d => d.data());
const statusDasLojas = async () => (await db.collection(`orgs/${org}/lojas`).get()).docs.map(d => d.get('assinatura.status') as string);

/** Empresa em teste com 2 lojas: 25 pessoas ativas na loja 1 (faixa 21 a 50), 2 na loja 2. */
async function montar(): Promise<void> {
  await limpar();
  enviados = [];
  ({ org, lojaId: loja1 } = await criarEmpresa(admin(), {
    nome: 'Supermercado Piloto', cnpjRaiz: '12345678', loja: lojaDados('Centro'), dono: { email: 'dono@teste.com', nome: 'Dona Maria' },
  }));
  const dono = (await auth.getUserByEmail('dono@teste.com')).uid;
  await aceitar(dono, org);
  ({ lojaId: loja2 } = await criarLoja(ctx(dono), { org, loja: lojaDados('Gravatá', 'Gravata') }));
  await db.doc(`orgs/${org}/members/ger`).set({ uid: 'ger', nome: 'Gerente Privado', email: 'gerente.privado@teste.com', papel: 'gerente', lojas: [loja1], ativo: true });
  const lote = db.batch();
  for (let i = 0; i < 25; i++) {
    lote.set(db.doc(`orgs/${org}/lojas/${loja1}/colaboradores/c${i}`), { nome: i ? `Pessoa ${i}` : 'Ana Souza', funcao: 'Operadora de Caixa', setor: 'geral', turnoPadrao: 'manha', sexo: 'F', consentimentoWhatsApp: true, ativo: true, historicoLojas: [] });
  }
  lote.set(db.doc(`orgs/${org}/lojas/${loja1}/colaboradores/saiu`), { nome: 'Desligado', funcao: 'Caixa', setor: 'geral', turnoPadrao: 'manha', sexo: 'M', ativo: false, historicoLojas: [] });
  lote.set(db.doc(`orgs/${org}/lojas/${loja2}/colaboradores/b1`), { nome: 'Bruno Lima', funcao: 'Açougueiro', setor: 'geral', turnoPadrao: 'manha', sexo: 'M', ativo: true, historicoLojas: [] });
  lote.set(db.doc(`orgs/${org}/lojas/${loja2}/colaboradores/b2`), { nome: 'Carla', funcao: 'Padeira', setor: 'geral', turnoPadrao: 'manha', sexo: 'F', ativo: true, historicoLojas: [] });
  lote.set(db.doc(`orgs/${org}/lojas/${loja1}/documentos/c0`), { cpf: CPF, telefone: '81990000001' });
  // Uso: semana de 07/12 publicada nas duas lojas (loja 1 em duas versões); 14/12 com bloqueios na loja 2.
  const celulas = [{ tipo: 'TURNO', turnoId: 'manha' }];
  lote.set(db.doc(`orgs/${org}/lojas/${loja1}/publicacoes/p1`), { semana: '2026-12-07', versao: 1, linhas: { c0: celulas }, folha: { pessoas: { c0: { nome: 'Ana Souza' } } } });
  lote.set(db.doc(`orgs/${org}/lojas/${loja1}/publicacoes/p2`), { semana: '2026-12-07', versao: 2, linhas: { c0: celulas } });
  lote.set(db.doc(`orgs/${org}/lojas/${loja2}/publicacoes/p1`), { semana: '2026-12-07', versao: 1, linhas: { b1: celulas } });
  lote.set(db.doc(`orgs/${org}/lojas/${loja2}/resumos/2026-12-14`), { semana: '2026-12-14', status: 'rascunho', bloqueios: 3, alertas: 1, minutosPorColaborador: { b1: 2520 } });
  lote.set(db.doc(`orgs/${org}/lojas/${loja1}/resumos/2025-01-06`), { semana: '2025-01-06', bloqueios: 9 }); // antiga: fica de fora
  lote.set(db.doc(`orgs/${org}/lojas/${loja1}/envios/e1`), { quem: 'ger', tipo: 'loja', canal: 'compartilhar', quando: Timestamp.fromDate(new Date('2026-12-08T13:00:00Z')) });
  lote.set(db.doc(`orgs/${org}/lojas/${loja1}/envios/e2`), { quem: 'ger', tipo: 'individual', canal: 'whatsapp-web', quando: Timestamp.fromDate(new Date('2026-12-15T13:00:00Z')), colaboradorId: 'c0' });
  await lote.commit();
}

describe('tabela de preços', () => {
  it('faixa e valor pela quantidade de pessoas ativas; desconto só no prazo', () => {
    expect(faixaDe(20)).toBe('até 20 pessoas');
    expect(faixaDe(21)).toBe('21 a 50 pessoas');
    expect(faixaDe(500)).toBe('mais de 100 pessoas');
    expect(valorDaLoja('mensal', 25)).toBe(199);
    expect(valorDaLoja('nao-existe', 25)).toBe(0);
    expect(valorDaEmpresa('mensal', [25, 2], undefined, '2026-12-16')).toBe(348);
    expect(valorDaEmpresa('mensal', [25, 2], { percentual: 25, ate: '2026-12-16' }, '2026-12-16')).toBe(261);
    expect(valorDaEmpresa('mensal', [25, 2], { percentual: 25, ate: '2026-12-15' }, '2026-12-16')).toBe(348);
  });
});

describe('Asaas (Etapa 8): evento vira status', () => {
  it('traduz os eventos e respeita isenta, cancelada e suspensa', () => {
    expect(statusPeloEvento('PAYMENT_OVERDUE', 'ativa')).toBe('atrasada');
    expect(statusPeloEvento('PAYMENT_RECEIVED', 'atrasada')).toBe('ativa');
    expect(statusPeloEvento('PAYMENT_CONFIRMED', 'teste')).toBe('ativa');
    expect(statusPeloEvento('PAYMENT_CONFIRMED', 'ativa')).toBeUndefined();
    expect(statusPeloEvento('PAYMENT_OVERDUE', 'isenta')).toBeUndefined();
    expect(statusPeloEvento('PAYMENT_RECEIVED', 'cancelada')).toBeUndefined();
    expect(statusPeloEvento('PAYMENT_OVERDUE', 'suspensa')).toBeUndefined();
    expect(statusPeloEvento('EVENTO_QUALQUER', 'ativa')).toBeUndefined();
  });
  describe('no banco', () => {
    beforeEach(montar);
    it('pagamento atrasado: empresa atrasada, lojas seguem funcionando, histórico e auditoria com origem asaas', async () => {
      await aplicarEventoDoAsaas(db, org, 'PAYMENT_CONFIRMED', AGORA);
      await aplicarEventoDoAsaas(db, org, 'PAYMENT_OVERDUE', AGORA);
      const a = (await db.doc(`assinaturas/${org}`).get()).data();
      expect(a?.status).toBe('atrasada');
      expect(a?.historico.at(-1)).toMatchObject({ de: 'ativa', para: 'atrasada', origem: 'asaas', quem: 'asaas' });
      expect(await statusDasLojas()).toEqual(['ativa', 'ativa']);
      expect((await auditoria()).filter(r => r.detalhes?.origem === 'asaas')).toHaveLength(2);
    });
  });
});

describe('acesso: só o admin com as duas etapas', () => {
  beforeEach(montar);
  it('sem login, dono, gerente e admin só com a senha são recusados em todas as funções', async () => {
    const dono = (await auth.getUserByEmail('dono@teste.com')).uid;
    const chamadas: [string, (c: Contexto) => Promise<unknown>][] = [
      ['visaoGeral', c => visaoGeral(c)],
      ['listarEmpresas', c => listarEmpresas(c)],
      ['fichaDaEmpresa', c => fichaDaEmpresa(c, { org })],
      ['acaoDoAdmin', c => acaoDoAdmin(c, { org, acao: 'suspender', motivo: 'Teste de acesso' })],
      ['saudeDasFuncoes', c => saudeDasFuncoes(c)],
      ['criarEmpresa', c => criarEmpresa(c, { nome: 'X', loja: lojaDados('A'), dono: { email: 'x@x.com', nome: 'X' } })],
    ];
    for (const [, chamar] of chamadas) {
      await falha(chamar(ctx('')), 'unauthenticated');
      await falha(chamar(ctx(dono)), 'permission-denied', 'equipe do EscalaFácil');
      await falha(chamar(ctx('ger')), 'permission-denied');
      await falha(chamar(ctxAdminSemDuasEtapas()), 'permission-denied', 'duas etapas');
    }
    expect((await db.doc(`assinaturas/${org}`).get()).get('status')).toBe('teste');
    expect((await db.collection('orgs').get()).size).toBe(1);
  });
});

describe('empresa nova', () => {
  beforeEach(montar);
  it('nasce em teste, no plano mensal, com 30 dias de teste e o histórico do cadastro', async () => {
    const a = (await db.doc(`assinaturas/${org}`).get()).data();
    expect(a).toMatchObject({ status: 'teste', plano: 'mensal', testeAte: '2027-01-15' });
    expect(a?.historico).toEqual([expect.objectContaining({ de: null, para: 'teste', origem: 'admin', motivo: 'Empresa cadastrada' })]);
  });
  it('empresa suspensa não abre loja nova: fica só para consulta (achado 3.3)', async () => {
    await acao({ acao: 'suspender' });
    const dono = (await auth.getUserByEmail('dono@teste.com')).uid;
    const antes = (await db.collection(`orgs/${org}/lojas`).get()).size;
    await falha(criarLoja(ctx(dono), { org, loja: lojaDados('Nova') }), 'failed-precondition', 'suspensa');
    expect((await db.collection(`orgs/${org}/lojas`).get()).size).toBe(antes);
  });
});

describe('ações do admin', () => {
  beforeEach(montar);

  it('suspender: lojas só para consulta, nada apagado, histórico e auditoria com o motivo', async () => {
    const { ficha } = await acao({ acao: 'suspender', motivo: 'Sem pagamento há 60 dias' });
    expect(ficha.status).toBe('suspensa');
    expect(await statusDasLojas()).toEqual(['suspensa', 'suspensa']);
    await falha(lojaGravavel(ctx('ger'), org, loja1), 'failed-precondition', 'suspensa');
    expect((await db.collection(`orgs/${org}/lojas/${loja1}/colaboradores`).get()).size).toBe(26);
    expect(ficha.historico[0]).toMatchObject({ de: 'teste', para: 'suspensa', origem: 'admin', motivo: 'Sem pagamento há 60 dias' });
    const r = (await auditoria()).find(x => String(x.oQue).startsWith('suspendeu'));
    expect(r).toMatchObject({ quem: 'admin', detalhes: { motivo: 'Sem pagamento há 60 dias', origem: 'admin', plataforma: true } });
  });

  it('reativar: volta a ativa e as lojas voltam a gravar', async () => {
    await acao({ acao: 'suspender' });
    const { ficha } = await acao({ acao: 'reativar', motivo: 'Pagamento conferido' });
    expect(ficha.status).toBe('ativa');
    expect(await statusDasLojas()).toEqual(['ativa', 'ativa']);
    await expect(lojaGravavel(ctx('ger'), org, loja1)).resolves.toBeTruthy();
    expect(ficha.historico.map(h => h.para)).toEqual(['ativa', 'suspensa', 'teste']);
  });

  it('cancelar: lojas canceladas, todos os dados continuam no banco, e dá para reativar', async () => {
    const antes = (await db.collection(`orgs/${org}/lojas/${loja1}/publicacoes`).get()).size;
    const { ficha } = await acao({ acao: 'cancelar' });
    expect(ficha.status).toBe('cancelada');
    expect(await statusDasLojas()).toEqual(['cancelada', 'cancelada']);
    expect((await db.collection(`orgs/${org}/lojas/${loja1}/publicacoes`).get()).size).toBe(antes);
    expect((await db.doc(`orgs/${org}/lojas/${loja1}/documentos/c0`).get()).exists).toBe(true);
    await falha(acao({ acao: 'cancelar' }), 'failed-precondition', 'cancelada');
    expect((await acao({ acao: 'reativar' })).ficha.status).toBe('ativa');
  });

  it('isentar: lojas funcionam e a empresa sai da receita prevista', async () => {
    await acao({ acao: 'reativar' }).catch(() => undefined);
    const { ficha } = await acao({ acao: 'isentar', motivo: 'Parceiro do piloto' });
    expect(ficha.status).toBe('isenta');
    expect(await statusDasLojas()).toEqual(['ativa', 'ativa']);
    expect((await visaoGeral(admin())).receitaPrevista).toBe(0);
  });

  it('desconto com prazo: muda o valor enquanto vale; recusa percentual e prazo inválidos', async () => {
    const { ficha } = await acao({ acao: 'desconto', percentual: 20, ate: '2027-03-31', motivo: 'Fidelidade' });
    expect(ficha.desconto).toEqual({ percentual: 20, ate: '2027-03-31', motivo: 'Fidelidade', emVigor: true });
    expect(ficha.valor).toBe(278.4); // (199 + 149) × 0,8
    await falha(acao({ acao: 'desconto', percentual: 0, ate: '2027-03-31' }), 'invalid-argument', '1% a 100%');
    await falha(acao({ acao: 'desconto', percentual: 12.5, ate: '2027-03-31' }), 'invalid-argument');
    await falha(acao({ acao: 'desconto', percentual: 10, ate: '2026-12-01' }), 'invalid-argument', 'hoje ou depois');
    expect((await auditoria()).filter(r => String(r.oQue).startsWith('deu desconto'))).toHaveLength(1);
  });

  it('estender teste: só em teste e para depois do fim atual', async () => {
    const { ficha } = await acao({ acao: 'estenderTeste', ate: '2027-02-15' });
    expect(ficha.testeAte).toBe('2027-02-15');
    expect(ficha.status).toBe('teste');
    await falha(acao({ acao: 'estenderTeste', ate: '2027-02-01' }), 'invalid-argument', 'depois do atual');
    await falha(acao({ acao: 'estenderTeste', ate: '2027-12-31' }), 'invalid-argument', '180 dias');
    await acao({ acao: 'reativar' }).catch(() => undefined);
    await acao({ acao: 'isentar' });
    await falha(acao({ acao: 'estenderTeste', ate: '2027-03-01' }), 'failed-precondition', 'isenta');
  });

  it('trocar plano: muda nas lojas e no valor; recusa plano que não existe e o mesmo plano', async () => {
    const { ficha } = await acao({ acao: 'trocarPlano', plano: 'anual' });
    expect(ficha.plano).toBe('anual');
    expect(ficha.valor).toBe(278); // 159 + 119
    expect((await db.doc(`orgs/${org}/lojas/${loja2}`).get()).get('assinatura.plano')).toBe('anual');
    await falha(acao({ acao: 'trocarPlano', plano: 'ouro' }), 'invalid-argument', 'tabela de preços');
    await falha(acao({ acao: 'trocarPlano', plano: 'anual' }), 'failed-precondition', 'já está');
  });

  it('reenviar convite: o e-mail de criar a senha vai para a caixa do dono; o admin nunca recebe o link (achado 3.1)', async () => {
    // O cadastro já mandou o primeiro e-mail ao dono (conta nova).
    expect(enviados).toEqual(['dono@teste.com']);
    const primeiro = await acao({ acao: 'reenviarConvite' });
    expect(primeiro).toMatchObject({ enviadoPara: 'dono@teste.com' });
    expect(JSON.stringify(primeiro)).not.toContain('oobCode');
    // O dono define a senha e entra: reenviar continua indo só para a caixa dele.
    const uid = (await auth.getUserByEmail('dono@teste.com')).uid;
    await auth.updateUser(uid, { password: 'senha-forte-1' });
    const host = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '';
    await fetch(`http://${host}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=teste`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'dono@teste.com', password: 'senha-forte-1', returnSecureToken: true }),
    });
    const segundo = await acao({ acao: 'reenviarConvite' });
    expect(segundo).toMatchObject({ enviadoPara: 'dono@teste.com' });
    expect(segundo).not.toHaveProperty('link');
    expect(enviados).toEqual(['dono@teste.com', 'dono@teste.com', 'dono@teste.com']);
    expect((await auditoria()).filter(r => r.detalhes?.plataforma && r.detalhes?.motivo)).toHaveLength(2);
  });

  it('toda ação pede motivo: sem motivo nada muda', async () => {
    await falha(acaoDoAdmin(admin(), { org, acao: 'suspender' }), 'invalid-argument', 'motivo');
    await falha(acaoDoAdmin(admin(), { org, acao: 'suspender', motivo: 'ok' }), 'invalid-argument', '5 letras');
    await falha(acaoDoAdmin(admin(), { org, acao: 'apagar', motivo: 'Teste de ação' }), 'invalid-argument', 'Ação inválida');
    expect((await db.doc(`assinaturas/${org}`).get()).get('status')).toBe('teste');
    expect((await auditoria()).filter(r => r.detalhes?.plataforma)).toHaveLength(0);
  });
});

describe('números do painel', () => {
  beforeEach(montar);
  it('visão geral: empresas, lojas, pessoas ativas, status e receita prevista', async () => {
    const outra = await criarEmpresa(admin(), { nome: 'Delicatessen', loja: lojaDados('Deli'), dono: { email: 'deli@teste.com', nome: 'Deli' } });
    await acaoDoAdmin(admin(), { org: outra.org, acao: 'reativar', motivo: 'Já pagou' }).catch(() => undefined);
    await acao({ acao: 'desconto', percentual: 50, ate: '2027-01-31' });
    const v = await visaoGeral(admin());
    expect(v).toMatchObject({ empresas: 2, lojas: 3, pessoasAtivas: 27 });
    expect(v.porStatus).toEqual({ teste: 2, ativa: 0, atrasada: 0, suspensa: 0, cancelada: 0, isenta: 0 });
    expect(v.receitaPrevista).toBe(0);
    expect(v.receitaEmTeste).toBe(323); // (199 + 149) × 0,5 + 149
    await acao({ acao: 'suspender' });
    await acao({ acao: 'reativar' });
    expect((await visaoGeral(admin())).receitaPrevista).toBe(174);
  });

  it('lista: plano, lojas, valor, entrada e último acesso do dono', async () => {
    const { empresas, planos } = await listarEmpresas(admin());
    expect(planos).toEqual({ mensal: 'Mensal', anual: 'Anual (valor por mês)' });
    expect(empresas).toEqual([expect.objectContaining({ org, nome: 'Supermercado Piloto', status: 'teste', plano: 'mensal', nomePlano: 'Mensal', lojas: 2, valor: 348 })]);
    expect(empresas[0]?.entrouEm).toBe(AGORA.toISOString());
    expect(empresas[0]?.ultimoAcessoDono).toBeUndefined(); // ainda não entrou
  });

  it('ficha: lojas com faixa, dono, histórico e uso das últimas 8 semanas', async () => {
    const f = await fichaDaEmpresa(admin(), { org });
    expect(f.lojasDetalhe).toEqual([
      expect.objectContaining({ nome: 'Centro', faixa: '21 a 50 pessoas', valor: 199, status: 'teste' }),
      expect.objectContaining({ nome: 'Gravatá', faixa: 'até 20 pessoas', valor: 149, status: 'teste' }),
    ]);
    expect(f.dono).toEqual({ nome: 'Dona Maria', email: 'dono@teste.com', jaEntrou: false });
    expect(f.uso).toHaveLength(8);
    expect(f.uso[0]?.semana).toBe('2026-10-26');
    expect(f.uso.at(-1)).toEqual({ semana: '2026-12-14', publicadas: 0, bloqueios: 3, pdfsEnviados: 1 });
    expect(f.uso.at(-2)).toEqual({ semana: '2026-12-07', publicadas: 2, bloqueios: 0, pdfsEnviados: 1 });
    expect(f.uso.reduce((t, u) => t + u.bloqueios, 0)).toBe(3);
  });

  it('empresa de antes da Etapa 7 (sem assinatura): status pelas lojas', async () => {
    await db.doc(`assinaturas/${org}`).delete();
    await db.doc(`orgs/${org}/lojas/${loja1}`).update({ 'assinatura.status': 'ativa' });
    expect((await fichaDaEmpresa(admin(), { org })).status).toBe('ativa');
    const { ficha } = await acao({ acao: 'suspender' });
    expect(ficha.historico).toEqual([expect.objectContaining({ de: 'ativa', para: 'suspensa' })]);
  });
});

describe('o admin não vê dados de funcionários', () => {
  beforeEach(montar);
  it('nenhuma resposta do painel traz nome, função, CPF, telefone, e-mail de quem não é dono ou escala', async () => {
    const respostas = [
      await visaoGeral(admin()),
      await listarEmpresas(admin()),
      await fichaDaEmpresa(admin(), { org }),
      await acao({ acao: 'desconto', percentual: 10, ate: '2027-01-31' }),
      await acao({ acao: 'reenviarConvite' }),
      await saudeDasFuncoes(admin()),
    ];
    const texto = JSON.stringify(respostas);
    for (const s of SENSIVEIS) expect(texto, `apareceu "${s}"`).not.toContain(s);
    // Nem os ids dos colaboradores (c0, b1...) aparecem como chave ou valor.
    expect(texto).not.toMatch(/"(c\d+|b\d|saiu)"/);
  });
});

describe('saúde das funções', () => {
  beforeEach(montar);
  it('sem fonte (emulador): avisa que não há registro; com fonte: erros em 24 h e 7 dias; fonte com falha: avisa', async () => {
    expect(await saudeDasFuncoes(admin())).toMatchObject({ disponivel: false, ultimas24h: {} });
    const pedidos: number[] = [];
    const saude = { errosPorFuncao: async (inicio: Date, fim: Date) => { pedidos.push((fim.getTime() - inicio.getTime()) / 3600e3); return pedidos.length === 1 ? { publicarSemana: 2 } : { publicarSemana: 5, gerarPdfs: 1 }; } };
    expect(await saudeDasFuncoes(admin({ saude }))).toEqual({ disponivel: true, ultimas24h: { publicarSemana: 2 }, ultimos7dias: { publicarSemana: 5, gerarPdfs: 1 } });
    expect(pedidos).toEqual([24, 168]);
    const quebrada = { errosPorFuncao: async () => { throw new Error('fora do ar'); } };
    expect(await saudeDasFuncoes(admin({ saude: quebrada }))).toMatchObject({ disponivel: false, mensagem: expect.stringContaining('Monitoring') });
  });
});
