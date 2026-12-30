// Auditoria antes do prod, frente 2 (gravações x regras): testes das regras no emulador.
// Relatório: docs/auditoria-pre-prod/relatorio.md, seção "Frente 2 – Gravações".
//
// Os testes "ACHADO" reproduzem um problema: passam HOJE, mostrando a gravação que não deveria ser
// aceita. Quando a correção entrar, eles devem ser invertidos (assertSucceeds → assertFails).
// Os testes "OK" conferem gravações e apagamentos que já são recusados e que nenhum outro teste cobria.
import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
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
    const dias = [F, T, T, T, T, T, { ...T, ferias: true }];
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
      await assertFails(setDoc(caminho, { ...linha(2, 'ger1'), dias: [F, { ...T, manual: true, setorId }, F, F, F, F, F] }));
    }
    await assertSucceeds(setDoc(caminho, { ...linha(2, 'ger1'), dias: [F, { ...T, manual: true, setorId: 'caixa' }, F, F, F, F, F] }));
  });
  it('(OK: o que o app grava continua passando: turno, folga, ausência e a marca "manual")', async () => {
    const dias = [F, T, { ...T, manual: true }, { tipo: 'AUSENCIA', turnoId: '', manual: false }, F, F, F];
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
    await assertSucceeds(setDoc(doc(g, L('loja1', `/semanas/${SEMANA}/linhas/ana`)), { ...linha(2, 'ger1'), dias: [F, T, T, T, T, T, T] }));
    await assertSucceeds(setDoc(doc(g, L('loja1', '/colaboradores/ana')), { ...colaborador, ativo: true }));
  });
});

describe('CORRIGIDO 2.3 (parte do banco): cadastro e configuração conferem tipo e tamanho, e o pacote de regras fica com o servidor', () => {
  it('cadastro: função como mapa ou com 100 mil letras, setor número, turno lista, contadores e semana tortos são recusados', async () => {
    const g = db('ger1');
    await assertFails(setDoc(doc(g, L('loja1', '/colaboradores/x1')), { ...colaborador, funcao: { a: 1 } }));
    await assertFails(setDoc(doc(g, L('loja1', '/colaboradores/x1')), { ...colaborador, setor: 123 }));
    await assertFails(setDoc(doc(g, L('loja1', '/colaboradores/x1')), { ...colaborador, turnoPadrao: ['manha'] }));
    await assertFails(setDoc(doc(g, L('loja1', '/colaboradores/x2')), { ...colaborador, funcao: 'x'.repeat(100_000) }));
    for (const torto of [{ diasSeguidosAntes: 'muitos' }, { domingosSeguidosAntes: -5 }, { diasSeguidosAntes: 1.5 }, { semanaDoHistorico: 42 }, { semanaDoHistorico: '2026-12-15' }]) {
      await assertFails(setDoc(doc(g, L('loja1', '/colaboradores/x3')), { ...colaborador, ...torto }));
    }
    // O que a tela e a importação gravam continua passando.
    await assertSucceeds(setDoc(doc(g, L('loja1', '/colaboradores/x4')), {
      ...colaborador, funcao: 'x'.repeat(60), diasSeguidosAntes: 3, domingosSeguidosAntes: 0, semanaDoHistorico: SEMANA,
    }));
    await assertSucceeds(setDoc(doc(g, L('loja1', '/colaboradores/x5')), { ...colaborador, semanaDoHistorico: '' }));
  });
  it('configuração: nem o dono troca o pacote de regras, nem grava feriados, histórico ou a antecipação fora do tipo', async () => {
    const dias = Array.from({ length: 7 }, () => ({ abre: '07:00', fecha: '22:00' }));
    const valida = { dias, turnos: [], modo: 'unico', setores: [], feriados: [], pacoteRegras: '2026-12', anteciparFase40h: false, historico: [] };
    await semRegras(d => setDoc(doc(d, L('loja1', '/config/atual')), valida));
    const s = db('dono_a');
    await assertFails(setDoc(doc(s, L('loja1', '/config/atual')), { ...valida, pacoteRegras: 'qualquer-um' }));
    await assertFails(setDoc(doc(s, L('loja1', '/config/atual')), { ...valida, anteciparFase40h: 'sim' }));
    await assertFails(setDoc(doc(s, L('loja1', '/config/atual')), { ...valida, feriados: 'nenhum' }));
    await assertFails(setDoc(doc(s, L('loja1', '/config/atual')), { ...valida, historico: 'apagado' }));
    // Com o mesmo pacote e os tipos certos, grava.
    await assertSucceeds(setDoc(doc(s, L('loja1', '/config/atual')), { ...valida, anteciparFase40h: true }));
    // O conteúdo de cada turno e de cada dia ainda não é conferido nas regras (elas não fazem laço): fica para o servidor.
  });
});

describe('POR DESENHO 2.5 (parte do banco): o dono apaga o grupo mesmo com pedido em aberto; quem segura é o servidor', () => {
  it('dono apaga o grupo com um pedido pendente entre as duas lojas dele', async () => {
    await semRegras(d => setDoc(doc(d, 'orgs/A/grupos/g1'), { nome: 'Grupo', lojas: ['loja1', 'loja2'] }));
    // c1 (ambiente.ts) é um pedido de loja1 para loja2, status "pedida".
    await assertSucceeds(deleteDoc(doc(db('dono_a'), 'orgs/A/grupos/g1')));
    // O servidor não aprova mais esse pedido: functions/testes/auditoria-gravacoes.test.ts, CORRIGIDO 2.5.
  });
});

describe('CORRIGIDO 2.6: o banco não aceita registros soltos (sem a pessoa ou fora do calendário)', () => {
  it('CPF e celular só de quem tem cadastro na loja; cadastro e documento juntos no mesmo lote passam', async () => {
    await assertFails(setDoc(doc(db('ger1'), L('loja1', '/documentos/ninguem')), { telefone: '81990000002' }));
    const g = db('ger1');
    const lote = writeBatch(g);
    lote.set(doc(g, L('loja1', '/colaboradores/nova')), { ...colaborador, nome: 'Nova' });
    lote.set(doc(g, L('loja1', '/documentos/nova')), { telefone: '81990000003' });
    await assertSucceeds(lote.commit());
  });
  it('semana só com o id do domingo em que ela começa (até 26/12/2026, da segunda), e sem linha em semana que não existe', async () => {
    const novo = { status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' };
    for (const id of ['2026-12-15', '0000-99-99', '2027-02-31', '2026-13-07', '2026-12-20', '2026-12-28', '2027-01-04', '2027-01-09']) await assertFails(setDoc(doc(db('ger1'), L('loja1', `/semanas/${id}`)), novo));
    await assertFails(setDoc(doc(db('ger1'), L('loja1', '/semanas/2026-12-15/linhas/ana')), linha(1, 'ger1')));
    for (const id of ['2026-12-21', '2026-12-27', '2027-01-03', '2028-02-27']) await assertSucceeds(setDoc(doc(db('ger1'), L('loja1', `/semanas/${id}`)), novo));
  });
  it('rascunho só com pacoteUsado vazio: quem põe o pacote é o servidor, ao publicar', async () => {
    await assertFails(updateDoc(doc(db('ger1'), L('loja1', `/semanas/${SEMANA}`)), { pacoteUsado: { lixo: true } }));
    await assertFails(setDoc(doc(db('ger1'), L('loja1', '/semanas/2027-01-10')), { status: 'rascunho', versao: 1, pacoteUsado: '2026-12', publicadaPor: '' }));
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
  it('assinaturas, admins, webhookEvents e linksPdf: nem o dono nem o admin com duas etapas leem, gravam ou apagam pelo navegador', async () => {
    for (const c of [db('dono_a'), db('admin', ADMIN)]) {
      // linksPdf/{id}: o que cada link de PDF abre e quem pediu (achado 1.4), só o servidor.
      for (const caminho of ['assinaturas/A', 'admins/admin', 'webhookEvents/e1', 'linksPdf/abc']) {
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
    await assertFails(setDoc(doc(d, L('loja1', '/semanas/2027-02-28')), { status: 'rascunho', versao: 2, pacoteUsado: '', publicadaPor: '' }));
    await assertFails(setDoc(doc(d, L('loja1', '/semanas/2027-02-28')), { status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '', motivoReabertura: 'x' }));
  });
  it('linha: não grava em semana que não existe; leitura e outra loja não apagam', async () => {
    await assertFails(setDoc(doc(db('ger1'), L('loja1', '/semanas/2027-02-28/linhas/ana')), linha(1, 'ger1')));
    await assertFails(deleteDoc(doc(db('leit1'), L('loja1', `/semanas/${SEMANA}/linhas/ana`))));
    await assertFails(deleteDoc(doc(db('ger2'), L('loja1', `/semanas/${SEMANA}/linhas/ana`))));
    await assertFails(deleteDoc(doc(db('ger3'), L('loja3', `/semanas/${SEMANA}/linhas/ana`)))); // loja suspensa
  });
  it('configuração: ninguém apaga; gerente, leitura e loja suspensa não gravam', async () => {
    const config = { dias: Array.from({ length: 7 }, () => ({})), turnos: [], modo: 'unico', setores: [] };
    for (const uid of ['dono_a', 'sup_a']) await assertFails(deleteDoc(doc(db(uid), L('loja1', '/config/atual'))));
    await assertFails(setDoc(doc(db('leit1'), L('loja1', '/config/atual')), config));
    await assertFails(setDoc(doc(db('dono_a'), L('loja3', '/config/atual')), config));
    await assertFails(setDoc(doc(db('dono_a'), L('loja1', '/config/atual')), { ...config, extra: 1 }));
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

// Os campos que entraram depois de 18/12 (#45 a #53), gravados com as regras do #19 (PR 5): um teste para cada.
describe('Campos novos depois de 18/12 com as regras do #19: o banco aceita o que o app grava', () => {
  const dias = Array.from({ length: 7 }, () => ({ abre: '07:00', fecha: '22:00' }));
  const base = { dias, turnos: [], modo: 'unico', setores: [], feriados: [], pacoteRegras: '2026-12', anteciparFase40h: false, historico: [] };
  const turno = { id: 'sh_m', nome: 'Manhã', codigo: 'M', inicio: '07:00', fim: '15:20', pausaMin: 60 };
  const setor = { id: 'sec_1', nome: 'Caixa', minimo: 2, modoMinimo: 'dia' };
  const comConfig = async () => { await semRegras(d => setDoc(doc(d, L('loja1', '/config/atual')), base)); return doc(db('dono_a'), L('loja1', '/config/atual')); };

  it('colaborador folguista (#45): tipo "folguista" sem setor nem turno passa; "fixa" passa; outro tipo não', async () => {
    const g = db('ger1');
    await assertSucceeds(setDoc(doc(g, L('loja1', '/colaboradores/f1')), { ...colaborador, tipo: 'folguista', setor: '', turnoPadrao: '' }));
    await assertSucceeds(setDoc(doc(g, L('loja1', '/colaboradores/f2')), { ...colaborador, tipo: 'fixa' }));
    await assertFails(setDoc(doc(g, L('loja1', '/colaboradores/f3')), { ...colaborador, tipo: 'avulso' }));
  });
  it('setor do dia na linha (#52): o folguista escalado em outro setor grava o setorId do dia', async () => {
    await assertSucceeds(setDoc(doc(db('ger1'), L('loja1', `/semanas/${SEMANA}/linhas/ana`)), { ...linha(2, 'ger1'), dias: [F, { ...T, manual: true, setorId: 'sec_1' }, F, F, F, F, F] }));
  });
  it('mínimo por dia da semana no setor (#46): minimoPorDia dentro do setor passa', async () => {
    await assertSucceeds(setDoc(await comConfig(), { ...base, setores: [{ ...setor, minimoPorDia: { sab: 3, ter: 0 } }] }));
  });
  it('datas especiais (#46): a lista passa até 60; com 61 não', async () => {
    const data = (i: number) => ({ data: `2027-01-${String((i % 28) + 1).padStart(2, '0')}`, nome: `Data ${i}`, minimos: { sec_1: 4 } });
    const ref = await comConfig();
    await assertSucceeds(setDoc(ref, { ...base, datasEspeciais: [data(0)] }));
    await assertSucceeds(setDoc(ref, { ...base, datasEspeciais: Array.from({ length: 60 }, (_, i) => data(i)) }));
    await assertFails(setDoc(ref, { ...base, datasEspeciais: Array.from({ length: 61 }, (_, i) => data(i)) }));
    await assertFails(setDoc(ref, { ...base, datasEspeciais: 'nenhuma' }));
  });
  it('hora da pausa no turno (#51): turno com pausaInicio passa', async () => {
    await assertSucceeds(setDoc(await comConfig(), { ...base, turnos: [{ ...turno, pausaInicio: '11:00' }] }));
  });
  it('tudo junto, como a tela Loja grava depois da 7.6: pausa, mínimo por dia e datas especiais com o mesmo pacote', async () => {
    await assertSucceeds(setDoc(await comConfig(), {
      ...base, anteciparFase40h: true,
      turnos: [{ ...turno, pausaInicio: '11:00' }],
      setores: [{ ...setor, minimoPorDia: { sab: 3 } }],
      datasEspeciais: [{ data: '2026-12-24', nome: 'Véspera de Natal', minimos: { sec_1: 4 } }],
    }));
  });
});

// Os campos que entraram na main desde 21/12 (#54 a #61). O git diff de packages/tipos mostra um campo novo (turno.setores);
// os outros dois já existiam nos tipos e passaram a ser usados pela tela.
describe('Campos em uso desde 21/12 com as regras do #19: o banco aceita o que o app grava', () => {
  const dias = Array.from({ length: 7 }, (_, dia) => ({ dia, aberto: true, inicio: '07:00', fim: '22:00' }));
  const base = { dias, turnos: [], modo: 'turnos', setores: [], feriados: [], turnosArquivados: [], pacoteRegras: '2026-12', anteciparFase40h: false, historico: [] };
  const turno = { id: 'sh_m', nome: 'Manhã', codigo: 'T1', inicio: '07:00', fim: '15:20', pausaMin: 60 };

  it('domingos seguidos antes do sistema (#58): a quantidade e a segunda-feira passam; quantidade fora do formato ou dia que não é segunda, não', async () => {
    const ref = doc(db('ger1'), L('loja1', '/colaboradores/d1'));
    for (const domingosSeguidosAntes of [1, 2, 4]) await assertSucceeds(setDoc(ref, { ...colaborador, tipo: 'fixa', domingosSeguidosAntes, semanaDoHistorico: '2026-12-28' }));
    // "O último antes da primeira escala": quantidade sem a semana.
    await assertSucceeds(setDoc(ref, { ...colaborador, tipo: 'fixa', domingosSeguidosAntes: 1 }));
    // Junto com os dias seguidos, que já estavam no cadastro, e voltando a "nenhum" (os campos saem).
    await assertSucceeds(setDoc(ref, { ...colaborador, tipo: 'fixa', domingosSeguidosAntes: 1, diasSeguidosAntes: 3, semanaDoHistorico: '2026-12-28' }));
    await assertSucceeds(setDoc(ref, { ...colaborador, tipo: 'fixa' }));
    for (const errado of [{ domingosSeguidosAntes: '1' }, { domingosSeguidosAntes: -1 }, { domingosSeguidosAntes: 61 }, { domingosSeguidosAntes: 1, semanaDoHistorico: '2026-12-29' }]) {
      await assertFails(setDoc(ref, { ...colaborador, tipo: 'fixa', ...errado }));
    }
  });
  it('setores do turno (#59): passa no turno, no turno arquivado e no histórico, junto com a hora da pausa', async () => {
    await semRegras(d => setDoc(doc(d, L('loja1', '/config/atual')), base));
    const comSetores = { ...turno, pausaInicio: '11:00', setores: ['sec_1', 'sec_2'] };
    for (const uid of ['dono_a']) {
      const ref = doc(db(uid), L('loja1', '/config/atual'));
      await assertSucceeds(setDoc(ref, { ...base, turnos: [comSetores, { ...turno, id: 'sh_t' }], turnosArquivados: [{ ...comSetores, id: 'sh_x' }], historico: [{ ate: '2026-12-27', dias, turnos: [comSetores], modo: 'turnos' }] }));
    }
    await assertFails(setDoc(doc(db('ger1'), L('loja1', '/config/atual')), { ...base, turnos: [comSetores] }));
  });
  it('turno na cobertura (#61): quem é das lojas do pedido lê o turno; pelo navegador ninguém grava nem troca', async () => {
    await semRegras(d => updateDoc(doc(d, 'orgs/A/coberturas/c1'), { status: 'aprovada', dia: '2026-12-19', turnoId: 'sh_m', setor: 'sec_1', turno: { nome: 'Manhã', inicio: '07:00', fim: '15:20', pausaMin: 60 } }));
    const lidas = await assertSucceeds(getDocs(query(collection(db('ger2'), 'orgs/A/coberturas'), where('lojaDestino', '==', 'loja2'))));
    expect(lidas.docs.map(d => d.data().turnoId)).toEqual(['sh_m']);
    for (const uid of ['dono_a', 'sup_a', 'ger1', 'ger2']) await assertFails(updateDoc(doc(db(uid), 'orgs/A/coberturas/c1'), { turnoId: 'sh_t' }));
  });
});
