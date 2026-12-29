import { describe, expect, it } from 'vitest';
import { FERIADOS } from '../../../../scripts/sementes/feriados.js';
import { nomeCurtoDoFeriado } from './nome-do-feriado.js';

describe('nome curto do feriado na coluna estreita', () => {
  it('Ano-Novo no lugar de Confraternização Universal; nome desconhecido fica como está', () => {
    expect(nomeCurtoDoFeriado('Confraternização Universal')).toBe('Ano-Novo');
    expect(nomeCurtoDoFeriado('Dia Nacional de Zumbi e da Consciência Negra')).toBe('Consc. Negra');
    expect(nomeCurtoDoFeriado('Aniversário da cidade')).toBe('Aniversário da cidade');
  });
  it('todo feriado nacional da semente cabe: nenhuma palavra passa de 10 letras', () => {
    const nomes = Object.entries(FERIADOS).filter(([id]) => id.startsWith('nacional')).flatMap(([, f]) => f.lista.map(x => x.nome));
    expect(nomes.length).toBeGreaterThan(8);
    expect(nomes.map(nomeCurtoDoFeriado).flatMap(n => n.split(' ')).filter(p => p.length > 10)).toEqual([]);
  });
});
