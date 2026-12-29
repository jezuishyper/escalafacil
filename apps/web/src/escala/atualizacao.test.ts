import type { SaidaValidacao } from '@escalafacil/motor';
import type { ConfigLoja } from '@escalafacil/tipos';
import { describe, expect, it } from 'vitest';
import { efeitoDaAtualizacao, oQueMudou } from './atualizacao.js';

const config = (x: Partial<ConfigLoja> = {}): ConfigLoja => ({
  dias: [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: dia < 6, inicio: '07:00', fim: '21:00' })),
  turnos: [{ id: 'm', nome: 'Abertura', codigo: 'A', inicio: '07:00', fim: '16:24', pausaMin: 60 }],
  modo: 'unico', setores: [{ id: 'cx', nome: 'Caixa', minimo: 2, modoMinimo: 'dia' }],
  feriados: [], turnosArquivados: [], pacoteRegras: '', anteciparFase40h: false, historico: [], ...x,
});
const S = '2027-01-04';

describe('oQueMudou', () => {
  it('nada mudou: lista vazia', () => expect(oQueMudou(config(), config(), S)).toEqual([]));
  it('mínimo por dia da semana e datas especiais da semana (retrato sem o campo = nenhuma); data de outra semana não aparece', () => {
    const depois = config({
      setores: [{ id: 'cx', nome: 'Caixa', minimo: 2, modoMinimo: 'dia', minimoPorDia: { sab: 3 } }],
      datasEspeciais: [{ data: '2027-01-07', nome: 'Inventário', minimos: { cx: 4 } }, { data: '2027-02-10', nome: 'Fora', minimos: { cx: 1 } }],
    });
    expect(oQueMudou(config(), depois, S)).toEqual([
      { item: 'Setor Caixa', antes: 'Caixa: 2 por dia', depois: 'Caixa: 2 por dia (Sáb 3)' },
      { item: 'Data especial 07/01', antes: 'não existia', depois: 'Inventário: Caixa 4' },
    ]);
    expect(oQueMudou(depois, depois, S)).toEqual([]);
  });
  it('turno com outro horário, turno que saiu e turno novo', () => {
    const t = config().turnos[0] as ConfigLoja['turnos'][number];
    expect(oQueMudou(config({ turnos: [t, { ...t, id: 'x', nome: 'Meio' }] }), config({ turnos: [{ ...t, inicio: '08:00', fim: '17:24' }, { ...t, id: 'n', nome: 'Noite' }] }), S)).toEqual([
      { item: 'Turno Abertura', antes: 'Abertura, 07:00 às 16:24, 60 min de pausa', depois: 'Abertura, 08:00 às 17:24, 60 min de pausa' },
      { item: 'Turno Meio', antes: 'Meio, 07:00 às 16:24, 60 min de pausa', depois: 'saiu da loja' },
      { item: 'Turno Noite', antes: 'não existia', depois: 'Noite, 07:00 às 16:24, 60 min de pausa' },
    ]);
  });
  it('setores do turno: mostra quem entra e quem sai; setor renomeado não vira mudança no turno', () => {
    const t = config().turnos[0] as ConfigLoja['turnos'][number];
    const setores = [...config().setores, { id: 'ac', nome: 'Açougue', minimo: 1, modoMinimo: 'turno' as const }];
    const antes = config({ setores });
    const depois = config({ setores, turnos: [{ ...t, setores: ['cx'] }] });
    expect(oQueMudou(antes, depois, S)).toEqual([
      { item: 'Turno Abertura', antes: 'Abertura, 07:00 às 16:24, 60 min de pausa, todos os setores', depois: 'Abertura, 07:00 às 16:24, 60 min de pausa, só para Caixa' },
    ]);
    const renomeado = { ...depois, setores: setores.map(x => (x.id === 'cx' ? { ...x, nome: 'Frente' } : x)) };
    expect(oQueMudou(depois, renomeado, S).map(m => m.item)).toEqual(['Setor Caixa']);
    expect(oQueMudou(depois, depois, S)).toEqual([]);
  });
  it('horário da loja, mínimo e feriado; feriado de outra semana não aparece', () => {
    const f = (data: string, regra: 'CLOSED' | 'OPEN_COMP') => ({ id: data, data, nome: 'Aniversário', regra, abrangencia: 'MUNICIPAL' as const });
    const depois = config({
      dias: config().dias.map(d => (d.dia === 5 ? { ...d, aberto: false } : d)),
      setores: [{ id: 'cx', nome: 'Caixa', minimo: 3, modoMinimo: 'dia' }], feriados: [f('2027-01-06', 'CLOSED'), f('2027-02-10', 'CLOSED')],
    });
    expect(oQueMudou(config({ feriados: [f('2027-01-06', 'OPEN_COMP')] }), depois, S)).toEqual([
      { item: 'Loja no sábado', antes: '07:00 às 21:00', depois: 'fechada' },
      { item: 'Setor Caixa', antes: 'Caixa: 2 por dia', depois: 'Caixa: 3 por dia' },
      { item: 'Feriado Aniversário', antes: 'aberta, conta como feriado', depois: 'loja fechada' },
    ]);
  });
});

describe('efeitoDaAtualizacao', () => {
  const saida = (minutos: number, problemas: string[]) => ({
    problemas: problemas.map(mensagem => ({ colaboradorId: 'ana', regra: 'r', mensagem, gravidade: 'bloqueia' })),
    resumo: { porColaborador: { ana: { minutosTrabalhados: minutos }, bia: { minutosTrabalhados: 2400 } } },
  }) as unknown as SaidaValidacao;
  it('mostra só quem muda de horas e só os bloqueios novos', () => {
    expect(efeitoDaAtualizacao(saida(2520, ['velho']), saida(2640, ['velho', 'Seriam 44h na semana.']))).toEqual({
      horas: [{ id: 'ana', antes: '42h', depois: '44h' }], novosBloqueios: ['Seriam 44h na semana.'],
    });
  });
});
