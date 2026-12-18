// Loja nova em Gravatá (PE), criada como a tela cria (cidadeId = nome da cidade em minúsculas, com acento):
// recebe os feriados nacionais do ano e do seguinte, e os da caixa Feriados com o id exato da cidade.
import { beforeEach, describe, expect, it } from 'vitest';
import { FieldValue } from 'firebase-admin/firestore';
import { criarEmpresa } from '../src/empresa.js';
import { criarLoja } from '../src/lojas.js';
import { FERIADOS } from '../../scripts/sementes/feriados.ts';
import { ctx, ctxAdmin, db, limpar, usuario } from './ambiente.js';

// Como apps/web/src/telas/empresa.ts:85 e admin.ts:47 montam a loja.
const gravata = (nome: string) => ({ nome, cidade: 'Gravatá', cidadeId: 'Gravatá'.trim().toLowerCase(), uf: 'PE', segmento: 'comercio' });
const feriadosDa = async (org: string, loja: string) =>
  ((await db.doc(`orgs/${org}/lojas/${loja}/config/atual`).get()).get('feriados') as { data: string; nome: string; abrangencia: string }[]);

let org = '';
beforeEach(async () => {
  await limpar(); // grava as regras e os feriados da semente (nacionais de 2026 e 2027, pe_2027 e gravatá_2027)
  await usuario('dono');
  ({ org } = await criarEmpresa(ctxAdmin(), {
    nome: 'Supermercado Teste', cnpjRaiz: '12.345.678', loja: gravata('Centro'), dono: { email: 'dono@teste.com', nome: 'dono' },
  }));
  // Dono ativo direto no banco: vale antes e depois do convite pendente (PR #14).
  await db.doc(`orgs/${org}/members/dono`).update({ ativo: true, convitePendente: FieldValue.delete() });
});

describe('feriados de uma loja em Gravatá', () => {
  it('a tela manda cidadeId "gravatá", com acento', () => {
    expect(gravata('x').cidadeId).toBe('gravatá');
  });

  it('loja nova recebe o Natal de 2026 e o Ano-Novo de 2027', async () => {
    const { lojaId } = await criarLoja(ctx('dono'), { org, loja: gravata('Loja 2') });
    const datas = (await feriadosDa(org, lojaId)).map(f => f.data);
    expect(datas).toContain('2026-12-25');
    expect(datas).toContain('2027-01-01');
  });

  it('loja nova recebe todos os feriados da semente: nacionais, de PE e de Gravatá de 2027', async () => {
    const { lojaId } = await criarLoja(ctx('dono'), { org, loja: gravata('Loja 5') });
    const recebidos = (await feriadosDa(org, lojaId)).map(f => `${f.abrangencia} ${f.data} ${f.nome}`);
    const esperados = (['nacional_2027', 'pe_2027', 'gravatá_2027'] as const).flatMap(id => {
      const doc = FERIADOS[id];
      return (doc?.lista ?? []).map(f => `${doc?.abrangencia} ${f.data} ${f.nome}`);
    });
    expect(esperados).toHaveLength(9 + 1 + 4);
    expect(recebidos).toEqual(expect.arrayContaining(esperados));
    expect(recebidos).toContain('ESTADUAL 2027-03-06 Data Magna de Pernambuco');
    expect(recebidos).toContain("MUNICIPAL 2027-07-26 Padroeira Senhora Sant'Ana");
  });

  it('feriado de PE e da cidade só entram se a caixa Feriados tiver pe_{ano} e gravatá_{ano} (com acento)', async () => {
    const um = (data: string, nome: string, abrangencia: 'ESTADUAL' | 'MUNICIPAL') =>
      ({ abrangencia, ano: 2027, lista: [{ data, nome, regraPadrao: 'CLOSED' }] });
    await db.doc('feriados/pe_2027').set(um('2027-03-06', 'Estadual de teste', 'ESTADUAL'));
    await db.doc('feriados/gravatá_2027').set(um('2027-05-10', 'Municipal com acento', 'MUNICIPAL'));
    await db.doc('feriados/gravata_2027').set(um('2027-06-10', 'Municipal sem acento', 'MUNICIPAL'));
    const { lojaId } = await criarLoja(ctx('dono'), { org, loja: gravata('Loja 3') });
    const nomes = (await feriadosDa(org, lojaId)).map(f => f.nome);
    expect(nomes).toContain('Estadual de teste');
    expect(nomes).toContain('Municipal com acento');
    expect(nomes).not.toContain('Municipal sem acento');
  });

  it('feriado gravado depois de a loja existir não chega a ela sozinho', async () => {
    const { lojaId } = await criarLoja(ctx('dono'), { org, loja: gravata('Loja 4') });
    await db.doc('feriados/gravatá_2027').set({ abrangencia: 'MUNICIPAL', ano: 2027, lista: [{ data: '2027-05-10', nome: 'Chegou tarde', regraPadrao: 'CLOSED' }] });
    expect((await feriadosDa(org, lojaId)).map(f => f.nome)).not.toContain('Chegou tarde');
  });
});
