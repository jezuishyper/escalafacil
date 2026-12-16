// Testes de caracterização: gravam o que o legado responde hoje (arquivos em __dourados__/).
// O motor novo terá de produzir exatamente o mesmo. Para regravar: npm test -w packages/motor -- caracterizacao -u
import { describe, expect, it } from 'vitest';
import { CENARIOS } from './cenarios.js';
import { executarNoLegado } from './executar.js';

describe('caracterização do legado', () => {
  it.each(CENARIOS.map(c => [c.nome, c] as const))('%s', async (nome, c) => {
    const saida = executarNoLegado(c);
    await expect(JSON.stringify(saida, null, 1) + '\n').toMatchFileSnapshot(`./__dourados__/${nome}.json`);
  });

  it('é determinístico: duas execuções dão o mesmo resultado', () => {
    const [c] = CENARIOS;
    if (!c) throw new Error("Sem cenários.");
    expect(executarNoLegado(c)).toEqual(executarNoLegado(c));
  });
});
