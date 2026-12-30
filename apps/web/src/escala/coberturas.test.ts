// Quem vem de outra loja cobrir: uma linha por pessoa, com o dia e o turno.
import type { Cobertura } from '@escalafacil/tipos';
import { describe, expect, it } from 'vitest';
import { avisosDeCancelamento, quemVemCobrir } from './coberturas.js';

const cobertura = (c: Partial<Cobertura>): Cobertura => ({
  colaboradorId: 'ana', lojaBase: 'l1', lojaDestino: 'l2', dia: '2027-01-06', turnoId: 'm', setor: 'cx', status: 'aprovada', pedidaPor: 'g2',
  pedidaEm: { seconds: 0, nanoseconds: 0, toDate: () => new Date(0) },
  nome: 'Ana Souza', funcao: 'Caixa', nomeLojaBase: 'Centro', turno: { nome: 'Manhã', inicio: '07:00', fim: '15:20', pausaMin: 60 }, ...c,
});
const SEMANA = '2027-01-03';

describe('avisosDeCancelamento', () => {
  const c = { ...cobertura({ status: 'cancelada', canceladaPor: 'sup' }), id: 'c1' };
  const avisos = (loja: string, uid = 'g1', hoje = SEMANA, vistos: string[] = []) => avisosDeCancelamento([c, { ...c, id: 'c2', status: 'aprovada' }], loja, uid, hoje, vistos).map(x => x.id);
  it('avisa as duas lojas, e só elas', () => {
    expect([avisos('l1'), avisos('l2'), avisos('l3')]).toEqual([['c1'], ['c1'], []]);
  });
  it('some para quem cancelou, para quem já viu e depois que o dia passou', () => {
    expect([avisos('l1', 'sup'), avisos('l1', 'g1', SEMANA, ['c1']), avisos('l1', 'g1', '2027-01-07')]).toEqual([[], [], []]);
  });
});

describe('quemVemCobrir', () => {
  it('junta os dias da mesma pessoa e soma só as horas aprovadas', () => {
    const [p, ...resto] = quemVemCobrir([cobertura({}), cobertura({ dia: '2027-01-09', status: 'pedida' })], SEMANA);
    expect(resto).toEqual([]);
    expect(p).toMatchObject({ nome: 'Ana Souza', funcao: 'Caixa', lojaBase: 'Centro', minutos: 440 });
    expect(p?.dias[3]).toEqual({ turnoId: 'm', turno: 'Manhã', setorId: 'cx', inicio: '07:00', fim: '15:20', pedida: false });
    expect(p?.dias[6]).toMatchObject({ pedida: true });
    expect(p?.dias.filter(Boolean)).toHaveLength(2);
  });
  it('recusada, cancelada e de outra semana ficam de fora', () => {
    expect(quemVemCobrir([cobertura({ status: 'recusada' }), cobertura({ status: 'cancelada' }), cobertura({ dia: '2027-01-10' })], SEMANA)).toEqual([]);
  });
  it('no mesmo dia, a aprovada vale mais que o pedido, em qualquer ordem', () => {
    const duas = [cobertura({}), cobertura({ status: 'pedida' })];
    for (const lista of [duas, [...duas].reverse()]) {
      const [p] = quemVemCobrir(lista, SEMANA);
      expect(p?.dias[3]?.pedida).toBe(false);
      expect(p?.minutos).toBe(440);
    }
  });
  it('cobertura antiga, sem nome gravado, ainda aparece', () => {
    const { nome: _n, turno: _t, nomeLojaBase: _l, ...antiga } = cobertura({});
    expect(quemVemCobrir([antiga], SEMANA)[0]).toMatchObject({ nome: 'Pessoa de outra loja', lojaBase: 'outra loja do grupo', minutos: 0 });
  });
});
