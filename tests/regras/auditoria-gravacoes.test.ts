// Auditoria antes do prod, frente 2 (gravações x regras): testes das regras no emulador.
// Relatório: docs/auditoria-pre-prod/relatorio.md, seção "Frente 2 – Gravações".
//
// Os testes "ACHADO" reproduzem um problema: passam HOJE, mostrando a gravação que não deveria ser
// aceita. Quando a correção entrar, eles devem ser invertidos (assertSucceeds → assertFails).
// Os testes "OK" conferem gravações e apagamentos que já são recusados e que nenhum outro teste cobria.
import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { deleteObject, ref } from 'firebase/storage';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PUBLICADA, SEMANA, colaborador, criarAmbiente, linha, semear } from './ambiente.js';

let amb: RulesTestEnvironment;
beforeAll(async () => { amb = await criarAmbiente(); });
beforeEach(async () => { await semear(amb); });
afterAll(async () => { await amb.cleanup(); });

const db = (uid: string, claims: Record<string, unknown> = {}) => amb.authenticatedContext(uid, claims).firestore();
const L = (loja: string, resto = '') => `orgs/A/lojas/${loja}${resto}`;
const ADMIN = { admin: true, firebase: { sign_in_provider: 'password', sign_in_second_factor: 'totp' } };
type Banco = ReturnType<ReturnType<RulesTestEnvironment['authenticatedContext']>['firestore']>;
/** Grava como o servidor gravaria (sem passar pelas regras). */
const semRegras = (f: (d: Banco) => Promise<unknown>) => amb.withSecurityRulesDisabled(async c => { await f(c.firestore()); });
const T = { tipo: 'TURNO', turnoId: 'sh_m' };
const F = { tipo: 'FOLGA', turnoId: '' };

describe('CORRIGIDO 2.1 (parte do banco): o dia da linha só aceita tipo, turno, a marca de mudança à mão e o setor do dia', () => {
  it('recusa 6 turnos com "ferias: true" em um deles (as férias vêm da caixa Férias, gravada pelo servidor)', async () => {
    // O servidor também tira a marca ao montar a entrada do motor: functions/testes/auditoria-gravacoes.test.ts, CORRIGIDO 2.1.
    const dias = [T, T, T, T, T, { ...T, ferias: true }, F];
    await assertFails(setDoc(doc(db('ger1'), L('loja1', `/semanas/${SEMANA}/linhas/ana`)), { ...linha(2, 'ger1'), dias }));
  });
  it('recusa a marca também na ausência e com "ferias: false"', async () => {
    for (const marca of [{ tipo: 'AUSENCIA', turnoId: '', ferias: true }, { ...T, ferias: false }]) {
      await assertFails(setDoc(doc(db('ger1'), L('loja1', `/semanas/${SEMANA}/linhas/ana`)), { ...linha(2, 'ger1'), dias: [marca, F, F, F, F, F, F] }));
    }
  });
  it('recusa qualquer outro campo dentro do dia, e "manual" que não é verdadeiro ou falso', async () => {
    for (const dia of [{ ...T, qualquer: { coisa: 1 } }, { ...T, manual: 'sim' }]) {
      await assertFails(setDoc(doc(db('ger1'), L('loja1', `/semanas/${SEMANA}/linhas/ana`)), { ...linha(2, 'ger1'), dias: [dia, F, F, F, F, F, F] }));
    }
  });
  it('o setor do dia (folguista escalado num setor): texto curto passa; outro tipo ou texto longo não', async () => {
    const caminho = doc(db('ger1'), L('loja1', `/semanas/${SEMANA}/linhas/ana`));
    for (const setorId of [7, 'x'.repeat(61)]) {
      await assertFails(setDoc(caminho, { ...linha(2, 'ger1'), dias: [{ ...T, manual: true, setorId }, F, F, F, F, F, F] }));
    }
    await assertSucceeds(setDoc(caminho, { ...linha(2, 'ger1'), dias: [{ ...T, manual: true, setorId: 'caixa' }, F, F, F, F, F, F] }));
  });
  it('(OK: o que o app grava continua passando: turno, folga, ausência e a marca "manual")', async () => {
    const dias = [T, { ...T, manual: true }, { tipo: 'AUSENCIA', turnoId: '', manual: false }, F, F, F, F];
    await assertSucceeds(setDoc(doc(db('ger1'), L('loja1', `/semanas/${SEMANA}/linhas/ana`)), { ...linha(2, 'ger1'), dias }));
  });
});

// 2.2 corrigido no servidor: ao publicar, a linha de quem não está na equipe ativa recusa a publicação
// (functions/testes/auditoria-gravacoes.test.ts, CORRIGIDO 2.2). As regras continuam aceitando estas
// gravações por desenho: conferir a pessoa custaria um get() a mais por linha, e o servidor é o lugar certo.
describe('POR DESENHO 2.2 (parte do banco): a linha da semana não confere se a pessoa existe e está na equipe', () => {
  it('gerente grava linha de um id sem cadastro na loja', async () => {
    await assertSucceeds(setDoc(doc(db('ger1'), L('loja1', `/semanas/${SEMANA}/linhas/fantasma`)), linha(1, 'ger1')));
  });
  it('gerente desliga a pessoa, grava a linha dela e depois a põe de volta na equipe (os botões Desligar e "Voltar para a equipe")', async () => {
    const g = db('ger1');
    await assertSucceeds(setDoc(doc(g, L('loja1', '/colaboradores/ana')), { ...colaborador, ativo: false }));
    await assertSucceeds(setDoc(doc(g, L('loja1', `/semanas/${SEMANA}/linhas/ana`)), { ...linha(2, 'ger1'), dias: [T, T, T, T, T, T, F] }));
    await assertSucceeds(setDoc(doc(g, L('loja1', '/colaboradores/ana')), { ...colaborador, ativo: true }));
  });
});

describe('ACHADO 2.3 (parte do banco): cadastro e configuração aceitam campos sem tipo nem tamanho conferidos', () => {
  it('cadastro: função como mapa ou com 100 mil letras, setor número, turno lista, histórico em texto', async () => {
    const g = db('ger1');
    await assertSucceeds(setDoc(doc(g, L('loja1', '/colaboradores/x1')), { ...colaborador, funcao: { a: 1 }, setor: 123, turnoPadrao: ['manha'] }));
    await assertSucceeds(setDoc(doc(g, L('loja1', '/colaboradores/x2')), { ...colaborador, funcao: 'x'.repeat(100_000) }));
    await assertSucceeds(setDoc(doc(g, L('loja1', '/colaboradores/x3')), {
      ...colaborador, diasSeguidosAntes: 'muitos', domingosSeguidosAntes: -5, semanaDoHistorico: 42, consentimentoWhatsApp: false, historicoLojas: ['lixo', 1, {}],
    }));
  });
  it('configuração: o supervisor troca o pacote de regras, apaga o histórico e grava turnos e feriados em qualquer formato', async () => {
    const dias = Array.from({ length: 7 }, () => 'qualquer coisa');
    await assertSucceeds(setDoc(doc(db('sup_a'), L('loja1', '/config/atual')), {
      dias, turnos: [{ id: 1 }, 'turno'], modo: 'unico', setores: [42], feriados: 'nenhum',
      pacoteRegras: 'qualquer-um', anteciparFase40h: 'sim', convencao: { x: 1 }, historico: [],
    }));
  });
});

describe('ACHADO 2.5 (parte do banco): apagar o grupo não olha os pedidos de cobertura em aberto', () => {
  it('dono apaga o grupo com um pedido pendente entre as duas lojas dele', async () => {
    await semRegras(d => setDoc(doc(d, 'orgs/A/grupos/g1'), { nome: 'Grupo', lojas: ['loja1', 'loja2'] }));
    // c1 (ambiente.ts) é um pedido de loja1 para loja2, status "pedida".
    await assertSucceeds(deleteDoc(doc(db('dono_a'), 'orgs/A/grupos/g1')));
    // O servidor aprova depois mesmo assim: functions/testes/auditoria-gravacoes.test.ts, ACHADO 2.5.
  });
});

describe('ACHADO 2.6: o banco aceita registros soltos (sem a pessoa ou fora do calendário)', () => {
  it('CPF e celular de um id que não tem cadastro na loja', async () => {
    await assertSucceeds(setDoc(doc(db('ger1'), L('loja1', '/documentos/ninguem')), { telefone: '81990000002' }));
  });
  it('semana com id que não é segunda-feira, ou com data impossível', async () => {
    const novo = { status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' };
    await assertSucceeds(setDoc(doc(db('ger1'), L('loja1', '/semanas/2026-12-15')), novo)); // terça
    await assertSucceeds(setDoc(doc(db('ger1'), L('loja1', '/semanas/0000-99-99')), novo));
    // E aceita linha nela.
    await assertSucceeds(setDoc(doc(db('ger1'), L('loja1', '/semanas/2026-12-15/linhas/ana')), linha(1, 'ger1')));
  });
  it('rascunho aceita qualquer pacoteUsado (o servidor troca ao publicar)', async () => {
    await assertSucceeds(updateDoc(doc(db('ger1'), L('loja1', `/semanas/${SEMANA}`)), { pacoteUsado: { lixo: true } }));
  });
});

describe('Pergunta da frente 2: dá para causar o achado 1.2 de propósito?', () => {
  it('gerente da loja2 lê o id de uma pessoa da loja1 numa cobertura e cria na loja2 um cadastro com esse id', async () => {
    await semRegras(d => updateDoc(doc(d, 'orgs/A/coberturas/c1'), { colaboradorId: 'id-da-loja1', dia: '2026-12-19' }));
    const lidas = await assertSucceeds(getDocs(query(collection(db('ger2'), 'orgs/A/coberturas'), where('lojaDestino', '==', 'loja2'))));
    const id = String(lidas.docs[0]?.get('colaboradorId'));
    expect(id).toBe('id-da-loja1');
    // O app não deixa escolher o id (apps/web/src/dados/equipe.ts:36 e :54), mas o banco aceita o id que vier.
    await assertSucceeds(setDoc(doc(db('ger2'), L('loja2', `/colaboradores/${id}`)), { ...colaborador, nome: 'Outra pessoa' }));
  });
});

describe('OK: o que só o servidor grava continua fechado (caixas que nenhum teste cobria)', () => {
  it('ninguém apaga acesso (members), nem o dono', async () => {
    for (const uid of ['dono_a', 'ger1']) {
      await assertFails(deleteDoc(doc(db(uid), 'orgs/A/members/ger1')));
      await assertFails(deleteDoc(doc(db(uid), `orgs/A/members/${uid}`)));
    }
  });
  it('assinaturas, admins e webhookEvents: nem o dono nem o admin com duas etapas leem, gravam ou apagam pelo navegador', async () => {
    for (const c of [db('dono_a'), db('admin', ADMIN)]) {
      for (const caminho of ['assinaturas/A', 'admins/admin', 'webhookEvents/e1']) {
        await assertFails(setDoc(doc(c, caminho), { status: 'isenta', codigos: [] }));
        await assertFails(deleteDoc(doc(c, caminho)));
        await assertFails(getDoc(doc(c, caminho)));
      }
      await assertFails(updateDoc(doc(c, 'assinaturas/A'), { status: 'isenta' }));
    }
  });
  it('semana: ninguém apaga (rascunho ou publicada) nem muda versão, autor ou status pelo navegador', async () => {
    const d = db('dono_a');
    await assertFails(deleteDoc(doc(d, L('loja1', `/semanas/${SEMANA}`))));
    await assertFails(deleteDoc(doc(d, L('loja1', `/semanas/${PUBLICADA}`))));
    await assertFails(updateDoc(doc(d, L('loja1', `/semanas/${SEMANA}`)), { versao: 5 }));
    await assertFails(updateDoc(doc(d, L('loja1', `/semanas/${SEMANA}`)), { criadaPor: 'outro' }));
    await assertFails(updateDoc(doc(d, L('loja1', `/semanas/${SEMANA}`)), { publicadaPor: 'dono_a' }));
    await assertFails(setDoc(doc(d, L('loja1', '/semanas/2027-03-01')), { status: 'rascunho', versao: 2, pacoteUsado: '', publicadaPor: '' }));
    await assertFails(setDoc(doc(d, L('loja1', '/semanas/2027-03-01')), { status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '', motivoReabertura: 'x' }));
  });
  it('linha: não grava em semana que não existe; leitura e outra loja não apagam', async () => {
    await assertFails(setDoc(doc(db('ger1'), L('loja1', '/semanas/2027-03-01/linhas/ana')), linha(1, 'ger1')));
    await assertFails(deleteDoc(doc(db('leit1'), L('loja1', `/semanas/${SEMANA}/linhas/ana`))));
    await assertFails(deleteDoc(doc(db('ger2'), L('loja1', `/semanas/${SEMANA}/linhas/ana`))));
    await assertFails(deleteDoc(doc(db('ger3'), L('loja3', `/semanas/${SEMANA}/linhas/ana`)))); // loja suspensa
  });
  it('configuração: ninguém apaga; gerente, leitura e loja suspensa não gravam', async () => {
    const config = { dias: Array.from({ length: 7 }, () => ({})), turnos: [], modo: 'unico', setores: [] };
    for (const uid of ['dono_a', 'sup_a']) await assertFails(deleteDoc(doc(db(uid), L('loja1', '/config/atual'))));
    await assertFails(setDoc(doc(db('leit1'), L('loja1', '/config/atual')), config));
    await assertFails(setDoc(doc(db('dono_a'), L('loja3', '/config/atual')), config));
    await assertFails(setDoc(doc(db('sup_a'), L('loja1', '/config/atual')), { ...config, extra: 1 }));
  });
  it('grupos: só o dono grava e apaga', async () => {
    await semRegras(d => setDoc(doc(d, 'orgs/A/grupos/g1'), { nome: 'Grupo', lojas: ['loja1'] }));
    for (const uid of ['sup_a', 'ger1', 'leit1']) {
      await assertFails(setDoc(doc(db(uid), 'orgs/A/grupos/g2'), { nome: 'x', lojas: ['loja1'] }));
      await assertFails(deleteDoc(doc(db(uid), 'orgs/A/grupos/g1')));
    }
    await assertFails(setDoc(doc(db('dono_b'), 'orgs/A/grupos/g2'), { nome: 'x', lojas: [] }));
  });
  it('documentos: supervisor, leitura e outra loja não gravam nem apagam', async () => {
    for (const [uid, loja] of [['sup_a', 'loja1'], ['leit1', 'loja1'], ['ger2', 'loja1'], ['ger3', 'loja3']] as const) {
      await assertFails(setDoc(doc(db(uid), L(loja, '/documentos/ana')), { telefone: '81990000003' }));
      await assertFails(deleteDoc(doc(db(uid), L(loja, '/documentos/ana'))));
    }
    await assertFails(setDoc(doc(db('ger1'), L('loja1', '/documentos/ana')), { telefone: '81990000003', nome: 'Ana' }));
    await assertFails(setDoc(doc(db('ger1'), L('loja1', '/documentos/ana')), {}));
  });
  it('regras, feriados e convenções: quem não é admin não apaga', async () => {
    for (const caminho of ['regras/2026-12-42h', 'feriados/nacional_2026', 'convencoes/x']) {
      await assertFails(deleteDoc(doc(db('dono_a'), caminho)));
      await assertFails(deleteDoc(doc(db('admin', { admin: true }), caminho))); // admin sem duas etapas
    }
  });
  it('PDF no Storage: nem o dono apaga', async () => {
    await assertFails(deleteObject(ref(amb.authenticatedContext('dono_a').storage(), 'orgs/A/lojas/loja1/pdf/2026-12-14.pdf')));
  });
});
