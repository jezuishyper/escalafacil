import type { ConfigLoja, Turno } from '@escalafacil/tipos';
import { describe, expect, it } from 'vitest';
import { normalizar } from '../equipe/importacao.js';
import {
  arrumarSetoresDosTurnos, avisoDeSetoresSemTurno, conferirSetoresDosTurnos, lerSetoresDoTurno, marcarSetorNoTurno, nomesDosSetores,
  pessoasForaDosTurnosDoSetor, setoresSemTurno, turnosDoSetor, turnosParaEscolher, turnosSoDoSetor,
} from './setores-do-turno.js';

const turno = (id: string, setores?: string[]): Turno => ({ id, nome: id.toUpperCase(), codigo: id.toUpperCase(), inicio: '07:00', fim: '15:20', pausaMin: 60, ...(setores ? { setores } : {}) });
const config = (turnos: Turno[]): Pick<ConfigLoja, 'setores' | 'turnos' | 'modo'> => ({
  modo: 'turnos', turnos,
  setores: [{ id: 'cx', nome: 'Caixa', minimo: 1, modoMinimo: 'dia' }, { id: 'ac', nome: 'Açougue', minimo: 1, modoMinimo: 'turno' }, { id: 'fr', nome: 'Frios, queijos', minimo: 1, modoMinimo: 'dia' }],
});
const ids = (l: Turno[]) => l.map(t => t.id);

describe('turno só para alguns setores (tela Loja)', () => {
  it('sem o campo, todos os setores; desmarcar guarda os que ficam, na ordem da loja; marcar todos tira o campo', () => {
    const c = config([turno('t1')]);
    const t = c.turnos[0] as Turno;
    expect(nomesDosSetores(t, c.setores)).toBe('');
    marcarSetorNoTurno(c, t, 'cx', false);
    expect(t.setores).toEqual(['ac', 'fr']);
    marcarSetorNoTurno(c, t, 'ac', false);
    marcarSetorNoTurno(c, t, 'cx', true);
    expect(t.setores).toEqual(['cx', 'fr']);
    expect(nomesDosSetores(t, c.setores)).toBe('Caixa, Frios, queijos');
    marcarSetorNoTurno(c, t, 'ac', true);
    expect(t).not.toHaveProperty('setores');
  });
  it('desmarcar todos não vira "todos" sozinho: a tela pede para escolher antes de salvar', () => {
    const c = config([turno('t1', ['cx'])]);
    marcarSetorNoTurno(c, c.turnos[0] as Turno, 'cx', false);
    expect(c.turnos[0]?.setores).toEqual([]);
    expect(conferirSetoresDosTurnos(c)).toEqual(['Turno T1: marque pelo menos um setor, ou escolha "Todos".']);
    expect(conferirSetoresDosTurnos(config([turno('t1'), turno('t2', ['ac'])]))).toEqual([]);
  });
  it('setor que não existe mais sai da lista; fora do formato, o campo sai', () => {
    const c = config([turno('t1', ['cx', 'apagado']), { ...turno('t2'), setores: 'cx' as unknown as string[] }]);
    arrumarSetoresDosTurnos(c);
    expect(c.turnos[0]?.setores).toEqual(['cx']);
    expect(c.turnos[1]).not.toHaveProperty('setores');
  });
  it('turnos em que o setor é o único (não dá para tirar o setor antes de mudar o turno)', () => {
    const c = config([turno('t1', ['ac']), turno('t2', ['ac', 'cx']), turno('t3')]);
    expect(ids(turnosSoDoSetor(c, 'ac'))).toEqual(['t1']);
    expect(turnosSoDoSetor(c, 'cx')).toEqual([]);
  });
  it('avisa do setor que ficou sem nenhum turno; por turno, ele deixaria de acusar falta', () => {
    const c = config([turno('t1', ['cx', 'fr']), turno('t2', ['cx', 'fr'])]);
    expect(setoresSemTurno(c).map(x => x.id)).toEqual(['ac']);
    expect(avisoDeSetoresSemTurno(c)).toBe('O setor Açougue não está em nenhum turno. Setor com mínimo por turno, sem nenhum turno, deixa de acusar falta.');
    expect(avisoDeSetoresSemTurno(config([turno('t1', ['cx']), turno('t2')]))).toBe('');
  });
});

describe('turnos do setor na Equipe', () => {
  const turnos = [turno('t1'), turno('t2', ['cx']), turno('t3', ['ac', 'cx']), turno('t4', ['cx'])];
  it('oferece só os turnos liberados; sem setor, todos; setor sem nenhum turno, todos (para não ficar sem turno)', () => {
    expect(ids(turnosDoSetor(turnos, 'ac'))).toEqual(['t1', 't3']);
    expect(ids(turnosParaEscolher(turnos, 'ac'))).toEqual(['t1', 't3']);
    expect(ids(turnosParaEscolher(turnos, ''))).toEqual(['t1', 't2', 't3', 't4']);
    expect(ids(turnosParaEscolher([turno('t2', ['cx'])], 'ac'))).toEqual(['t2']);
  });
  it('acha as pessoas ativas cujo turno não é do setor delas (turno arquivado e setor apagado têm outro aviso)', () => {
    const p = (nome: string, setor: string, turnoPadrao: string, ativo = true) => ({ nome, setor, turnoPadrao, ativo });
    const equipe = [p('Ana', 'ac', 't2'), p('Bia', 'ac', 't3'), p('Caio', 'cx', 't2'), p('Davi', 'ac', 't4', false), p('Eva', 'ac', 'arquivado'), p('Fábio', '', 't2')];
    expect(pessoasForaDosTurnosDoSetor(equipe, config(turnos)).map(x => x.nome)).toEqual(['Ana']);
    expect(pessoasForaDosTurnosDoSetor(equipe, config([turno('t2'), turno('t4')]))).toEqual([]);
  });
});

describe('coluna "Setores" da planilha', () => {
  const ler = (texto: string) => lerSetoresDoTurno(texto, config([]).setores, normalizar);
  it('nomes separados por vírgula, ponto e vírgula ou linha, sem ligar para acento e maiúscula', () => {
    expect(ler('caixa, ACOUGUE')).toEqual({ ids: ['cx', 'ac'], desconhecidos: [] });
    expect(ler('Açougue;Caixa')).toEqual({ ids: ['ac', 'cx'], desconhecidos: [] });
    expect(ler('Caixa\nAçougue,')).toEqual({ ids: ['cx', 'ac'], desconhecidos: [] });
  });
  it('em branco ou "Todos" = todos; nome com vírgula é reconhecido; nome desconhecido volta para o erro', () => {
    expect(ler('')).toEqual({ ids: null, desconhecidos: [] });
    expect(ler('Todos')).toEqual({ ids: null, desconhecidos: [] });
    expect(ler('Caixa, Frios, queijos')).toEqual({ ids: ['cx', 'fr'], desconhecidos: [] });
    expect(ler('Caixa, Padaria')).toEqual({ ids: ['cx'], desconhecidos: ['Padaria'] });
  });
});
