// Turno do cadastro que a loja não tem mais (arquivado, apagado ou vazio): a montagem não usa o primeiro
// turno da lista em silêncio. Caso real: Santana, 20/12/2026, rascunho montado com os cadastros ainda na
// "Manhã" arquivada; todos foram para o T1.
import { describe, expect, it } from 'vitest';
import { montarSemana, semTurnoDoCadastro, sugerirCorrecao, validarSemana, type Celula, type EntradaMotor } from '../src/index.js';
import { PACOTE_FASE1 } from './caracterizacao/pacotes.js';

const SEG = '2027-01-04';
const T = (turnoId: string): Celula => ({ tipo: 'TURNO', turnoId });
const F: Celula = { tipo: 'FOLGA', turnoId: '' };

function entrada(o: Partial<EntradaMotor> = {}): EntradaMotor {
  return {
    segunda: SEG, hoje: SEG, pacotes: [PACOTE_FASE1],
    loja: {
      id: 'l', cidadeId: 'gravatá', segmento: 'comercio', modo: 'unico',
      dias: [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: true, inicio: '06:00', fim: '23:00' })),
      turnos: [
        { id: 't1', nome: 'T1', codigo: 'T1', inicio: '09:36', fim: '20:00', pausaMin: 120 },
        { id: 't2', nome: 'T2', codigo: 'T2', inicio: '07:00', fim: '17:24', pausaMin: 120 },
      ],
      setores: [{ id: 'cx', nome: 'Caixa', minimo: 2, modoMinimo: 'dia' }],
    },
    feriados: [],
    colaboradores: [
      { id: 'ana', nome: 'Ana', setorId: 'cx', turnoPadraoId: 't2', sexo: 'F' },
      { id: 'bia', nome: 'Bia', setorId: 'cx', turnoPadraoId: 'manha', sexo: 'F' }, // turno arquivado
      { id: 'caio', nome: 'Caio', setorId: 'cx', turnoPadraoId: '', sexo: 'M' }, // sem turno
      { id: 'zeca', nome: 'Zeca', setorId: '', turnoPadraoId: '', sexo: 'M', folguista: true },
    ],
    semanaAnterior: {}, semanaSeguinte: {}, horasExternas: {},
    semana: {},
    ...o,
  };
}
const turnosDe = (dias: Celula[] = []) => [...new Set(dias.filter(c => c.tipo === 'TURNO').map(c => c.turnoId))];

describe('turno do cadastro que a loja não tem: nunca o primeiro turno em silêncio', () => {
  it('semTurnoDoCadastro lista quem está em turno arquivado ou vazio (o folguista não conta)', () => {
    expect(semTurnoDoCadastro(entrada())).toEqual(['bia', 'caio']);
  });

  it('montar: quem tem o turno é montado nele; quem não tem fica fora (não vai para o T1)', () => {
    const linhas = montarSemana(entrada());
    expect(turnosDe(linhas.ana)).toEqual(['t2']);
    expect(linhas.bia).toBeUndefined();
    expect(linhas.caio).toBeUndefined();
    expect(Object.values(linhas).flat().some(c => c.turnoId === 't1')).toBe(false);
  });

  it('refazer: a linha de quem está sem turno fica como estava, e a de quem tem é refeita no turno dele', () => {
    const velha = [T('manha'), T('manha'), T('manha'), T('manha'), T('manha'), F, F];
    const linhas = montarSemana(entrada({ semana: { bia: velha, ana: [T('t1'), T('t1'), T('t1'), T('t1'), T('t1'), F, F] } }), { manterManual: true });
    expect(linhas.bia).toEqual(velha);
    expect(turnosDe(linhas.ana)).toEqual(['t2']);
  });

  it('corrigir: sem o turno do cadastro, não corrige (não inventa um turno)', () => {
    const e = entrada({ semana: { bia: [T('manha'), T('manha'), T('manha'), T('manha'), T('manha'), T('manha'), F] } });
    expect(validarSemana(e).problemas.some(p => p.colaboradorId === 'bia')).toBe(true);
    const r = sugerirCorrecao(e, 'bia');
    expect(r.corrigiu).toBe(false);
    expect(r.semana.some(c => c.turnoId === 't1' || c.turnoId === 't2')).toBe(false);
  });

  it('com todos os cadastros em turnos que existem, nada muda (como antes)', () => {
    const e = entrada({ colaboradores: entrada().colaboradores.filter(c => c.id === 'ana' || c.folguista) });
    expect(semTurnoDoCadastro(e)).toEqual([]);
    expect(turnosDe(montarSemana(e).ana)).toEqual(['t2']);
  });
});
