// Testes das regras de acesso no emulador. Os 9 primeiros blocos são os testes de isolamento
// pedidos na Etapa 2; os seguintes conferem o formato do que o navegador pode gravar.
import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, Timestamp, updateDoc, where } from 'firebase/firestore';
import { getBytes, ref, uploadString } from 'firebase/storage';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cpfValido, digitosVerificadoresCpf } from '@escalafacil/motor';
import { CPF_BIA, PUBLICADA, SEMANA, colaborador, criarAmbiente, cpfDeTeste, linha, semear } from './ambiente.js';

let amb: RulesTestEnvironment;
beforeAll(async () => { amb = await criarAmbiente(); });
beforeEach(async () => { await semear(amb); });
afterAll(async () => { await amb.cleanup(); });

const db = (uid: string | null, claims: Record<string, unknown> = {}) =>
  (uid ? amb.authenticatedContext(uid, claims) : amb.unauthenticatedContext()).firestore();
const L = (loja: string, resto = '') => `orgs/A/lojas/${loja}${resto}`;
/** Token de quem entrou com o segundo fator (aplicativo autenticador). */
const DUAS_ETAPAS = { firebase: { sign_in_provider: 'password', sign_in_second_factor: 'totp' } };
const ADMIN = { admin: true, ...DUAS_ETAPAS };

describe('1. gerente da loja 1 não lê nem escreve na loja 2', () => {
  it('lê e escreve na própria loja', async () => {
    const g = db('ger1');
    await assertSucceeds(getDoc(doc(g, L('loja1'))));
    await assertSucceeds(getDocs(collection(g, L('loja1', '/colaboradores'))));
    await assertSucceeds(setDoc(doc(g, L('loja1', '/colaboradores/bia')), { ...colaborador, nome: 'Bia' }));
  });
  it('não lê a loja 2', async () => {
    const g = db('ger1');
    await assertFails(getDoc(doc(g, L('loja2'))));
    await assertFails(getDocs(collection(g, L('loja2', '/colaboradores'))));
    await assertFails(getDoc(doc(g, L('loja2', `/semanas/${SEMANA}/linhas/ana`))));
    await assertFails(getDoc(doc(g, L('loja2', `/resumos/${SEMANA}`))));
  });
  it('não escreve na loja 2', async () => {
    const g = db('ger1');
    await assertFails(setDoc(doc(g, L('loja2', '/colaboradores/bia')), { ...colaborador, nome: 'Bia' }));
    await assertFails(setDoc(doc(g, L('loja2', `/semanas/${SEMANA}/linhas/ana`)), linha(2, 'ger1')));
  });
  it('não baixa o PDF da loja 2; nem o da própria loja direto do Storage (só por link assinado)', async () => {
    const st = amb.authenticatedContext('ger1').storage();
    await assertFails(getBytes(ref(st, 'orgs/A/lojas/loja2/pdf/2026-12-14.pdf')));
    await assertFails(getBytes(ref(st, 'orgs/A/lojas/loja1/pdf/2026-12-14.pdf')));
    await assertFails(getBytes(ref(amb.authenticatedContext('dono_a').storage(), 'orgs/A/lojas/loja1/pdf/2026-12-14.pdf')));
  });
});

describe('2. membro desativado perde o acesso', () => {
  it('não lê nem escreve na loja da lista dele', async () => {
    const d = db('desligado');
    await assertFails(getDoc(doc(d, 'orgs/A')));
    await assertFails(getDoc(doc(d, L('loja1'))));
    await assertFails(getDocs(collection(d, L('loja1', '/colaboradores'))));
    await assertFails(setDoc(doc(d, L('loja1', `/semanas/${SEMANA}/linhas/ana`)), linha(2, 'desligado')));
    await assertFails(getBytes(ref(amb.authenticatedContext('desligado').storage(), 'orgs/A/lojas/loja1/pdf/2026-12-14.pdf')));
  });
});

describe('2b. desativar corta o acesso na hora', () => {
  it('o gerente lê e grava; o servidor desativa; a próxima leitura e gravação já falham', async () => {
    const g = db('ger1');
    await assertSucceeds(getDoc(doc(g, L('loja1', `/semanas/${SEMANA}/linhas/ana`))));
    await assertSucceeds(setDoc(doc(g, L('loja1', `/semanas/${SEMANA}/linhas/ana`)), linha(2, 'ger1')));
    await amb.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), 'orgs/A/members/ger1'), { ativo: false }));
    await assertFails(getDoc(doc(g, L('loja1', `/semanas/${SEMANA}/linhas/ana`))));
    await assertFails(setDoc(doc(g, L('loja1', `/semanas/${SEMANA}/linhas/ana`)), linha(3, 'ger1')));
    await assertFails(getBytes(ref(amb.authenticatedContext('ger1').storage(), 'orgs/A/lojas/loja1/pdf/2026-12-14.pdf')));
  });
});

describe('3. ninguém muda o próprio papel ou a lista de lojas', () => {
  it('gerente não vira dono nem ganha loja', async () => {
    const g = db('ger1');
    await assertFails(updateDoc(doc(g, 'orgs/A/members/ger1'), { papel: 'dono' }));
    await assertFails(updateDoc(doc(g, 'orgs/A/members/ger1'), { lojas: ['loja1', 'loja2'] }));
  });
  it('nem o dono grava acessos pelo navegador (só o servidor)', async () => {
    const d = db('dono_a');
    await assertFails(updateDoc(doc(d, 'orgs/A/members/dono_a'), { lojas: ['x'] }));
    await assertFails(updateDoc(doc(d, 'orgs/A/members/ger1'), { papel: 'supervisor' }));
    await assertFails(setDoc(doc(d, 'orgs/A/members/novo'), { nome: 'n', email: 'n@x', papel: 'dono', lojas: [], ativo: true }));
  });
  it('quem não é membro não se cadastra sozinho', async () => {
    await assertFails(setDoc(doc(db('intruso'), 'orgs/A/members/intruso'), { nome: 'i', email: 'i@x', papel: 'dono', lojas: [], ativo: true }));
  });
  it('cada um lê o próprio acesso; só o dono lê os dos outros', async () => {
    await assertSucceeds(getDoc(doc(db('ger1'), 'orgs/A/members/ger1')));
    await assertFails(getDoc(doc(db('ger1'), 'orgs/A/members/ger2')));
    await assertSucceeds(getDoc(doc(db('dono_a'), 'orgs/A/members/ger2')));
  });
  it('no login, cada um acha só as próprias empresas (consulta por todas as empresas)', async () => {
    const minhas = await assertSucceeds(getDocs(query(collectionGroup(db('ger1'), 'members'), where('uid', '==', 'ger1'))));
    if (minhas.size !== 1 || minhas.docs[0]?.ref.path !== 'orgs/A/members/ger1') throw new Error('esperava só orgs/A/members/ger1');
    await assertFails(getDocs(query(collectionGroup(db('ger1'), 'members'), where('uid', '==', 'ger2'))));
    await assertFails(getDocs(collectionGroup(db('ger1'), 'members')));
    await assertFails(getDocs(query(collectionGroup(db('dono_b'), 'members'), where('uid', '==', 'dono_a'))));
    await assertFails(getDocs(query(collectionGroup(db(null), 'members'), where('uid', '==', 'ger1'))));
  });
});

describe('4. semana publicada não aceita escrita pelo navegador', () => {
  it('linhas da semana publicada não mudam', async () => {
    const g = db('ger1');
    await assertFails(setDoc(doc(g, L('loja1', `/semanas/${PUBLICADA}/linhas/ana`)), linha(2, 'ger1')));
    await assertFails(setDoc(doc(g, L('loja1', `/semanas/${PUBLICADA}/linhas/bia`)), linha(1, 'ger1')));
    await assertFails(deleteDoc(doc(g, L('loja1', `/semanas/${PUBLICADA}/linhas/ana`))));
  });
  it('não volta para rascunho nem publica pelo navegador', async () => {
    const d = db('dono_a');
    await assertFails(updateDoc(doc(d, L('loja1', `/semanas/${PUBLICADA}`)), { status: 'rascunho' }));
    await assertFails(updateDoc(doc(d, L('loja1', `/semanas/${SEMANA}`)), { status: 'publicada' }));
    await assertFails(setDoc(doc(d, L('loja1', '/semanas/2026-12-21')), { status: 'publicada', versao: 1, pacoteUsado: '', publicadaPor: 'dono_a' }));
  });
  it('o retrato da configuração (turnos congelados) só o servidor grava', async () => {
    const d = db('dono_a');
    const retrato = { turnos: [] };
    await assertFails(updateDoc(doc(d, L('loja1', `/semanas/${PUBLICADA}`)), { retrato }));
    await assertFails(updateDoc(doc(d, L('loja1', `/semanas/${SEMANA}`)), { retrato }));
    await assertFails(setDoc(doc(d, L('loja1', '/semanas/2026-12-21')), { status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '', retrato }));
    // Semana reaberta: nem trocar nem tirar os horários guardados pelo navegador.
    const reaberta = { status: 'rascunho', versao: 2, pacoteUsado: '', publicadaPor: '' };
    await amb.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), L('loja1', '/semanas/2026-12-28')), { ...reaberta, retrato }));
    await assertFails(setDoc(doc(d, L('loja1', '/semanas/2026-12-28')), reaberta));
    await assertFails(updateDoc(doc(d, L('loja1', '/semanas/2026-12-28')), { retrato: { turnos: [{ id: 'x' }] } }));
  });
  it('rascunho novo guarda quando (hora do servidor) e quem criou; não aceita hora nem autor inventados', async () => {
    const g = db('ger1');
    const novo = { status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' };
    await assertSucceeds(setDoc(doc(g, L('loja1', '/semanas/2027-02-01')), { ...novo, criadaEm: serverTimestamp(), criadaPor: 'ger1' }));
    await assertFails(setDoc(doc(g, L('loja1', '/semanas/2027-02-08')), { ...novo, criadaEm: Timestamp.fromDate(new Date('2027-01-01')), criadaPor: 'ger1' }));
    await assertFails(setDoc(doc(g, L('loja1', '/semanas/2027-02-15')), { ...novo, criadaEm: serverTimestamp(), criadaPor: 'dono_a' }));
  });
  it('a semana em rascunho aceita a linha', async () => {
    await assertSucceeds(setDoc(doc(db('ger1'), L('loja1', `/semanas/${SEMANA}/linhas/ana`)), linha(2, 'ger1')));
  });
});

describe('5. loja suspensa recusa escrita e as outras aceitam', () => {
  it('na loja suspensa, nem o dono grava; ler continua permitido', async () => {
    for (const uid of ['ger3', 'dono_a']) {
      const c = db(uid);
      await assertFails(setDoc(doc(c, L('loja3', `/semanas/${SEMANA}/linhas/ana`)), linha(2, uid)));
      await assertFails(setDoc(doc(c, L('loja3', '/colaboradores/bia')), { ...colaborador, nome: 'Bia' }));
      await assertFails(setDoc(doc(c, L('loja3', '/semanas/2026-12-21')), { status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' }));
      await assertSucceeds(getDoc(doc(c, L('loja3', `/semanas/${SEMANA}/linhas/ana`))));
    }
  });
  it('as outras lojas da mesma empresa seguem normais', async () => {
    await assertSucceeds(setDoc(doc(db('ger1'), L('loja1', `/semanas/${SEMANA}/linhas/ana`)), linha(2, 'ger1')));
    await assertSucceeds(setDoc(doc(db('ger2'), L('loja2', `/semanas/${SEMANA}/linhas/ana`)), linha(2, 'ger2')));
    await assertSucceeds(setDoc(doc(db('dono_a'), L('loja2', '/colaboradores/bia')), { ...colaborador, nome: 'Bia' }));
  });
});

describe('6. papel leitura não escreve', () => {
  it('vê escalas; o PDF baixa por link assinado (testado nas funções), não direto do Storage', async () => {
    const l = db('leit1');
    await assertSucceeds(getDoc(doc(l, L('loja1', `/semanas/${PUBLICADA}/linhas/ana`))));
    await assertFails(getBytes(ref(amb.authenticatedContext('leit1').storage(), 'orgs/A/lojas/loja1/pdf/2026-12-14.pdf')));
  });
  it('não grava linha, semana, colaborador nem configuração', async () => {
    const l = db('leit1');
    await assertFails(setDoc(doc(l, L('loja1', `/semanas/${SEMANA}/linhas/ana`)), linha(2, 'leit1')));
    await assertFails(setDoc(doc(l, L('loja1', '/semanas/2026-12-21')), { status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' }));
    await assertFails(setDoc(doc(l, L('loja1', '/colaboradores/bia')), { ...colaborador, nome: 'Bia' }));
    await assertFails(setDoc(doc(l, L('loja1', '/config/atual')), { dias: [], turnos: [], modo: 'unico', setores: [] }));
  });
});

describe('7. ninguém grava coberturas, jornadas, resumos, publicações, envios ou auditoria pelo navegador', () => {
  const caixasDoServidor = [
    'orgs/A/coberturas/c2', 'orgs/A/coberturas/c1', 'orgs/A/jornadas/ana_2026-12-21', 'orgs/A/disponibilidade/loja1_2026-12-14',
    'orgs/A/auditoria/a2', 'orgs/A/consultasCpf/ger1', L('loja1', `/resumos/${SEMANA}`), L('loja1', '/publicacoes/p2'), L('loja1', '/publicacoes/p1'),
    L('loja1', '/envios/e1'), L('loja1', '/envios/novo'),
    'orgs/A', L('loja1'),
  ];
  it.each(['dono_a', 'sup_a', 'ger1'])('%s não grava nem apaga', async uid => {
    const c = db(uid);
    for (const caminho of caixasDoServidor) {
      await assertFails(setDoc(doc(c, caminho), { status: 'aprovada', lojaBase: 'loja1', assinatura: { status: 'ativa', plano: 'x' } }));
      await assertFails(deleteDoc(doc(c, caminho)));
    }
  });
  it('consultas de CPF do dia: nem a própria pessoa nem o dono leem', async () => {
    for (const uid of ['ger1', 'dono_a']) await assertFails(getDoc(doc(db(uid), 'orgs/A/consultasCpf/ger1')));
  });
  it('ninguém muda plano nem status da assinatura (nem reativa loja suspensa)', async () => {
    for (const uid of ['dono_a', 'sup_a', 'ger1', 'ger3']) {
      const c = db(uid);
      await assertFails(updateDoc(doc(c, L('loja3')), { 'assinatura.status': 'ativa' }));
      await assertFails(updateDoc(doc(c, L('loja1')), { 'assinatura.plano': 'gratis' }));
      await assertFails(updateDoc(doc(c, L('loja1')), { 'assinatura.status': 'suspensa' }));
      await assertFails(updateDoc(doc(c, 'orgs/A'), { modoEquipe: 'compartilhada' }));
    }
  });
  it('nem o PDF no Storage', async () => {
    await assertFails(uploadString(ref(amb.authenticatedContext('dono_a').storage(), 'orgs/A/lojas/loja1/pdf/novo.pdf'), 'x'));
  });
});

describe('7b. registro de envios: quem acessa a loja lê; outra loja não', () => {
  it('dono, supervisor, gerente e leitura da loja leem; gerente de outra loja, desligado e sem login não', async () => {
    for (const uid of ['dono_a', 'sup_a', 'ger1', 'leit1']) await assertSucceeds(getDoc(doc(db(uid), L('loja1', '/envios/e1'))));
    for (const uid of ['ger2', 'desligado', 'dono_b', null]) await assertFails(getDoc(doc(db(uid), L('loja1', '/envios/e1'))));
  });
});

describe('8. pessoa sem login não lê nada', () => {
  it.each([
    'orgs/A', 'orgs/A/members/dono_a', L('loja1'), L('loja1', '/colaboradores/ana'), L('loja1', `/semanas/${SEMANA}`),
    L('loja1', `/semanas/${SEMANA}/linhas/ana`), L('loja1', `/resumos/${SEMANA}`), L('loja1', '/publicacoes/p1'),
    'orgs/A/coberturas/c1', 'orgs/A/jornadas/ana_2026-12-14', 'orgs/A/auditoria/a1', 'regras/2026-12-42h', 'feriados/nacional_2026',
  ])('%s', async caminho => {
    await assertFails(getDoc(doc(db(null), caminho)));
  });
  it('nem o PDF', async () => {
    await assertFails(getBytes(ref(amb.unauthenticatedContext().storage(), 'orgs/A/lojas/loja1/pdf/2026-12-14.pdf')));
  });
});

describe('9. empresa A não enxerga empresa B', () => {
  it('dono da A não lê nem grava na B', async () => {
    const d = db('dono_a');
    await assertFails(getDoc(doc(d, 'orgs/B')));
    await assertFails(getDoc(doc(d, 'orgs/B/lojas/loja1')));
    await assertFails(getDocs(collection(d, 'orgs/B/lojas/loja1/colaboradores')));
    await assertFails(getDoc(doc(d, 'orgs/B/members/dono_b')));
    await assertFails(setDoc(doc(d, 'orgs/B/lojas/loja1/colaboradores/x'), colaborador));
  });
  it('dono da B não lê nada da A, mesmo com loja de mesmo nome', async () => {
    const d = db('dono_b');
    await assertSucceeds(getDoc(doc(d, 'orgs/B/lojas/loja1')));
    for (const caminho of [
      'orgs/A', 'orgs/A/members/dono_a', 'orgs/A/coberturas/c1', 'orgs/A/jornadas/ana_2026-12-14', 'orgs/A/auditoria/a1',
      L('loja1'), L('loja1', '/colaboradores/ana'), L('loja1', `/semanas/${SEMANA}`), L('loja1', `/semanas/${SEMANA}/linhas/ana`),
      L('loja1', `/resumos/${SEMANA}`), L('loja1', '/publicacoes/p1'),
    ]) await assertFails(getDoc(doc(d, caminho)));
    await assertFails(getDocs(collection(d, L('loja1', '/colaboradores'))));
    await assertFails(getDocs(collection(d, 'orgs/A/members')));
    await assertFails(getBytes(ref(amb.authenticatedContext('dono_b').storage(), 'orgs/A/lojas/loja1/pdf/2026-12-14.pdf')));
  });
});

describe('9b. cobertura: as duas lojas envolvidas veem, as outras não', () => {
  it('o gerente da loja que recebe acha quem vem; a de fora não', async () => {
    const de = (uid: string, loja: string) => getDocs(query(collection(db(uid), 'orgs/A/coberturas'), where('lojaDestino', '==', loja)));
    await assertSucceeds(de('ger2', 'loja2'));
    await assertSucceeds(getDoc(doc(db('ger1'), 'orgs/A/coberturas/c1')));
    await assertFails(de('ger3', 'loja2'));
    await assertFails(getDoc(doc(db('ger3'), 'orgs/A/coberturas/c1')));
    await assertFails(getDoc(doc(db('ger2'), L('loja1', '/colaboradores/ana')))); // ver quem vem não abre a equipe da outra loja
  });
});

describe('9c. férias: quem acessa a loja lê; ninguém grava pelo navegador', () => {
  const ferias = { colaboradorId: 'ana', inicio: '2027-01-04', fim: '2027-01-20', criadaPor: 'ger1' };
  it('lê só as da própria loja', async () => {
    for (const uid of ['dono_a', 'sup_a', 'ger1', 'leit1']) await assertSucceeds(getDocs(query(collection(db(uid), L('loja1', '/ferias')), where('fim', '>=', '2026-01-01'))));
    for (const uid of ['ger2', 'desligado', 'dono_b']) await assertFails(getDocs(collection(db(uid), L('loja1', '/ferias'))));
  });
  it('nem o dono cria, muda ou apaga', async () => {
    for (const uid of ['dono_a', 'ger1']) {
      await assertFails(setDoc(doc(db(uid), L('loja1', '/ferias/nova')), ferias));
      await assertFails(updateDoc(doc(db(uid), L('loja1', '/ferias/f1')), { fim: '2027-02-01' }));
      await assertFails(deleteDoc(doc(db(uid), L('loja1', '/ferias/f1'))));
    }
  });
});

describe('10. jornada (horas em outras lojas) só o dono lê direto', () => {
  it('o gerente e o supervisor da loja da pessoa não leem a jornada, que tem horário e loja da outra', async () => {
    await assertSucceeds(getDoc(doc(db('dono_a'), 'orgs/A/jornadas/ana_2026-12-14')));
    for (const uid of ['ger1', 'sup_a', 'leit1', 'ger2']) await assertFails(getDoc(doc(db(uid), 'orgs/A/jornadas/ana_2026-12-14')));
    await assertFails(getDocs(collection(db('ger1'), 'orgs/A/jornadas')));
  });
});

describe('11. CPF e celular: só o dono e o gerente da loja veem', () => {
  // O documento só é aceito de quem tem cadastro na loja (achado 2.6).
  beforeEach(async () => {
    await amb.withSecurityRulesDisabled(async c => {
      for (const id of ['bia', 'caio']) await setDoc(doc(c.firestore(), L('loja1', `/colaboradores/${id}`)), { ...colaborador, nome: id });
    });
  });
  it('dono e gerente da loja leem e gravam', async () => {
    for (const uid of ['dono_a', 'ger1']) {
      await assertSucceeds(getDoc(doc(db(uid), L('loja1', '/documentos/ana'))));
      await assertSucceeds(getDocs(collection(db(uid), L('loja1', '/documentos'))));
      await assertSucceeds(setDoc(doc(db(uid), L('loja1', '/documentos/bia')), { cpf: CPF_BIA }));
      await assertSucceeds(setDoc(doc(db(uid), L('loja1', '/documentos/caio')), { telefone: '81990000002' }));
      await assertSucceeds(setDoc(doc(db(uid), L('loja1', '/documentos/bia')), { cpf: CPF_BIA, telefone: '81990000003' }));
    }
  });
  it('supervisor, leitura, gerente de outra loja e outra empresa não leem', async () => {
    for (const uid of ['sup_a', 'leit1', 'ger2', 'dono_b', 'desligado']) {
      await assertFails(getDoc(doc(db(uid), L('loja1', '/documentos/ana'))));
      await assertFails(getDocs(collection(db(uid), L('loja1', '/documentos'))));
    }
    await assertFails(getDoc(doc(db(null), L('loja1', '/documentos/ana'))));
  });
  it('só CPF de 11 dígitos e celular de 10 a 13; nada além; loja suspensa não grava', async () => {
    const g = db('ger1');
    await assertFails(setDoc(doc(g, L('loja1', '/documentos/bia')), { telefone: '(81) 99000-0001' }));
    await assertFails(setDoc(doc(g, L('loja1', '/documentos/bia')), { telefone: '123' }));
    await assertFails(setDoc(doc(g, L('loja1', '/documentos/bia')), {}));
    await assertFails(setDoc(doc(g, L('loja1', '/documentos/bia')), { cpf: CPF_BIA, nome: 'Bia' }));
    await assertFails(setDoc(doc(db('ger3'), L('loja3', '/documentos/bia')), { cpf: CPF_BIA }));
    await assertFails(setDoc(doc(db('sup_a'), L('loja1', '/documentos/bia')), { cpf: CPF_BIA }));
  });
});

describe('11b. CPF: as regras conferem como o validador do motor (opcional; se vier, válido)', () => {
  // O documento só é aceito de quem tem cadastro na loja (achado 2.6).
  beforeEach(async () => {
    await amb.withSecurityRulesDisabled(async c => {
      for (const id of ['bia', 'caio']) await setDoc(doc(c.firestore(), L('loja1', `/colaboradores/${id}`)), { ...colaborador, nome: id });
    });
  });
  const grava = (cpf: unknown, uid = 'ger1') => setDoc(doc(db(uid), L('loja1', '/documentos/bia')), { cpf });
  const comPontos = (c: string) => `${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}-${c.slice(9)}`;

  it('aceita CPF válido (inclusive começando com zero) e documento sem CPF', async () => {
    for (const cpf of [CPF_BIA, cpfDeTeste('012345678'), cpfDeTeste('000000001')]) await assertSucceeds(grava(cpf));
    await assertSucceeds(setDoc(doc(db('ger1'), L('loja1', '/documentos/bia')), { telefone: '81990000002' }));
    await assertSucceeds(setDoc(doc(db('dono_a'), L('loja1', '/documentos/bia')), { telefone: '81990000002' }));
  });

  it('recusa dígito verificador errado (cada um dos dois, todos os valores)', async () => {
    for (const pos of [9, 10]) {
      for (let d = 0; d <= 9; d++) {
        if (String(d) === CPF_BIA[pos]) continue;
        await assertFails(grava(CPF_BIA.slice(0, pos) + d + CPF_BIA.slice(pos + 1)));
      }
    }
  });

  it('recusa as 10 sequências de dígito repetido (passam na conta dos dígitos)', async () => {
    for (let d = 0; d <= 9; d++) {
      const repetido = String(d).repeat(11);
      if (d > 0) expect(digitosVerificadoresCpf(repetido.slice(0, 9))).toBe(repetido.slice(9));
      await assertFails(grava(repetido));
    }
  });

  it('recusa CPF com pontos e traço, espaço, letras, tamanho errado, vazio e número', async () => {
    for (const cpf of [comPontos(CPF_BIA), ` ${CPF_BIA}`, `${CPF_BIA.slice(0, 10)}a`, CPF_BIA.slice(1), `${CPF_BIA}0`, '', Number(CPF_BIA), null]) {
      await assertFails(grava(cpf));
    }
  });

  it('atualizar também passa pela conferência', async () => {
    await assertSucceeds(grava(CPF_BIA));
    await assertFails(updateDoc(doc(db('ger1'), L('loja1', '/documentos/bia')), { cpf: '12345678900' }));
    await assertSucceeds(updateDoc(doc(db('ger1'), L('loja1', '/documentos/bia')), { cpf: cpfDeTeste('400500600') }));
  });

  it('300 CPFs sorteados: as regras dizem o mesmo que o validador do motor', async () => {
    let semente = 20261218;
    const sorteio = () => { semente = (semente * 1103515245 + 12345) % 2147483648; return semente; };
    for (let i = 0; i < 300; i++) {
      const base = String(sorteio() % 1_000_000_000).padStart(9, '0');
      // Metade com os dígitos certos, metade com um dígito qualquer.
      const cpf = i % 2 ? cpfDeTeste(base) : base + String(sorteio() % 100).padStart(2, '0');
      if (cpfValido(cpf)) await assertSucceeds(grava(cpf)); else await assertFails(grava(cpf));
    }
  });
});

describe('formato do que o navegador grava', () => {
  it('linha precisa ter 7 dias válidos', async () => {
    const g = db('ger1');
    const caminho = doc(g, L('loja1', `/semanas/${SEMANA}/linhas/ana`));
    await assertFails(setDoc(caminho, { ...linha(2, 'ger1'), dias: linha(2, 'ger1').dias.slice(0, 6) }));
    await assertFails(setDoc(caminho, { ...linha(2, 'ger1'), dias: [...linha(2, 'ger1').dias, { tipo: 'FOLGA', turnoId: '' }] }));
    await assertFails(setDoc(caminho, { ...linha(2, 'ger1'), dias: linha(2, 'ger1').dias.map(() => ({ tipo: 'FERIAS', turnoId: '' })) }));
    await assertFails(setDoc(caminho, { ...linha(2, 'ger1'), extra: true }));
  });
  it('versão sobe de 1 em 1 (avisa quando outro gerente mudou antes) e o autor é quem grava', async () => {
    const g = db('ger1');
    const caminho = doc(g, L('loja1', `/semanas/${SEMANA}/linhas/ana`));
    await assertFails(setDoc(caminho, linha(1, 'ger1'))); // já está na versão 1
    await assertFails(setDoc(caminho, linha(3, 'ger1')));
    await assertFails(setDoc(caminho, linha(2, 'outro')));
    await assertSucceeds(setDoc(caminho, linha(2, 'ger1')));
    await assertFails(setDoc(doc(g, L('loja1', `/semanas/${SEMANA}/linhas/bia`)), linha(2, 'ger1'))); // nova começa em 1
    await assertSucceeds(setDoc(doc(g, L('loja1', `/semanas/${SEMANA}/linhas/bia`)), linha(1, 'ger1')));
  });
  it('colaborador: campos conhecidos e sexo válido', async () => {
    const g = db('ger1');
    await assertFails(setDoc(doc(g, L('loja1', '/colaboradores/x')), { ...colaborador, sexo: 'X' }));
    await assertFails(setDoc(doc(g, L('loja1', '/colaboradores/x')), { ...colaborador, salario: 1000 }));
    // O celular não fica no cadastro, que o supervisor e o papel leitura leem: só em Documentos.
    await assertFails(setDoc(doc(g, L('loja1', '/colaboradores/x')), { ...colaborador, telefone: '81990000001' }));
    await assertFails(setDoc(doc(g, L('loja1', '/colaboradores/x')), { ...colaborador, nome: '' }));
    await assertFails(deleteDoc(doc(g, L('loja1', '/colaboradores/ana'))));
  });
  it('colaborador: tipo fixa ou folguista (sem o campo, é fixa); folguista pode ficar sem setor e sem turno', async () => {
    const g = db('ger1');
    await assertSucceeds(setDoc(doc(g, L('loja1', '/colaboradores/f1')), { ...colaborador, tipo: 'fixa' }));
    await assertSucceeds(setDoc(doc(g, L('loja1', '/colaboradores/f2')), { ...colaborador, tipo: 'folguista', setor: '', turnoPadrao: '' }));
    await assertFails(setDoc(doc(g, L('loja1', '/colaboradores/f3')), { ...colaborador, tipo: 'extra' }));
    await assertFails(setDoc(doc(g, L('loja1', '/colaboradores/f3')), { ...colaborador, tipo: true }));
  });
  it('configuração: só o dono; supervisor e gerente não', async () => {
    const config = { dias: Array.from({ length: 7 }, (_, d) => ({ dia: d, aberto: true, inicio: '08:00', fim: '18:00' })), turnos: [], modo: 'unico', setores: [] };
    await assertSucceeds(setDoc(doc(db('dono_a'), L('loja1', '/config/atual')), config));
    await assertFails(setDoc(doc(db('sup_a'), L('loja1', '/config/atual')), config));
    await assertFails(setDoc(doc(db('ger1'), L('loja1', '/config/atual')), config));
    await assertFails(setDoc(doc(db('dono_a'), L('loja1', '/config/outra')), config));
  });
  it('regras e feriados: só o admin da plataforma grava, e só com as duas etapas', async () => {
    await assertFails(setDoc(doc(db('dono_a'), 'regras/x'), { conjunto: 'x' }));
    await assertFails(setDoc(doc(db('admin', { admin: true }), 'regras/x'), { conjunto: 'x' }));
    await assertFails(setDoc(doc(db('admin', { admin: true }), 'feriados/x'), { ano: 2027 }));
    await assertFails(setDoc(doc(db('dono_a', DUAS_ETAPAS), 'regras/x'), { conjunto: 'x' })); // segundo fator sem ser admin
    await assertSucceeds(setDoc(doc(db('admin', ADMIN), 'regras/x'), { conjunto: 'x' }));
    await assertSucceeds(setDoc(doc(db('admin', ADMIN), 'convencoes/x'), { nome: 'x' }));
    await assertSucceeds(getDoc(doc(db('ger1'), 'feriados/nacional_2026')));
  });
});

describe('10. admin da plataforma: não vê dados de funcionários nem de empresas', () => {
  it('mesmo com as duas etapas, não lê empresa, pessoas, documentos, escalas, publicações nem auditoria', async () => {
    const a = db('admin', ADMIN);
    for (const caminho of ['orgs/A', 'orgs/A/members/ger1', L('loja1'), L('loja1', '/colaboradores/ana'), L('loja1', '/documentos/ana'),
      L('loja1', `/semanas/${SEMANA}`), L('loja1', `/semanas/${SEMANA}/linhas/ana`), L('loja1', '/publicacoes/p1'), L('loja1', '/resumos/' + SEMANA),
      L('loja1', '/envios/e1'), L('loja1', '/ferias/f1'), 'orgs/A/auditoria/a1', 'orgs/A/jornadas/ana_2026-12-14', 'orgs/A/coberturas/c1']) {
      await assertFails(getDoc(doc(a, caminho)));
    }
    await assertFails(getDocs(collection(a, L('loja1', '/colaboradores'))));
    await assertFails(getDocs(collectionGroup(a, 'colaboradores')));
    await assertFails(getDocs(collectionGroup(a, 'documentos')));
    await assertFails(getDocs(collection(a, 'orgs')));
  });
  it('não grava nas empresas', async () => {
    const a = db('admin', ADMIN);
    await assertFails(setDoc(doc(a, L('loja1', '/colaboradores/x')), colaborador));
    await assertFails(updateDoc(doc(a, L('loja1')), { 'assinatura.status': 'ativa' }));
    await assertFails(setDoc(doc(a, 'orgs/A/members/admin'), { uid: 'admin', nome: 'a', email: 'a@x', papel: 'dono', lojas: [], ativo: true }));
  });
  it('assinaturas: ninguém lê nem grava pelo navegador (só o servidor)', async () => {
    for (const quem of [db('admin', ADMIN), db('dono_a'), db('dono_a', DUAS_ETAPAS), db(null)]) {
      await assertFails(getDoc(doc(quem, 'assinaturas/A')));
      await assertFails(setDoc(doc(quem, 'assinaturas/A'), { status: 'isenta' }));
      await assertFails(getDocs(collection(quem, 'assinaturas')));
    }
  });
  it('admins (códigos de recuperação): ninguém lê nem grava pelo navegador, nem o próprio admin', async () => {
    for (const quem of [db('admin', ADMIN), db('admin'), db('dono_a', DUAS_ETAPAS), db(null)]) {
      await assertFails(getDoc(doc(quem, 'admins/admin')));
      await assertFails(setDoc(doc(quem, 'admins/admin'), { codigos: [] }));
      await assertFails(getDocs(collection(quem, 'admins')));
    }
  });
});

describe('configuração: mínimos de setor em dias atípicos', () => {
  const dias = [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: dia < 6, inicio: '08:00', fim: '20:00' }));
  const setores = [{ id: 'cx', nome: 'Caixa', minimo: 1, modoMinimo: 'dia', minimoPorDia: { sab: 3, ter: 0 } }];
  const config = { dias, turnos: [], modo: 'unico', setores };
  const data = (i: number) => ({ data: `2027-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`, nome: `Data ${i}`, minimos: { cx: 4 } });
  const datas = (n: number) => Array.from({ length: n }, (_, i) => data(i));

  it('o dono grava o mínimo por dia da semana e até 60 datas especiais', async () => {
    await assertSucceeds(setDoc(doc(db('dono_a'), L('loja1', '/config/atual')), config));
    await assertSucceeds(setDoc(doc(db('dono_a'), L('loja1', '/config/atual')), { ...config, datasEspeciais: datas(1) }));
    await assertSucceeds(setDoc(doc(db('dono_a'), L('loja1', '/config/atual')), { ...config, datasEspeciais: datas(60) }));
    await assertSucceeds(setDoc(doc(db('dono_a'), L('loja1', '/config/atual')), { ...config, datasEspeciais: [] }));
  });
  it('recusa mais de 60 datas especiais e datas especiais que não são lista', async () => {
    await assertFails(setDoc(doc(db('dono_a'), L('loja1', '/config/atual')), { ...config, datasEspeciais: datas(61) }));
    await assertFails(setDoc(doc(db('dono_a'), L('loja1', '/config/atual')), { ...config, datasEspeciais: { '2027-01-01': 4 } }));
    await assertFails(setDoc(doc(db('dono_a'), L('loja1', '/config/atual')), { ...config, datasEspeciais: 'véspera' }));
  });
  it('gerente, leitura e loja suspensa não gravam datas especiais', async () => {
    await assertFails(setDoc(doc(db('ger1'), L('loja1', '/config/atual')), { ...config, datasEspeciais: datas(1) }));
    await assertFails(setDoc(doc(db('leit1'), L('loja1', '/config/atual')), { ...config, datasEspeciais: datas(1) }));
    await assertFails(setDoc(doc(db('dono_a'), L('loja3', '/config/atual')), { ...config, datasEspeciais: datas(1) }));
  });
});
