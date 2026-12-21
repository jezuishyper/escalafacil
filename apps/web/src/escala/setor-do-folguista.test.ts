import { describe, expect, it } from 'vitest';
import { setorParaEscalar } from './setor-do-folguista.js';

const setores = ['cx', 'ger'];

describe('setor do dia do folguista escalado pelo painel', () => {
  it('sem setor preferido e sem escolha: vazio (a tela pergunta)', () => {
    expect(setorParaEscalar({ setores })).toBe('');
    expect(setorParaEscalar({ preferido: '', setores })).toBe('');
  });
  it('com o preferido, já vem ele; a escolha no painel passa na frente', () => {
    expect(setorParaEscalar({ preferido: 'cx', setores })).toBe('cx');
    expect(setorParaEscalar({ escolhido: 'ger', preferido: 'cx', setores })).toBe('ger');
  });
  it('o setor que o dia já tem vale antes do preferido', () => {
    expect(setorParaEscalar({ doDia: 'ger', preferido: 'cx', setores })).toBe('ger');
  });
  it('setor que não existe mais na loja não vale', () => {
    expect(setorParaEscalar({ preferido: 'apagado', setores })).toBe('');
    expect(setorParaEscalar({ escolhido: 'apagado', doDia: 'cx', setores })).toBe('cx');
  });
});
