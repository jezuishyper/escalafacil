import { describe, expect, it } from 'vitest';
import { comandosParaApagar, comparar, lerLista } from './conferir-funcoes.ts';

const f = (id: string, region = 'southamerica-east1') => ({ id, region });
const lista = (r: unknown) => JSON.stringify({ status: 'success', result: r });

describe('Pré-checagem das funções antes do deploy', () => {
  it('função nova no código não impede; função que só o projeto tem impede', () => {
    expect(comparar([f('a')], ['a', 'b'])).toEqual({ sobrando: [], novas: ['b'] });
    expect(comparar([f('a'), f('velha')], ['a'])).toEqual({ sobrando: [f('velha')], novas: [] });
  });
  it('projeto novo, sem função nenhuma, passa', () => {
    expect(comparar(lerLista(lista([])), ['a'])).toEqual({ sobrando: [], novas: ['a'] });
  });
  it('o comando para apagar sai pronto, um por região', () => {
    expect(comandosParaApagar([f('x'), f('y'), f('z', 'us-central1')], 'proj')).toEqual([
      'firebase functions:delete x y --region southamerica-east1 --project proj --force',
      'firebase functions:delete z --region us-central1 --project proj --force',
    ]);
  });
  it('resposta com erro ou incompleta do Firebase para o deploy, em vez de passar como "nenhuma função"', () => {
    expect(() => lerLista('{"status":"error","error":"sem acesso"}')).toThrow('não devolveu');
    expect(() => lerLista('')).toThrow();
    expect(() => lerLista(lista([{ region: 'x' }]))).toThrow('sem nome');
  });
});
