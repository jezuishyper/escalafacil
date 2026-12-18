import { describe, expect, it } from 'vitest';
import { cpfValido, digitosVerificadoresCpf, MENSAGEM_CPF_INVALIDO, normalizarCpf } from '../src/index.js';

/**
 * Conta feita aqui de novo, de outro jeito (a regra da Receita, passo a passo), para não testar o
 * validador com ele mesmo. Nenhum CPF válido fica escrito no código: todos são calculados na hora.
 */
function cpfDeTeste(base: string): string {
  const dv = (numeros: number[]) => {
    const soma = numeros.reduce((s, n, i) => s + n * (numeros.length + 1 - i), 0);
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  const n = [...base].map(Number);
  const d1 = dv(n);
  const d2 = dv([...n, d1]);
  return `${base}${d1}${d2}`;
}
const BASES = ['100200300', '400500600', '012345678', '987654321', '000000001', '135792468'];
const REPETIDOS = Array.from({ length: 10 }, (_, d) => String(d).repeat(11));

describe('CPF: validador único (packages/motor/src/cpf.ts)', () => {
  it('aceita CPF com os dígitos certos, inclusive começando com zero', () => {
    for (const b of BASES) expect(cpfValido(cpfDeTeste(b))).toBe(true);
  });

  it('a conta dos dígitos bate com a regra da Receita feita de outro jeito', () => {
    for (let i = 0; i < 500; i++) {
      const base = String((i * 7_919_993 + 12_345) % 1_000_000_000).padStart(9, '0');
      expect(base + digitosVerificadoresCpf(base)).toBe(cpfDeTeste(base));
    }
  });

  it('recusa qualquer dígito verificador errado', () => {
    for (const b of BASES) {
      const certo = cpfDeTeste(b);
      for (const pos of [9, 10]) {
        for (let d = 0; d <= 9; d++) {
          if (String(d) === certo[pos]) continue;
          expect(cpfValido(certo.slice(0, pos) + d + certo.slice(pos + 1))).toBe(false);
        }
      }
    }
  });

  it('recusa as 10 sequências de dígito repetido, que passam na conta', () => {
    for (const r of REPETIDOS) {
      expect(cpfDeTeste(r.slice(0, 9))).toBe(r);
      expect(cpfValido(r)).toBe(false);
    }
  });

  it('recusa tamanho errado, letras, pontos e vazio (normalize antes de conferir)', () => {
    const certo = cpfDeTeste('100200300');
    for (const x of ['', certo.slice(1), `${certo}0`, `${certo.slice(0, 10)}a`, `${certo.slice(0, 3)}.${certo.slice(3, 6)}.${certo.slice(6, 9)}-${certo.slice(9)}`, ` ${certo}`]) {
      expect(cpfValido(x)).toBe(false);
    }
  });

  it('normalizarCpf deixa só os números; a mensagem de recusa é uma só', () => {
    const certo = cpfDeTeste('100200300');
    expect(normalizarCpf(` ${certo.slice(0, 3)}.${certo.slice(3, 6)}.${certo.slice(6, 9)}-${certo.slice(9)} `)).toBe(certo);
    expect(normalizarCpf('')).toBe('');
    expect(cpfValido(normalizarCpf(`${certo.slice(0, 3)}.${certo.slice(3, 6)}.${certo.slice(6, 9)}-${certo.slice(9)}`))).toBe(true);
    expect(MENSAGEM_CPF_INVALIDO).toBe('CPF inválido: confira os números.');
  });
});
