import type { ConfigLoja } from '@escalafacil/tipos';
import { describe, expect, it } from 'vitest';
import { CAMPOS_DA_CONFIG, configParaGravar, configParaSalvar } from './salvar-config.js';

const config = (): ConfigLoja => ({
  dias: Array.from({ length: 7 }, (_, dia) => ({ dia, aberto: dia < 6, inicio: '07:00', fim: '22:00' })),
  turnos: [{ id: 'm', nome: 'Manhã', codigo: 'M', inicio: '07:00', fim: '15:20', pausaMin: 60 }],
  modo: 'unico',
  setores: [{ id: 'cx', nome: 'Caixa', minimo: 2, modoMinimo: 'dia' }],
  feriados: [],
  turnosArquivados: [],
  pacoteRegras: 'clt-2026',
  anteciparFase40h: false,
  historico: [],
});

describe('configuração: grava campo por campo', () => {
  it('um campo a mais no banco fica de fora e o resto vai igual', () => {
    const lida = { ...config(), convencao: 'cct-pe', campoAntigo: true, id: 'atual' } as ConfigLoja;
    const gravar = configParaGravar(lida);
    expect(gravar).toEqual({ ...config(), convencao: 'cct-pe' });
    expect(Object.keys(gravar).every(k => (CAMPOS_DA_CONFIG as readonly string[]).includes(k))).toBe(true);
  });

  it('sem convenção: o campo não vai (nada de undefined)', () => {
    const gravar = configParaGravar(config());
    expect(gravar).not.toHaveProperty('convencao');
    expect(Object.values(gravar)).not.toContain(undefined);
  });

  it('salvar a partir do documento lido com campo a mais: o que vai para o banco não tem o campo', () => {
    const antes = { ...config(), campoAntigo: true } as ConfigLoja;
    const rascunho = JSON.parse(JSON.stringify(antes)) as ConfigLoja;
    const [setor] = rascunho.setores;
    if (!setor) throw new Error('sem setor');
    setor.minimo = 3;
    const gravar = configParaGravar(configParaSalvar(antes, rascunho, '2026-12-18'));
    expect(gravar).not.toHaveProperty('campoAntigo');
    expect(gravar.setores[0]?.minimo).toBe(3);
  });
});
