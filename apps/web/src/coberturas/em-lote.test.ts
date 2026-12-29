import { describe, expect, it } from 'vitest';
import { aprovarUmaAUma, tituloDoLote } from './em-lote.js';

const motivos = (e: unknown) => [(e as Error).message];

describe('aprovar várias coberturas', () => {
  it('uma por vez, na ordem, contando o andamento', async () => {
    const feitas: string[] = [];
    let juntas = 0;
    const andou: string[] = [];
    const r = await aprovarUmaAUma(['a', 'b', 'c'], async c => {
      expect(++juntas).toBe(1);
      await Promise.resolve();
      juntas--;
      feitas.push(c);
    }, motivos, (v, t) => andou.push(`${v} de ${t}`));
    expect(feitas).toEqual(['a', 'b', 'c']);
    expect(andou).toEqual(['1 de 3', '2 de 3', '3 de 3']);
    expect(tituloDoLote(r)).toBe('3 coberturas aprovadas. As horas já contam nas duas lojas.');
  });
  it('a que o servidor recusa não para as outras e leva o motivo', async () => {
    const r = await aprovarUmaAUma(['a', 'b', 'c'], c => (c === 'b' ? Promise.reject(new Error('Só 9h de descanso.')) : Promise.resolve()), motivos);
    expect(r).toEqual({ aprovadas: ['a', 'c'], naoAprovadas: [{ cobertura: 'b', motivos: ['Só 9h de descanso.'] }] });
    expect(tituloDoLote(r)).toBe('2 coberturas aprovadas, 1 não');
  });
  it('nenhuma aprovada', async () => {
    const nao = () => Promise.reject(new Error('Sem internet.'));
    expect(tituloDoLote(await aprovarUmaAUma(['a'], nao, motivos))).toBe('A cobertura não foi aprovada');
    expect(tituloDoLote(await aprovarUmaAUma(['a', 'b'], nao, motivos))).toBe('Nenhuma das 2 foi aprovada');
  });
});
