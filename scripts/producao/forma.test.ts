import { describe, expect, it } from 'vitest';
import { CARIMBO, Falsificador } from './forma.ts';

const pessoa = {
  nome: 'Fulana Inventada', funcao: 'Operadora', setor: 'cx', turnoPadrao: 'sh_1', sexo: 'F', ativo: true, consentimentoWhatsApp: false, tipo: 'folguista',
  historicoLojas: [], domingosSeguidosAntes: 1, semanaDoHistorico: '2026-12-28',
};

describe('Forma dos documentos: mesmos campos e tipos, valores inventados', () => {
  it('mantém os campos, os tipos e o tamanho do texto; nenhum valor real sobra', () => {
    const f = new Falsificador();
    const d = f.valor(pessoa) as typeof pessoa;
    expect(Object.keys(d)).toEqual(Object.keys(pessoa));
    expect(d.nome).toHaveLength(pessoa.nome.length);
    expect(d.nome).not.toBe(pessoa.nome);
    expect([d.tipo, d.ativo, typeof d.domingosSeguidosAntes]).toEqual(['folguista', true, 'number']);
    expect(f.sobras(d)).toEqual([]);
    expect(f.sobras({ ...d, motivo: `foi a ${pessoa.nome}` })).toEqual(['motivo']);
  });
  it('o sexo é trocado, e não conta como sobra quando é igual ao código de um turno', () => {
    const f = new Falsificador();
    const d = f.valor({ turnos: [{ codigo: 'M' }], pessoas: [{ sexo: 'M' }, { sexo: 'M' }, { sexo: '' }] }) as { turnos: { codigo: string }[]; pessoas: { sexo: string }[] };
    expect(d.pessoas.map(p => p.sexo)).toEqual(['F', 'M', '']);
    expect(d.turnos[0]?.codigo).not.toBe('M');
    expect(f.sobras(d)).toEqual([]);
  });
  it('a data muda e continua no mesmo dia da semana; data impossível continua impossível', () => {
    const f = new Falsificador();
    expect(f.data('2026-12-28')).toBe('2027-12-27');
    expect(new Date('2027-12-27T12:00:00Z').getUTCDay()).toBe(1);
    expect(f.data('2026-02-31')).not.toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it('o mesmo id vira sempre o mesmo, no turno, na linha e na chave do mínimo; carimbo vira marca', () => {
    const f = new Falsificador();
    const config = f.valor({ turnos: [{ id: 'sh_1', inicio: '07:00', fim: '15:20', pausaMin: 60, setores: ['cx'] }], setores: [{ id: 'cx', minimo: 3, minimoPorDia: { sab: 4 } }], datasEspeciais: [{ data: '2026-12-24', minimos: { cx: 4 } }] }) as
      { turnos: { id: string; inicio: string; fim: string; pausaMin: number; setores: string[] }[]; setores: { id: string; minimoPorDia: object }[]; datasEspeciais: { minimos: object }[] };
    const celula = f.valor({ tipo: 'TURNO', turnoId: 'sh_1' }) as { tipo: string; turnoId: string };
    expect(celula).toEqual({ tipo: 'TURNO', turnoId: config.turnos[0]?.id });
    expect(config.turnos[0]).toMatchObject({ inicio: '07:05', fim: '15:25', pausaMin: 60, setores: [config.setores[0]?.id] });
    expect(Object.keys(config.datasEspeciais[0]?.minimos ?? {})).toEqual([config.setores[0]?.id]);
    expect(Object.keys(config.setores[0]?.minimoPorDia ?? {})).toEqual(['sab']);
    expect(f.valor({ publicadaEm: { toDate: () => new Date(0) } })).toEqual({ publicadaEm: { [CARIMBO]: true } });
  });
  it('número fora do limite das regras continua fora, e tipo desconhecido para o script', () => {
    const f = new Falsificador();
    expect([-3, 0, 7, 99, 2.5].map(n => f.valor(n, 'domingosSeguidosAntes'))).toEqual([-1, 0, 2, 61, 1.5]);
    expect(() => f.valor(new Map())).toThrow('não conhece');
  });
});
