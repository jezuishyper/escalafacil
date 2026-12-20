// Folguista: autônomo, contrato por dia. A montagem não o escala; ele entra só quando o gestor escala.
// Para ele vale só o limite de horas por dia (pelo turno em que foi escalado): 5x2, 42h, 2 folgas,
// domingo, dias seguidos e descanso entre jornadas não se aplicam e não bloqueiam a publicação.
// No dia escalado, ele conta no setor do dia (`setorId` da célula) ou, sem ele, no setor do cadastro.
import { describe, expect, it } from 'vitest';
import { faltasDaSemana, montarSemana, simular, sugerirCorrecao, validarSemana, type Celula, type EntradaMotor } from '../src/index.js';
import { PACOTE_FASE1 } from './caracterizacao/pacotes.js';

const T = (turnoId = 'm', setorId?: string): Celula => ({ tipo: 'TURNO', turnoId, ...(setorId ? { setorId } : {}) });
const F: Celula = { tipo: 'FOLGA', turnoId: '' };
const SEG = '2027-01-04';

function entrada(o: Partial<EntradaMotor> = {}): EntradaMotor {
  return {
    segunda: SEG, hoje: SEG, pacotes: [PACOTE_FASE1],
    loja: {
      id: 'l', cidadeId: 'gravatá', segmento: 'comercio', modo: 'unico',
      dias: [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: true, inicio: '06:00', fim: '23:00' })),
      turnos: [
        { id: 'm', nome: 'Manhã', codigo: 'M', inicio: '07:00', fim: '15:20', pausaMin: 60 }, // 7h20
        { id: 'n', nome: 'Noite', codigo: 'N', inicio: '14:00', fim: '23:00', pausaMin: 60 }, // 8h
        { id: 'l', nome: 'Longo', codigo: 'L', inicio: '06:00', fim: '16:00', pausaMin: 60 }, // 9h: passa de 8h24
      ],
      setores: [{ id: 'cx', nome: 'Caixa', minimo: 2, modoMinimo: 'dia' }, { id: 'ac', nome: 'Açougue', minimo: 1, modoMinimo: 'dia' }],
    },
    feriados: [],
    colaboradores: [
      { id: 'ana', nome: 'Ana', setorId: 'cx', turnoPadraoId: 'm', sexo: 'F' },
      { id: 'bia', nome: 'Bia', setorId: 'cx', turnoPadraoId: 'm', sexo: 'F' },
      { id: 'zeca', nome: 'Zeca', setorId: '', turnoPadraoId: '', sexo: 'M', folguista: true },
      { id: 'lia', nome: 'Lia', setorId: 'cx', turnoPadraoId: 'n', sexo: 'F', folguista: true },
    ],
    semanaAnterior: {}, semanaSeguinte: {}, horasExternas: {},
    semana: {},
    ...o,
  };
}
const regrasDe = (e: EntradaMotor, id: string) => validarSemana(e).problemas.filter(p => p.colaboradorId === id).map(p => `${p.regra}:${p.dia}`);

describe('montagem: o folguista fica fora da semana', () => {
  it('montar a semana não cria linha para o folguista, só para a equipe fixa', () => {
    const linhas = montarSemana(entrada());
    expect(Object.keys(linhas).sort()).toEqual(['ana', 'bia']);
  });

  it('montar só o folguista não escala nada', () => {
    expect(montarSemana(entrada(), { colaboradores: ['zeca'] })).toEqual({});
  });

  it('refazer mantém o folguista que o gestor escalou e conta ele no mínimo', () => {
    const e = entrada({ semana: { zeca: [F, F, F, F, F, F, T('m', 'cx')] } });
    const linhas = montarSemana(e);
    expect(linhas.zeca).toEqual([F, F, F, F, F, F, T('m', 'cx')]);
    // Domingo: o mínimo do caixa (2) já tem o Zeca; só uma das fixas precisa vir.
    expect([linhas.ana?.[6]?.tipo, linhas.bia?.[6]?.tipo].filter(t => t === 'TURNO')).toHaveLength(1);
  });

  it('corrigir a semana de um folguista não o escala em mais dias', () => {
    const r = sugerirCorrecao(entrada({ semana: { zeca: [T('m', 'cx'), F, F, F, F, F, F] } }), 'zeca');
    expect(r.semana.filter(c => c.tipo === 'TURNO')).toHaveLength(1);
  });
});

describe('regras: para o folguista vale só o limite do dia', () => {
  it('7 dias seguidos, 51h20 na semana, domingo e sem folga: nada disso vale para ele', () => {
    const e = entrada({ semana: { zeca: [T('m', 'cx'), T('m', 'cx'), T('m', 'cx'), T('m', 'cx'), T('m', 'cx'), T('m', 'cx'), T('m', 'cx')] } });
    expect(regrasDe(e, 'zeca')).toEqual([]);
    const r = validarSemana(e).resumo.porColaborador.zeca;
    expect(r?.minutosTrabalhados).toBe(7 * 440);
    expect(r?.valido).toBe(true);
  });

  it('a mesma semana numa pessoa fixa quebra a 5x2, as 42h, os dias seguidos e o domingo', () => {
    const e = entrada({ semana: { ana: Array.from({ length: 7 }, () => T('m')) } });
    expect(regrasDe(e, 'ana')).toEqual(expect.arrayContaining(['regime-5x2:null', 'limite-semanal:null', 'dias-seguidos:null']));
  });

  it('descanso entre jornadas não vale: noite e manhã seguidas passam', () => {
    const e = entrada({ semana: { zeca: [T('n', 'cx'), T('m', 'cx'), F, F, F, F, F] } });
    expect(regrasDe(e, 'zeca')).toEqual([]);
    const fixa = entrada({ semana: { ana: [T('n'), T('m'), T('m'), T('m'), T('m'), F, F] } });
    expect(regrasDe(fixa, 'ana')).toContain('descanso-entre-jornadas:1');
  });

  it('turno acima de 8h24 no dia bloqueia (limite do dia, pelo turno escalado)', () => {
    const e = entrada({ semana: { zeca: [F, F, T('l', 'cx'), F, F, F, F] } });
    const p = validarSemana(e).problemas.filter(x => x.colaboradorId === 'zeca');
    expect(p.map(x => [x.regra, x.dia, x.gravidade])).toEqual([['limite-diario', 2, 'bloqueia']]);
    expect(p[0]?.mensagem).toBe('Seriam 9h na quarta. O limite é 8h24 por dia.');
  });

  it('simular escalar o folguista num dia: só o limite do dia aparece como problema novo', () => {
    const e = entrada({ semana: { zeca: [T('m', 'cx'), T('m', 'cx'), T('m', 'cx'), T('m', 'cx'), T('m', 'cx'), T('m', 'cx'), F] } });
    expect(simular(e, 'zeca', [T('m', 'cx'), T('m', 'cx'), T('m', 'cx'), T('m', 'cx'), T('m', 'cx'), T('m', 'cx'), T('m', 'cx')]).problemasNovos).toEqual([]);
    expect(simular(e, 'zeca', [T('m', 'cx'), T('m', 'cx'), T('m', 'cx'), T('m', 'cx'), T('m', 'cx'), T('m', 'cx'), T('l', 'cx')]).problemasNovos.map(x => x.regra)).toEqual(['limite-diario']);
  });

  it('dia com a loja fechada continua valendo para o folguista', () => {
    const e = entrada({ feriados: [{ id: 'f', data: '2027-01-06', nome: 'Feriado', abrangencia: 'MUNICIPAL', regra: 'CLOSED' }], semana: { zeca: [F, F, T('m', 'cx'), F, F, F, F] } });
    expect(regrasDe(e, 'zeca')).toEqual(['feriado-loja-fechada:2']);
  });
});

describe('faltas: o folguista conta no setor do dia', () => {
  const fixas = { ana: [T(), T(), T(), T(), T(), F, F], bia: [T(), T(), T(), T(), F, T(), F] };

  it('escalado no caixa num dia, tapa a falta do caixa naquele dia', () => {
    const antes = faltasDaSemana(entrada({ semana: fixas })).filter(f => f.setorId === 'cx' && f.dia === 4);
    expect(antes).toEqual([{ setorId: 'cx', dia: 4, falta: 1, turnoId: '' }]);
    const depois = faltasDaSemana(entrada({ semana: { ...fixas, zeca: [F, F, F, F, T('m', 'cx'), F, F] } })).filter(f => f.setorId === 'cx' && f.dia === 4);
    expect(depois).toEqual([]);
  });

  it('sem setor do dia na célula, conta no setor do cadastro (Lia é do caixa)', () => {
    const f = faltasDaSemana(entrada({ semana: { ...fixas, lia: [F, F, F, F, T('n'), F, F] } }));
    expect(f.filter(x => x.setorId === 'cx' && x.dia === 4)).toEqual([]);
  });

  it('escalado no açougue, não conta no caixa', () => {
    const f = faltasDaSemana(entrada({ semana: { ...fixas, zeca: [F, F, F, F, T('m', 'ac'), F, F] } }));
    expect(f.filter(x => x.setorId === 'cx' && x.dia === 4)).toHaveLength(1);
  });
});
