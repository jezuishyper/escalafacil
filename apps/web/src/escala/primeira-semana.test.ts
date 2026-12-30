import { describe, expect, it, vi } from 'vitest';
import type { Linhas } from '@escalafacil/motor';
import { comEstaSemana, foiPublicada, primeiraPublicadaDaLoja } from './primeira-semana.js';

const [S1, S2, S3] = ['2027-01-04', '2027-01-11', '2027-01-18'] as const;
const COM: Linhas = { ana: [] };
const linhas = (...com: string[]) => new Map([S1, S2, S3].map(s => [s, com.includes(s) ? COM : {}] as const));

describe('primeira semana publicada', () => {
  it('a reaberta continua contando; o rascunho novo, não', () => {
    expect([null, undefined].map(foiPublicada)).toEqual([false, false]);
    expect(foiPublicada({ status: 'rascunho', versao: 1 })).toBe(false);
    expect(foiPublicada({ status: 'publicada', versao: 1 })).toBe(true);
    expect(foiPublicada({ status: 'rascunho', versao: 2 })).toBe(true);
  });

  it('sem rascunho antes da publicada mais antiga por perto, não busca a publicação', async () => {
    const buscar = vi.fn(() => Promise.resolve(null));
    expect(await primeiraPublicadaDaLoja(linhas(S2, S3), [S3, S2], buscar)).toBe(S2);
    expect(buscar).not.toHaveBeenCalled();
  });

  it('com rascunho antes dela, ou sem publicada por perto, vale a publicação mais antiga da loja', async () => {
    expect(await primeiraPublicadaDaLoja(linhas(S1, S2), [S2], () => Promise.resolve('2026-10-05'))).toBe('2026-10-05');
    expect(await primeiraPublicadaDaLoja(linhas(S1), [], () => Promise.resolve('2026-10-05'))).toBe('2026-10-05');
    expect(await primeiraPublicadaDaLoja(linhas(S1), [], () => Promise.resolve(null))).toBeNull();
    // O aparelho sem internet pode ter guardado só uma publicação mais nova: vale a mais antiga das duas.
    expect(await primeiraPublicadaDaLoja(linhas(S1, S2), [S2], () => Promise.resolve(S3))).toBe(S2);
  });

  it('sem dar para saber (sem internet), não inventa: undefined, e o motor conta tudo', async () => {
    expect(await primeiraPublicadaDaLoja(linhas(S1, S2), [S2], () => Promise.resolve(undefined))).toBeUndefined();
  });

  it('publicada com a tela aberta, a semana da tela já é a primeira', () => {
    const publicada = { status: 'publicada', versao: 1 } as const;
    expect(comEstaSemana(null, S2, { status: 'rascunho', versao: 1 })).toBeNull();
    expect(comEstaSemana(null, S2, publicada)).toBe(S2);
    expect(comEstaSemana(S3, S2, publicada)).toBe(S2);
    expect(comEstaSemana(S1, S2, publicada)).toBe(S1);
    expect(comEstaSemana(undefined, S2, publicada)).toBeUndefined();
  });
});
