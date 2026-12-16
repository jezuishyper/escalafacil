// O motor novo precisa responder exatamente o que o legado respondia (arquivos em __dourados__/).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CENARIOS } from './cenarios.js';
import { executarNoMotor } from './motor-novo.js';

const referencia = (nome: string): unknown =>
  JSON.parse(readFileSync(new URL(`./__dourados__/${nome}.json`, import.meta.url), 'utf8'));

describe('motor novo = legado', () => {
  it.each(CENARIOS.map(c => [c.nome, c] as const))('%s', (nome, c) => {
    const saida = JSON.parse(JSON.stringify(executarNoMotor(c)));
    expect(saida).toEqual(referencia(nome));
  });
});
