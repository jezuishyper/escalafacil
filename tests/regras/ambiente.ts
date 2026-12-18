// Ambiente de teste das regras: emulador com dados de duas empresas.
// Empresa A: loja1 e loja2 ativas, loja3 suspensa. Empresa B: loja1.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { ref, uploadString } from 'firebase/storage';
import { digitosVerificadoresCpf } from '@escalafacil/motor';

const raiz = (arquivo: string) => readFileSync(fileURLToPath(new URL(`../../${arquivo}`, import.meta.url)), 'utf8');

const hostPorta = (variavel: string, padrao: string): { host: string; port: number } => {
  const [host = '127.0.0.1', port = padrao] = (process.env[variavel] ?? `127.0.0.1:${padrao}`).split(':');
  return { host, port: Number(port) };
};

export async function criarAmbiente(): Promise<RulesTestEnvironment> {
  return initializeTestEnvironment({
    projectId: 'demo-escalafacil',
    firestore: { rules: raiz('firestore.rules'), ...hostPorta('FIRESTORE_EMULATOR_HOST', '8080') },
    storage: { rules: raiz('storage.rules'), ...hostPorta('FIREBASE_STORAGE_EMULATOR_HOST', '9199') },
  });
}

const membro = (papel: string, lojas: string[], ativo = true) => ({ nome: papel, email: `${papel}@x.com`, papel, lojas, ativo });
/** CPF válido só para teste: 9 números daqui e os dígitos calculados na hora (nenhum CPF válido escrito). */
export const cpfDeTeste = (base: string): string => base + digitosVerificadoresCpf(base);
export const CPF_ANA = cpfDeTeste('100200300');
export const CPF_BIA = cpfDeTeste('700800900');
export const SEMANA = '2026-12-14';
export const PUBLICADA = '2026-12-07';
const folga = { tipo: 'FOLGA', turnoId: '' };
export const linha = (versao: number, uid: string) => ({
  dias: [{ tipo: 'TURNO', turnoId: 'sh_m' }, folga, folga, folga, folga, folga, folga],
  ausencias: [],
  versao,
  atualizadoPor: uid,
});
export const colaborador = { nome: 'Ana', funcao: 'Caixa', setor: 'sec_1', turnoPadrao: 'sh_m', sexo: 'F', consentimentoWhatsApp: false, ativo: true, historicoLojas: [] };

export async function semear(amb: RulesTestEnvironment): Promise<void> {
  await amb.clearFirestore();
  await amb.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    const set = (caminho: string, dados: object) => setDoc(doc(db, caminho), dados);
    await set('orgs/A', { nome: 'Empresa A', cnpjRaiz: '11111111', modoEquipe: 'independentes' });
    await set('orgs/A/members/dono_a', { ...membro('dono', []), uid: 'dono_a' });
    await set('orgs/A/members/sup_a', { ...membro('supervisor', ['loja1', 'loja2']), uid: 'sup_a' });
    await set('orgs/A/members/ger1', { ...membro('gerente', ['loja1']), uid: 'ger1' });
    await set('orgs/A/members/ger2', { ...membro('gerente', ['loja2']), uid: 'ger2' });
    await set('orgs/A/members/ger3', { ...membro('gerente', ['loja3']), uid: 'ger3' });
    await set('orgs/A/members/leit1', { ...membro('leitura', ['loja1']), uid: 'leit1' });
    await set('orgs/A/members/desligado', { ...membro('gerente', ['loja1'], false), uid: 'desligado' });
    for (const [loja, status] of [['loja1', 'ativa'], ['loja2', 'ativa'], ['loja3', 'suspensa']]) {
      await set(`orgs/A/lojas/${loja}`, { nome: loja, assinatura: { status, plano: 'mensal' } });
      await set(`orgs/A/lojas/${loja}/colaboradores/ana`, colaborador);
      await set(`orgs/A/lojas/${loja}/ferias/f1`, { colaboradorId: 'ana', inicio: '2026-12-21', fim: '2026-12-30', criadaPor: 'ger1' });
      await set(`orgs/A/lojas/${loja}/documentos/ana`, { cpf: CPF_ANA, telefone: '81990000001' });
      await set(`orgs/A/lojas/${loja}/semanas/${SEMANA}`, { status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '' });
      await set(`orgs/A/lojas/${loja}/semanas/${SEMANA}/linhas/ana`, linha(1, 'ger1'));
      await set(`orgs/A/lojas/${loja}/semanas/${PUBLICADA}`, { status: 'publicada', versao: 1, pacoteUsado: 'phase1', publicadaPor: 'servidor' });
      await set(`orgs/A/lojas/${loja}/semanas/${PUBLICADA}/linhas/ana`, linha(1, 'ger1'));
      await set(`orgs/A/lojas/${loja}/resumos/${SEMANA}`, { status: 'rascunho' });
      await set(`orgs/A/lojas/${loja}/publicacoes/p1`, { semana: PUBLICADA });
      await set(`orgs/A/lojas/${loja}/envios/e1`, { quem: 'ger1', tipo: 'loja', canal: 'compartilhar', semana: PUBLICADA, versao: 1 });
    }
    await set('orgs/A/coberturas/c1', { lojaBase: 'loja1', lojaDestino: 'loja2', status: 'pedida' });
    await set('orgs/A/jornadas/ana_2026-12-14', { lojaBase: 'loja1' });
    await set('orgs/A/auditoria/a1', { quem: 'dono_a', oQue: 'teste', lojaId: 'loja1' });
    await set('orgs/B', { nome: 'Empresa B', cnpjRaiz: '22222222', modoEquipe: 'independentes' });
    await set('orgs/B/members/dono_b', { ...membro('dono', []), uid: 'dono_b' });
    await set('orgs/B/lojas/loja1', { nome: 'B1', assinatura: { status: 'ativa', plano: 'mensal' } });
    await set('orgs/B/lojas/loja1/colaboradores/ze', { ...colaborador, nome: 'Zé' });
    await set('regras/2026-12-42h', { conjunto: '2026-12' });
    await set('feriados/nacional_2026', { ano: 2026 });
    await set('assinaturas/A', { status: 'ativa', plano: 'mensal', historico: [] });
    await set('admins/admin', { codigos: [{ hash: 'abc' }], historico: [] });

    const st = ctx.storage();
    await uploadString(ref(st, 'orgs/A/lojas/loja1/pdf/2026-12-14.pdf'), 'pdf');
    await uploadString(ref(st, 'orgs/A/lojas/loja2/pdf/2026-12-14.pdf'), 'pdf');
  });
}
