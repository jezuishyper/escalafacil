import { describe, expect, it } from 'vitest';
import { codigoAoMudarNome, conferirCodigos, normalizarCodigo, sugerirCodigo } from './codigo-turno.js';

describe('código do turno: sugestão', () => {
  it('usa a 1ª letra do nome quando está livre', () => {
    expect(sugerirCodigo('Abertura', [])).toBe('A');
    expect(sugerirCodigo('  manhã ', [])).toBe('M');
  });

  it('nome curto vira o próprio código (T1 a T4)', () => {
    const usados: string[] = [];
    for (const nome of ['T1', 'T2', 'T3', 'T4']) usados.push(sugerirCodigo(nome, usados));
    expect(usados).toEqual(['T1', 'T2', 'T3', 'T4']);
  });

  it('dois nomes com a mesma letra: iniciais, depois letra e número', () => {
    expect(sugerirCodigo('Tarde longa', ['T'])).toBe('TL');
    expect(sugerirCodigo('Tarde', ['T'])).toBe('T2');
    expect(sugerirCodigo('Tarde', ['T', 'T2'])).toBe('T3');
    expect(sugerirCodigo('Abertura do açougue', ['A'])).toBe('ADA');
  });

  it('sem nome não sugere', () => {
    expect(sugerirCodigo('', [])).toBe('');
    expect(sugerirCodigo(' - ', [])).toBe('');
  });

  it('normaliza: sem acento, maiúsculas, até 3 letras ou números', () => {
    expect(normalizarCodigo('ãb-c9z')).toBe('ABC');
    expect(normalizarCodigo('t 1')).toBe('T1');
  });
});

describe('código do turno: acompanha o nome até ser editado', () => {
  it('código automático muda junto com o nome', () => {
    expect(codigoAoMudarNome({ nome: '', codigo: '' }, 'Fechamento', ['A'])).toBe('F');
    expect(codigoAoMudarNome({ nome: 'Fechamento', codigo: 'F' }, 'Almoço', ['A'])).toBe('A2');
  });

  it('código editado à mão fica como está', () => {
    expect(codigoAoMudarNome({ nome: 'Fechamento', codigo: 'FX' }, 'Noite', [])).toBe('FX');
  });
});

describe('código do turno: conferência antes de salvar', () => {
  it('aceita dois turnos com a mesma letra inicial e códigos diferentes', () => {
    expect(conferirCodigos([
      { nome: 'Tarde', codigo: 'T' },
      { nome: 'Tarde longa', codigo: 'TL' },
      { nome: 'Abertura', codigo: 'A' },
    ])).toEqual([]);
  });

  it('recusa código repetido, falando do código', () => {
    expect(conferirCodigos([{ nome: 'Abertura', codigo: 'A' }, { nome: 'Almoço', codigo: 'a' }]))
      .toEqual(['Os turnos Abertura e Almoço têm o mesmo código "A": mude o código de um deles.']);
  });

  it('recusa código vazio ou fora do formato', () => {
    expect(conferirCodigos([{ nome: 'Abertura', codigo: '' }, { nome: '', codigo: 'AB-1' }, { nome: 'Noite', codigo: 'NOIT' }])).toEqual([
      'Turno Abertura: preencha o código (até 3 letras ou números).',
      'Turno 2: o código "AB-1" deve ter até 3 letras ou números, sem espaço nem acento.',
      'Turno Noite: o código "NOIT" deve ter até 3 letras ou números, sem espaço nem acento.',
    ]);
  });
});
