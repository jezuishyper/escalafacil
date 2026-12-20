import type { ConfigLoja, Setor } from '@escalafacil/tipos';
import { describe, expect, it } from 'vitest';
import { arrumarDatasEspeciais, conferirMinimosDoDia, mudarMinimoDaData, mudarMinimoDoDia, novaDataEspecial, resumoDosDias, tirarSetorDasDatas } from './minimos-do-dia.js';
import { configParaGravar } from './salvar-config.js';

const config = (): ConfigLoja => ({
  dias: [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: dia < 6, inicio: '07:00', fim: '20:00' })),
  turnos: [{ id: 't1', nome: 'T1', codigo: 'T1', inicio: '09:36', fim: '20:00', pausaMin: 120 }],
  modo: 'unico',
  setores: [{ id: 'cx', nome: 'Caixa', minimo: 1, modoMinimo: 'dia' }, { id: 'ac', nome: 'Açougue', minimo: 1, modoMinimo: 'dia' }],
  feriados: [], turnosArquivados: [], pacoteRegras: '2026-12', anteciparFase40h: false, historico: [],
});

describe('mínimo por dia da semana (tela Loja)', () => {
  it('preenche e tira; sem nenhum dia, o campo sai do setor', () => {
    const s: Setor = { id: 'cx', nome: 'Caixa', minimo: 1, modoMinimo: 'dia' };
    mudarMinimoDoDia(s, 'sab', '3');
    mudarMinimoDoDia(s, 'ter', '0');
    expect(s.minimoPorDia).toEqual({ sab: 3, ter: 0 });
    expect(resumoDosDias(s)).toBe('Ter 0 · Sáb 3');
    mudarMinimoDoDia(s, 'sab', '');
    mudarMinimoDoDia(s, 'ter', ' ');
    expect(s).not.toHaveProperty('minimoPorDia');
    expect(resumoDosDias(s)).toBe('');
  });
  it('confere de 0 a 50', () => {
    const c = config();
    const [cx] = c.setores;
    if (!cx) throw new Error('sem setor');
    mudarMinimoDoDia(cx, 'sab', '51');
    mudarMinimoDoDia(cx, 'dom', '-1');
    expect(conferirMinimosDoDia(c)).toEqual([
      'Setor Caixa, sábado: mínimo entre 0 e 50 pessoas (ou em branco).',
      'Setor Caixa, domingo: mínimo entre 0 e 50 pessoas (ou em branco).',
    ]);
    mudarMinimoDoDia(cx, 'sab', '50');
    mudarMinimoDoDia(cx, 'dom', '0');
    expect(conferirMinimosDoDia(c)).toEqual([]);
  });
});

describe('datas especiais (tela Loja)', () => {
  it('data, nome e mínimo por setor; em branco segue a regra normal', () => {
    const x = novaDataEspecial();
    x.data = '2026-12-24';
    x.nome = 'Véspera de Natal';
    mudarMinimoDaData(x, 'cx', '4');
    mudarMinimoDaData(x, 'ac', '2');
    mudarMinimoDaData(x, 'ac', '');
    expect(x).toEqual({ data: '2026-12-24', nome: 'Véspera de Natal', minimos: { cx: 4 } });
  });
  it('confere data, nome, repetida, mínimos e o máximo de 60', () => {
    const c = config();
    c.datasEspeciais = [
      { data: '', nome: '', minimos: {} },
      { data: '2026-12-24', nome: 'Véspera de Natal', minimos: { cx: 4, ac: 51 } },
      { data: '2026-12-24', nome: 'Outra', minimos: {} },
      { data: '2026-02-30', nome: 'Data que não existe', minimos: {} },
    ];
    expect(conferirMinimosDoDia(c)).toEqual([
      'Data especial 1: escolha a data.',
      'Data especial 1: escreva o nome (ex.: Véspera de Natal).',
      'Data especial Véspera de Natal, Açougue: mínimo entre 0 e 50 pessoas (ou em branco).',
      'Data especial Outra: a data 24/12/2026 já tem outra data especial.',
      'Data especial Data que não existe: escolha a data.',
    ]);
    c.datasEspeciais = Array.from({ length: 61 }, (_, i) => ({ data: `2027-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`, nome: `D${i}`, minimos: {} }));
    expect(conferirMinimosDoDia(c)).toEqual(['No máximo 60 datas especiais. Tire as que já passaram.']);
    c.datasEspeciais = c.datasEspeciais.slice(0, 60);
    expect(conferirMinimosDoDia(c)).toEqual([]);
  });
  it('tirar o setor tira das datas; sem datas, o campo sai e a gravação fica como antes', () => {
    const c = config();
    c.datasEspeciais = [{ data: '2026-12-24', nome: 'Véspera de Natal', minimos: { cx: 4, ac: 2 } }];
    tirarSetorDasDatas(c, 'ac');
    expect(c.datasEspeciais[0]?.minimos).toEqual({ cx: 4 });
    expect(configParaGravar(c).datasEspeciais).toEqual([{ data: '2026-12-24', nome: 'Véspera de Natal', minimos: { cx: 4 } }]);
    c.datasEspeciais = [];
    arrumarDatasEspeciais(c);
    expect(c).not.toHaveProperty('datasEspeciais');
    expect(configParaGravar(c)).toEqual(configParaGravar(config()));
    expect(Object.keys(configParaGravar(config()))).not.toContain('datasEspeciais');
  });
});
