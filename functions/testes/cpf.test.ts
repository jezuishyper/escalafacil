// CPF no servidor. Hoje nenhuma function grava CPF: quem grava é o app (tela Equipe e importação),
// direto na caixa Documentos, e as regras do banco conferem (firestore.rules, cpfValido).
// Se uma function passar a gravar CPF, ela tem de usar o validador único do motor; este teste
// avisa quando isso acontecer sem ele.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cpfValido, digitosVerificadoresCpf, MENSAGEM_CPF_INVALIDO, normalizarCpf } from '@escalafacil/motor';
import { describe, expect, it } from 'vitest';

const pasta = fileURLToPath(new URL('../src/', import.meta.url));
const fontes = readdirSync(pasta, { recursive: true, encoding: 'utf8' })
  .filter(n => n.endsWith('.ts'))
  .map(n => ({ nome: n.replace(/\\/g, '/'), texto: readFileSync(`${pasta}${n}`, 'utf8') }));

describe('CPF no servidor', () => {
  it('nenhuma function grava na caixa Documentos nem mexe em cpf sem o validador do motor', () => {
    const semValidador = fontes
      .filter(f => /\bcpf\b|\/documentos\b/.test(f.texto))
      .filter(f => !/from '@escalafacil\/motor'/.test(f.texto) || !/\bcpfValido\b/.test(f.texto))
      .map(f => f.nome);
    expect(semValidador).toEqual([]);
  });

  it('o validador que as functions usariam é o do motor: recusa inválido, aceita válido, vazio fica de fora', () => {
    const valido = `100200300${digitosVerificadoresCpf('100200300')}`;
    expect(cpfValido(valido)).toBe(true);
    expect(cpfValido(normalizarCpf(`${valido.slice(0, 3)}.${valido.slice(3, 6)}.${valido.slice(6, 9)}-${valido.slice(9)}`))).toBe(true);
    expect(cpfValido(`${valido.slice(0, 10)}${(Number(valido[10]) + 1) % 10}`)).toBe(false);
    expect(cpfValido('11111111111')).toBe(false);
    // Vazio = sem CPF (opcional): quem grava não chama o validador e não grava o campo.
    expect(normalizarCpf('')).toBe('');
    expect(MENSAGEM_CPF_INVALIDO).toBe('CPF inválido: confira os números.');
  });
});
