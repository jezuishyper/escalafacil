import type { Celula } from '@escalafacil/motor';
import type { LinhaDaSemana } from '@escalafacil/tipos';
import { describe, expect, it } from 'vitest';
import { Caderno, situacaoNoServidor, type Guardada } from './guardadas.js';

const T: Celula = { tipo: 'TURNO', turnoId: 'm' };
const F: Celula = { tipo: 'FOLGA', turnoId: '' };
const minha = [T, T, T, T, T, F, F];
const outra = [F, T, T, T, T, T, F];

const memoria = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }; };
const g = (x: Partial<Guardada> = {}): Guardada => ({
  id: 'a', org: 'o', loja: 'l', uid: 'ana', quando: 1, situacao: 'enviando', semana: '2026-12-14', colab: 'c1', dias: minha, ausencias: [], versaoVista: 3, ...x,
});
const linha = (x: Partial<LinhaDaSemana>): LinhaDaSemana => ({ dias: minha, ausencias: [], versao: 4, atualizadoPor: 'ana', ...x });

describe('situacaoNoServidor', () => {
  it('confirmada: o servidor tem a versão seguinte, gravada por ela, com os mesmos dias', () => {
    expect(situacaoNoServidor(g(), linha({}), true)).toBe('confirmada');
  });
  it('outra pessoa gravou antes: não entrou (não descarta)', () => {
    expect(situacaoNoServidor(g(), linha({ atualizadoPor: 'bia', dias: outra }), false)).toBe('nao-entrou');
    expect(situacaoNoServidor(g(), linha({ versao: 6, atualizadoPor: 'bia' }), false)).toBe('nao-entrou');
  });
  it('sem internet: continua esperando enquanto está na fila', () => {
    expect(situacaoNoServidor(g(), linha({ versao: 3, atualizadoPor: 'bia', dias: outra }), false)).toBe('esperando');
    expect(situacaoNoServidor(g({ versaoVista: 0 }), undefined, false)).toBe('esperando');
  });
  it('a fila esvaziou e o servidor não tem a mudança: ela se perdeu e aparece como "não entrou"', () => {
    expect(situacaoNoServidor(g(), linha({ versao: 3, atualizadoPor: 'bia', dias: outra }), true)).toBe('nao-entrou');
  });
});

describe('Caderno', () => {
  it('guarda, marca como não entrou e lista por loja e semana', () => {
    const c = new Caderno(memoria(), 'x');
    c.guardar(g());
    c.guardar(g({ id: 'b', colab: 'c2' }));
    c.naoEntrou('a', 'Outra pessoa mudou antes.');
    expect(c.naoEntraram('ana', 'o', 'l', '2026-12-14').map(x => x.id)).toEqual(['a']);
    expect(c.naoEntraram('ana', 'o', 'outra-loja')).toEqual([]);
    expect(c.naoEntraram('bia', 'o', 'l')).toEqual([]);
  });

  it('a mudança mais nova da mesma linha substitui a anterior; confirmar a antiga não apaga a nova', () => {
    const c = new Caderno(memoria(), 'x');
    c.guardar(g({ id: 'a' }));
    c.guardar(g({ id: 'b', versaoVista: 4, dias: outra }));
    c.retirar('a');
    expect(c.listar().map(x => x.id)).toEqual(['b']);
    c.naoEntrou('a', 'velha');
    expect(c.listar()[0]?.situacao).toBe('enviando');
  });

  it('sobrevive a um armazém com lixo', () => {
    const m = memoria();
    m.setItem('x', '{quebrado');
    expect(new Caderno(m, 'x').listar()).toEqual([]);
  });
});
