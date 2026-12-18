// Um validador de CPF só, o do motor (packages/motor/src/cpf.ts): a importação e a tela Equipe
// importam de lá e não sobra cópia em nenhum outro lugar do código.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as motor from '@escalafacil/motor';
import { describe, expect, it } from 'vitest';
import * as importacao from './importacao.js';

const raiz = fileURLToPath(new URL('../../../../', import.meta.url));
const ler = (caminho: string) => readFileSync(join(raiz, caminho), 'utf8');

function arquivos(pasta: string): string[] {
  return readdirSync(join(raiz, pasta)).flatMap(nome => {
    const caminho = `${pasta}/${nome}`;
    if (nome === 'node_modules' || nome === 'dist' || nome === 'lib') return [];
    if (statSync(join(raiz, caminho)).isDirectory()) return arquivos(caminho);
    return /\.(ts|mjs|js)$/.test(nome) && !/\.test\.ts$/.test(nome) ? [caminho] : [];
  });
}

describe('CPF: um validador só', () => {
  it('importação e tela Equipe importam cpfValido, normalizarCpf e a mensagem do motor', () => {
    for (const arquivo of ['apps/web/src/equipe/importacao.ts', 'apps/web/src/telas/equipe.ts']) {
      expect(ler(arquivo)).toMatch(/import \{[^}]*\bcpfValido\b[^}]*\bnormalizarCpf\b[^}]*\} from '@escalafacil\/motor'/);
      expect(ler(arquivo)).toContain('MENSAGEM_CPF_INVALIDO');
    }
  });

  it('a importação não tem mais cópia própria do validador', () => {
    expect('cpfValido' in importacao).toBe(false);
    expect(typeof motor.cpfValido).toBe('function');
  });

  it('nenhum outro arquivo do app, das functions ou dos scripts define um validador de CPF', () => {
    const definicoes = ['apps/web/src', 'functions/src', 'scripts', 'packages/motor/src']
      .flatMap(arquivos)
      .filter(a => /(function|const)\s+(cpfValido|digito\b|digitosVerificadores)/i.test(ler(a)))
      .map(a => relative(raiz, join(raiz, a)).replace(/\\/g, '/'));
    expect(definicoes).toEqual(['packages/motor/src/cpf.ts']);
  });
});
