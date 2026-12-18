// Auditoria antes do prod, frente 6 (configuração): testes das regras no emulador.
// Relatório: docs/auditoria-pre-prod/frente-6.md.
//
// Os testes "ACHADO" reproduzem um problema: passam HOJE, mostrando o acesso que não deveria existir.
// Quando a correção entrar, eles devem ser invertidos (assertSucceeds → assertFails).
import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, setDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { CPF_ANA, criarAmbiente, semear } from './ambiente.js';

let amb: RulesTestEnvironment;
beforeAll(async () => { amb = await criarAmbiente(); });
beforeEach(async () => { await semear(amb); });
afterAll(async () => { await amb.cleanup(); });

/** Conta que alguém criou pelo cadastro aberto do Auth, com o e-mail de outra pessoa: e-mail nunca confirmado. */
const naoConfirmada = (uid: string) => amb.authenticatedContext(uid, { email: 'dono@cliente.com.br', email_verified: false }).firestore();

// O 6.1 foi corrigido no servidor: a conta sem e-mail confirmado fica com o convite pendente (ativo: false) e não o aceita
// (functions/testes/auditoria-config.test.ts, "CORRIGIDO 6.1"). As regras continuam sem olhar email_verified: pôr isso em
// membro() é uma camada a mais, que só entra depois de conferir as contas que já existem no dev (a semente do piloto cria
// contas sem o e-mail confirmado). Este bloco mostra o que as regras sozinhas deixam, se o servidor gravasse o membro ativo.
describe('POR DESENHO 6.1 (parte do banco): as regras não olham se o e-mail da conta foi confirmado; quem fecha é o servidor', () => {
  it('conta sem e-mail confirmado, se fosse gravada ativa como dono, leria equipe e CPF de todas as lojas', async () => {
    // Hoje o servidor não grava esse membro ativo (CORRIGIDO 6.1 nas functions); aqui ele é gravado direto, sem as regras.
    await amb.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), 'orgs/A/members/quem-criou'), {
        uid: 'quem-criou', nome: 'Dono de Verdade', email: 'dono@cliente.com.br', papel: 'dono', lojas: [], ativo: true,
      });
    });
    const db = naoConfirmada('quem-criou');
    await assertSucceeds(getDocs(collection(db, 'orgs/A/lojas/loja1/colaboradores')));
    const documento = await assertSucceeds(getDoc(doc(db, 'orgs/A/lojas/loja1/documentos/ana')));
    if (documento.get('cpf') !== CPF_ANA) throw new Error('esperava ler o CPF');
    await assertSucceeds(getDoc(doc(db, 'orgs/A/lojas/loja2/documentos/ana')));
  });

  it('(OK: a mesma conta, antes de o servidor pô-la na empresa, não lê nada)', async () => {
    const db = naoConfirmada('quem-criou');
    await assertFails(getDoc(doc(db, 'orgs/A')));
    await assertFails(getDocs(collection(db, 'orgs/A/lojas/loja1/colaboradores')));
    await assertFails(getDoc(doc(db, 'orgs/A/lojas/loja1/documentos/ana')));
  });
});
