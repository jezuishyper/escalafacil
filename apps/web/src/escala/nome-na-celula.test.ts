import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { larguraDaGrade, larguraDoNome, larguraNaCelula, LARGURA_MAXIMA_DA_GRADE } from './nome-na-celula.js';

// Medidos no Chrome, Plus Jakarta Sans 600 (28/12/2026).
const MEDIDOS: Record<string, number> = {
  '09h36–20h': 5.641, '08h36–19h': 5.35, '08h00–18h24': 6.834, '07h00–17h24': 6.68,
  Fechamento: 6.118, Intermediário: 6.513, Atendimento: 6.337, Abertura: 4.278, Manhã: 3.202,
};

describe('Nome do turno numa linha só na grade', () => {
  it('a conta nunca dá menos que a largura real (senão cortaria) nem passa muito dela', () => {
    for (const [nome, real] of Object.entries(MEDIDOS)) {
      expect(larguraDoNome(nome), nome).toBeGreaterThanOrEqual(real);
      expect(larguraDoNome(nome), nome).toBeLessThan(real * 1.08);
    }
  });
  it('acento não muda a largura; letra desconhecida conta como larga', () => {
    expect(larguraDoNome('Manhã')).toBe(larguraDoNome('Manha'));
    expect(larguraDoNome('夜')).toBeGreaterThan(1);
  });
  it('o maior nome da semana dá o mesmo tamanho para todos', () => {
    const grade = larguraDaGrade(['09h36–20h', '08h00–18h24']);
    expect(larguraNaCelula('09h36–20h', grade)).toBe(larguraNaCelula('08h00–18h24', grade));
  });
  it('um nome muito comprido encolhe sozinho, sem encolher os outros', () => {
    const longo = 'Turno da madrugada de domingo';
    const grade = larguraDaGrade(['Manhã', longo]);
    expect(grade).toBe(larguraDoNome('Manhã'));
    expect(Number(larguraNaCelula(longo, grade))).toBeGreaterThan(LARGURA_MAXIMA_DA_GRADE);
  });
  it('sem turno nenhum, a largura é 1 (o CSS divide por ela)', () => {
    expect(larguraDaGrade([])).toBe(1);
    expect(Number(larguraNaCelula(''))).toBe(1);
  });
  it('o CSS não deixa o nome quebrar', () => {
    const css = readFileSync(new URL('../estilo.css', import.meta.url), 'utf8');
    expect(css).toMatch(/\.nome-turno > span \{[^}]*white-space: nowrap/);
    expect(css).toMatch(/\.nome-turno \{[^}]*container-type: inline-size/);
  });
});
