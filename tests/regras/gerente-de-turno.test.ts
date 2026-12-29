// Etapa C: gerente de turno (turnosPorLoja no acesso), supervisor na Equipe e "turno pronto". Um teste por caso
// decidido pelo Jezuis em 28/12/2026 (docs/resumos/2026-12-28-plano-escala-por-turno.txt).
import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { possoGravar } from '../../apps/web/src/escala/gerente-de-turno.js';
import type { Celula } from '@escalafacil/motor';
import { CPF_BIA, PUBLICADA, SEMANA, colaborador, criarAmbiente, semear } from './ambiente.js';

const L = 'orgs/A/lojas/loja1';
const LINHA = (id: string, semana = SEMANA) => `${L}/semanas/${semana}/linhas/${id}`;
const PRONTO = (turno: string, semana = SEMANA) => `${L}/semanas/${semana}/turnosProntos/${turno}`;
const t = (turnoId: string): Celula => ({ tipo: 'TURNO', turnoId });
const f: Celula = { tipo: 'FOLGA', turnoId: '' };
const falta: Celula = { tipo: 'AUSENCIA', turnoId: '' };
/** Bia é do T1 e o supervisor a pôs no T2 na quinta (dia 3). */
const DE_BIA = [t('t1'), t('t1'), t('t1'), t('t2'), t('t1'), f, f];
const com = (dias: Celula[], mudancas: Record<number, Celula>) => dias.map((c, d) => mudancas[d] ?? c);

let amb: RulesTestEnvironment;
beforeAll(async () => { amb = await criarAmbiente(); });
beforeEach(async () => {
  await semear(amb);
  await amb.withSecurityRulesDisabled(async c => {
    const b = c.firestore();
    const gerente = (uid: string, turnosPorLoja?: object, extra: object = {}) => setDoc(doc(b, `orgs/A/members/${uid}`), {
      uid, nome: `Gerente ${uid}`, email: `${uid}@x.com`, papel: 'gerente', lojas: ['loja1'], ativo: true, ...(turnosPorLoja ? { turnosPorLoja } : {}), ...extra,
    });
    await gerente('t1', { loja1: ['t1'] });
    await gerente('t1t2', { loja1: ['t1', 't2'] });
    await gerente('vazio', { loja1: [] });
    await gerente('outra', { loja2: ['t1'] }, { lojas: ['loja1', 'loja2'] });
    await gerente('saiu', { loja1: ['t1'] }, { ativo: false });
    const pessoa = (id: string, turnoPadrao: string, extra: object = {}) => setDoc(doc(b, `${L}/colaboradores/${id}`), { ...colaborador, nome: id, turnoPadrao, ...extra });
    await pessoa('bia', 't1');
    await pessoa('caio', 't2');
    await pessoa('livre', '', { tipo: 'folguista' });
    await pessoa('extra1', 't1', { tipo: 'folguista' });
    await pessoa('extra2', 't2', { tipo: 'folguista' });
    await pessoa('semturno', '');
    for (const id of ['bia', 'caio']) await setDoc(doc(b, `${L}/documentos/${id}`), { telefone: '81990000001' });
    await setDoc(doc(b, LINHA('bia')), { dias: DE_BIA, ausencias: [], versao: 1, atualizadoPor: 'x' });
    await setDoc(doc(b, LINHA('caio')), { dias: [t('t2'), t('t2'), t('t2'), t('t2'), t('t2'), f, f], ausencias: [], versao: 1, atualizadoPor: 'x' });
    await setDoc(doc(b, LINHA('livre')), { dias: [t('t2'), f, f, f, f, f, f], ausencias: [], versao: 1, atualizadoPor: 'x' });
  });
});
afterAll(async () => { await amb.cleanup(); });

const db = (uid: string) => amb.authenticatedContext(uid).firestore();
const gravar = (uid: string, id: string, dias: Celula[], versao = 2, semana = SEMANA) =>
  setDoc(doc(db(uid), LINHA(id, semana)), { dias, ausencias: [], versao, atualizadoPor: uid });

describe('Escala: o gerente de turno mexe só nas pessoas e nos turnos dele', () => {
  // [caso, pessoa, linha nova, passa?]. A conta da tela (possoGravar) tem de dar o mesmo que o banco.
  const LINHAS: Record<string, Celula[]> = { bia: DE_BIA, caio: [t('t2'), t('t2'), t('t2'), t('t2'), t('t2'), f, f], livre: [t('t2'), f, f, f, f, f, f] };
  const PESSOAS: Record<string, { turnoPadrao: string; tipo?: string }> = {
    bia: { turnoPadrao: 't1' }, caio: { turnoPadrao: 't2' }, livre: { turnoPadrao: '', tipo: 'folguista' },
    extra1: { turnoPadrao: 't1', tipo: 'folguista' }, extra2: { turnoPadrao: 't2', tipo: 'folguista' }, semturno: { turnoPadrao: '' },
  };
  const casos: [string, string, Celula[], boolean][] = [
    ['pessoa dele: troca folga e trabalho no turno dele, e o dia que o supervisor pôs no T2 fica', 'bia', com(DE_BIA, { 4: f, 5: { ...t('t1'), manual: true } }), true],
    ['pessoa dele: falta ou afastamento', 'bia', com(DE_BIA, { 0: falta }), true],
    ['pessoa dele: tira do T2 (folga)', 'bia', com(DE_BIA, { 3: f }), true],
    ['pessoa dele: traz do T2 para o turno dele', 'bia', com(DE_BIA, { 3: t('t1') }), true],
    ['pessoa dele: põe num turno que não é dele', 'bia', com(DE_BIA, { 5: t('t2') }), false],
    ['pessoa dele: um dia certo e um dia no turno de outro', 'bia', com(DE_BIA, { 4: f, 5: t('t2') }), false],
    ['pessoa de outro turno, nem para trazer para o dele', 'caio', com(LINHAS.caio ?? [], { 0: t('t1') }), false],
    ['pessoa de outro turno, nem folga', 'caio', com(LINHAS.caio ?? [], { 0: f }), false],
    ['folguista sem turno preferido: escala no turno dele', 'livre', com(LINHAS.livre ?? [], { 1: { ...t('t1'), setorId: 'sec_1' } }), true],
    ['folguista sem turno preferido: em turno de outro', 'livre', com(LINHAS.livre ?? [], { 1: t('t2') }), false],
    ['folguista sem turno preferido: tirar do dia em que já está no T2', 'livre', com(LINHAS.livre ?? [], { 0: f }), false],
    ['folguista que prefere o turno dele', 'extra1', [t('t1'), f, f, f, f, f, f], true],
    ['folguista que prefere outro turno', 'extra2', [t('t1'), f, f, f, f, f, f], false],
    ['equipe fixa sem turno no cadastro não é de ninguém', 'semturno', [t('t1'), f, f, f, f, f, f], false],
  ];
  it.each(casos)('%s', async (_nome, id, dias, passa) => {
    const versao = LINHAS[id] ? 2 : 1;
    await (passa ? assertSucceeds : assertFails)(gravar('t1', id, dias, versao));
    expect(possoGravar(PESSOAS[id], LINHAS[id], dias, ['t1'])).toBe(passa);
    // Supervisor, dono e gerente da loja inteira gravam todos estes casos, como sempre.
    await amb.withSecurityRulesDisabled(async c => { const l = LINHAS[id]; const ref = doc(c.firestore(), LINHA(id)); if (l) await setDoc(ref, { dias: l, ausencias: [], versao: 1, atualizadoPor: 'x' }); else await deleteDoc(ref); });
    await assertSucceeds(gravar('ger1', id, dias, versao));
    expect(possoGravar(PESSOAS[id], LINHAS[id], dias, undefined)).toBe(true);
  });
  it('quem cuida de dois turnos passa a pessoa de um para o outro', async () => {
    await assertSucceeds(gravar('t1t2', 'bia', com(DE_BIA, { 0: t('t2'), 3: t('t1') })));
    await assertFails(gravar('t1t2', 'bia', com(DE_BIA, { 0: t('t3') }), 3));
  });
  it('apaga a linha só de quem é do turno dele; folguista sem turno preferido, não', async () => {
    await assertFails(deleteDoc(doc(db('t1'), LINHA('caio'))));
    await assertFails(deleteDoc(doc(db('t1'), LINHA('livre'))));
    await assertSucceeds(deleteDoc(doc(db('t1'), LINHA('bia'))));
  });
  it('lista de turnos vazia ou acesso desligado não mexe em ninguém; turnos só em outra loja = a loja inteira nesta', async () => {
    await assertFails(gravar('vazio', 'bia', com(DE_BIA, { 4: f })));
    await assertFails(gravar('saiu', 'bia', com(DE_BIA, { 4: f })));
    await assertSucceeds(gravar('outra', 'caio', com(LINHAS.caio ?? [], { 0: f })));
  });
  it('não publica pelo banco, não mexe na semana publicada e lê a loja inteira', async () => {
    await assertFails(updateDoc(doc(db('t1'), `${L}/semanas/${SEMANA}`), { status: 'publicada' }));
    await assertFails(updateDoc(doc(db('t1'), `${L}/semanas/${PUBLICADA}`), { status: 'rascunho' }));
    await assertFails(gravar('t1', 'ana', [t('t1'), f, f, f, f, f, f], 2, PUBLICADA));
    await assertSucceeds(getDoc(doc(db('t1'), LINHA('caio'))));
  });
  it('não muda o próprio acesso nem a lista de turnos com gerente (só o servidor grava os dois)', async () => {
    for (const uid of ['t1', 'dono_a', 'sup_a']) {
      await assertFails(updateDoc(doc(db(uid), 'orgs/A/members/t1'), { turnosPorLoja: {} }));
      await assertFails(updateDoc(doc(db(uid), L), { turnosComGerente: [] }));
    }
  });
});

describe('Equipe: gerente de turno e supervisor', () => {
  const cadastro = (uid: string, id: string, dados: object) => setDoc(doc(db(uid), `${L}/colaboradores/${id}`), { ...colaborador, ...dados });
  it('gerente de turno cadastra, edita e desliga só gente do turno dele', async () => {
    await assertSucceeds(cadastro('t1', 'nova', { turnoPadrao: 't1' }));
    await assertSucceeds(cadastro('t1', 'bia', { turnoPadrao: 't1', ativo: false }));
    await assertFails(cadastro('t1', 'nova2', { turnoPadrao: 't2' }));
    await assertFails(cadastro('t1', 'caio', { turnoPadrao: 't2', nome: 'Outro' }));
    await assertFails(cadastro('t1', 'caio', { turnoPadrao: 't1' })); // puxar para o turno dele
    await assertFails(cadastro('t1', 'bia', { turnoPadrao: 't2' })); // mandar para o turno de outro
    await assertFails(cadastro('vazio', 'bia', { turnoPadrao: 't1' }));
  });
  it('quem cuida de dois turnos passa a pessoa de um para o outro', async () => {
    await assertSucceeds(cadastro('t1t2', 'bia', { turnoPadrao: 't2' }));
  });
  it('folguista sem turno preferido: o gerente de turno não edita; o supervisor e o gerente da loja inteira, sim', async () => {
    const livre = { turnoPadrao: '', tipo: 'folguista', nome: 'Livre' };
    await assertFails(cadastro('t1', 'livre', livre));
    await assertFails(cadastro('t1', 'livre', { ...livre, turnoPadrao: 't1' }));
    await assertFails(cadastro('t1', 'novolivre', livre));
    await assertSucceeds(cadastro('sup_a', 'livre', livre));
    await assertSucceeds(cadastro('ger1', 'livre', livre));
  });
  it('CPF e celular: o gerente de turno grava e apaga só os das pessoas dele, também no lote com o cadastro', async () => {
    const documento = (uid: string, id: string) => doc(db(uid), `${L}/documentos/${id}`);
    await assertSucceeds(setDoc(documento('t1', 'bia'), { cpf: CPF_BIA }));
    await assertFails(setDoc(documento('t1', 'caio'), { cpf: CPF_BIA }));
    await assertFails(deleteDoc(documento('t1', 'caio')));
    await assertFails(setDoc(documento('t1', 'livre'), { cpf: CPF_BIA }));
    await assertSucceeds(deleteDoc(documento('t1', 'bia')));
    // Não adianta trocar o turno da pessoa de outro no mesmo lote.
    const b = db('t1');
    const lote = writeBatch(b);
    lote.set(doc(b, `${L}/colaboradores/caio`), { ...colaborador, turnoPadrao: 't1' });
    lote.set(doc(b, `${L}/documentos/caio`), { cpf: CPF_BIA });
    await assertFails(lote.commit());
  });
  it('C2: o gerente de turno lê CPF e celular só das pessoas dele, um por um; nunca a lista nem a busca por CPF', async () => {
    const ler = (uid: string, id: string) => getDoc(doc(db(uid), `${L}/documentos/${id}`));
    const lista = (uid: string) => getDocs(collection(db(uid), `${L}/documentos`));
    const busca = (uid: string) => getDocs(query(collection(db(uid), `${L}/documentos`), where('cpf', '==', CPF_BIA)));
    expect((await assertSucceeds(ler('t1', 'bia'))).data()).toEqual({ telefone: '81990000001' });
    await assertSucceeds(ler('t1', 'extra1')); // do turno dele e sem documento: vazio, sem erro
    await assertSucceeds(ler('t1t2', 'caio'));
    // De outro turno, folguista sem preferência, fixa sem turno e quem não existe.
    for (const id of ['caio', 'extra2', 'livre', 'semturno', 'ninguem']) await assertFails(ler('t1', id));
    for (const uid of ['t1', 't1t2', 'vazio']) { await assertFails(lista(uid)); await assertFails(busca(uid)); }
    for (const uid of ['vazio', 'saiu']) await assertFails(ler(uid, 'bia'));
  });
  it('C2: dono e gerente da loja inteira leem como antes; supervisor, leitura e outra loja, nada', async () => {
    for (const uid of ['dono_a', 'ger1', 'outra']) {
      await assertSucceeds(getDocs(collection(db(uid), `${L}/documentos`)));
      await assertSucceeds(getDoc(doc(db(uid), `${L}/documentos/caio`)));
    }
    for (const uid of ['sup_a', 'leit1', 'ger2', 'dono_b']) {
      await assertFails(getDocs(collection(db(uid), `${L}/documentos`)));
      await assertFails(getDoc(doc(db(uid), `${L}/documentos/bia`)));
    }
  });
  it('C2: a pessoa mudou de turno: quem lia deixa de ler, e o gerente do turno novo passa a ler', async () => {
    await assertSucceeds(cadastro('sup_a', 'bia', { turnoPadrao: 't2' }));
    await assertFails(getDoc(doc(db('t1'), `${L}/documentos/bia`)));
    await assertSucceeds(getDoc(doc(db('t1t2'), `${L}/documentos/bia`)));
  });
  it('supervisor cadastra e edita qualquer um, sem ler nem gravar CPF e celular', async () => {
    await assertSucceeds(cadastro('sup_a', 'nova', { turnoPadrao: 't2' }));
    await assertSucceeds(cadastro('sup_a', 'bia', { turnoPadrao: 't2', ativo: false }));
    await assertFails(getDoc(doc(db('sup_a'), `${L}/documentos/bia`)));
    await assertFails(setDoc(doc(db('sup_a'), `${L}/documentos/bia`), { cpf: CPF_BIA }));
    await assertFails(deleteDoc(doc(db('sup_a'), `${L}/documentos/bia`)));
  });
  it('supervisor não mexe na autorização de WhatsApp: nem liga, nem desliga, nem cria autorizado', async () => {
    await assertFails(cadastro('sup_a', 'nova', { consentimentoWhatsApp: true }));
    await assertFails(cadastro('sup_a', 'bia', { turnoPadrao: 't1', consentimentoWhatsApp: true }));
    await assertSucceeds(cadastro('ger1', 'bia', { turnoPadrao: 't1', consentimentoWhatsApp: true }));
    await assertFails(cadastro('sup_a', 'bia', { turnoPadrao: 't1', consentimentoWhatsApp: false }));
    await assertSucceeds(cadastro('sup_a', 'bia', { turnoPadrao: 't1', consentimentoWhatsApp: true, nome: 'Bia Nova' }));
  });
  it('ninguém além do dono muda a configuração', async () => {
    const config = { dias: [{}, {}, {}, {}, {}, {}, {}], turnos: [], modo: 'unico', setores: [] };
    for (const uid of ['sup_a', 'ger1', 't1', 'leit1']) await assertFails(setDoc(doc(db(uid), `${L}/config/atual`), config));
    await assertSucceeds(setDoc(doc(db('dono_a'), `${L}/config/atual`), config));
  });
});

describe('Turno pronto', () => {
  const NOMES: Record<string, string> = { t1: 'Gerente t1', sup_a: 'supervisor', dono_a: 'dono', ger1: 'gerente', leit1: 'leitura', ger2: 'gerente', saiu: 'Gerente saiu', vazio: 'Gerente vazio' };
  const marca = (uid: string, extra: object = {}) => ({ por: uid, porNome: NOMES[uid], em: serverTimestamp(), versaoDaSemana: 1, linhas: { bia: 1 }, ...extra });
  const marcar = (uid: string, turno: string, extra: object = {}, semana = SEMANA) => setDoc(doc(db(uid), PRONTO(turno, semana)), marca(uid, extra));
  it('o gerente de turno marca, marca de novo e desmarca só o turno dele', async () => {
    await assertSucceeds(marcar('t1', 't1'));
    await assertSucceeds(marcar('t1', 't1', { linhas: { bia: 2 } }));
    await assertFails(marcar('t1', 't2'));
    await assertSucceeds(marcar('sup_a', 't2'));
    await assertFails(deleteDoc(doc(db('t1'), PRONTO('t2'))));
    await assertSucceeds(deleteDoc(doc(db('t1'), PRONTO('t1'))));
  });
  it('dono, supervisor e gerente da loja inteira marcam e desmarcam qualquer turno', async () => {
    for (const uid of ['dono_a', 'sup_a', 'ger1']) {
      await assertSucceeds(marcar(uid, 't2'));
      await assertSucceeds(deleteDoc(doc(db(uid), PRONTO('t2'))));
    }
  });
  it('leitura, outra loja, acesso desligado e lista vazia não marcam; quem é da loja lê', async () => {
    for (const uid of ['leit1', 'ger2', 'saiu', 'vazio']) await assertFails(marcar(uid, 't1'));
    await assertSucceeds(marcar('t1', 't1'));
    for (const uid of ['leit1', 'sup_a', 'ger1']) await assertSucceeds(getDoc(doc(db(uid), PRONTO('t1'))));
    for (const uid of ['ger2', 'dono_b']) await assertFails(getDoc(doc(db(uid), PRONTO('t1'))));
  });
  it('só com o próprio nome, a hora do servidor, a versão atual da semana e os campos certos', async () => {
    await assertFails(marcar('t1', 't1', { por: 'sup_a' }));
    await assertFails(marcar('t1', 't1', { porNome: 'Outra pessoa' }));
    await assertFails(marcar('t1', 't1', { em: new Date('2020-01-01') }));
    await assertFails(marcar('t1', 't1', { versaoDaSemana: 2 }));
    await assertFails(marcar('t1', 't1', { linhas: 'todas' }));
    await assertFails(marcar('t1', 't1', { extra: 1 }));
  });
  it('semana publicada ou loja suspensa não aceitam', async () => {
    await assertFails(marcar('ger1', 't1', {}, PUBLICADA));
    await amb.withSecurityRulesDisabled(async c => { await updateDoc(doc(c.firestore(), L), { 'assinatura.status': 'suspensa' }); });
    await assertFails(marcar('dono_a', 't1'));
  });
});
