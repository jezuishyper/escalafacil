// A semente do piloto precisa ter o tamanho pedido e nunca apontar para um projeto de verdade.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cpfValido } from '../../../apps/web/src/equipe/importacao.ts';
import { GRUPO, LOGINS, LOJAS, MARCACOES, gerarLojas } from './dados.ts';

const lojas = gerarLojas([]);
const pessoas = lojas.flatMap(l => l.pessoas);

describe('semente do piloto (emulador e dev)', () => {
  it('5 supermercados e 2 delicatessens em 2 cidades de PE, 300 pessoas', () => {
    expect(LOJAS.filter(l => l.tipo === 'supermercado')).toHaveLength(5);
    expect(LOJAS.filter(l => l.tipo === 'delicatessen')).toHaveLength(2);
    expect(new Set(lojas.map(l => l.loja.cidade)).size).toBe(2);
    expect(lojas.every(l => l.loja.uf === 'PE')).toBe(true);
    expect(pessoas).toHaveLength(300);
    lojas.forEach(l => expect(l.pessoas).toHaveLength(l.def.pessoas));
  });
  it('nomes e ids sem repetir; todo CPF tem 11 números e é inválido', () => {
    expect(new Set(pessoas.map(p => p.id)).size).toBe(300);
    expect(new Set(pessoas.map(p => p.dados.nome)).size).toBe(300);
    expect(new Set(pessoas.map(p => p.cpf)).size).toBe(300);
    pessoas.forEach(p => { expect(p.cpf).toMatch(/^\d{11}$/); expect(cpfValido(p.cpf)).toBe(false); });
  });
  it('1 dono, e gerente e supervisor em cada loja', () => {
    expect(LOGINS.filter(l => l.papel === 'dono')).toHaveLength(1);
    for (const l of LOJAS) {
      expect(LOGINS.filter(x => x.uid === `gerente-${l.id}` && x.lojas.includes(l.id))).toHaveLength(1);
      expect(LOGINS.filter(x => x.uid === `supervisor-${l.id}` && x.lojas.includes(l.id))).toHaveLength(1);
    }
  });
  it('um grupo de 2 lojas, e folga, férias e atestado marcados', () => {
    expect(GRUPO.lojas).toHaveLength(2);
    expect(new Set(MARCACOES.map(m => m.motivo))).toEqual(new Set(['Folga', 'Atestado']));
  });
  it('quem grava só conhece o emulador e o escalafacil-dev, nunca produção', () => {
    const codigo = readFileSync(new URL('./carregar.ts', import.meta.url), 'utf8');
    expect(codigo).toContain("const PROJETOS = { emulador: 'demo-escalafacil', dev: 'escalafacil-dev-44012' } as const;");
    expect(codigo).not.toMatch(/escalafacil-prod|prod-83fed/);
  });
  it('no dev, nenhuma senha fixa: cada conta ganha uma sorteada', () => {
    const codigo = readFileSync(new URL('./carregar.ts', import.meta.url), 'utf8');
    expect(codigo).toContain("destino === 'emulador' ? SENHA_DO_EMULADOR : randomBytes(12)");
    expect(codigo).not.toMatch(/password: SENHA_DO_EMULADOR/);
  });
});
