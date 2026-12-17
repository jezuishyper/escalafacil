// Visão da semana para a tela: dias da loja e faltas de gente por setor.
import { describe, expect, it } from 'vitest';
import { diasDaSemana, faltasDaSemana, montarSemana, type Celula, type EntradaMotor } from '../src/index.js';
import { PACOTE_FASE1 } from './caracterizacao/pacotes.js';

const T = (turnoId = 'm'): Celula => ({ tipo: 'TURNO', turnoId });
const F: Celula = { tipo: 'FOLGA', turnoId: '' };
const SEG = '2027-01-04';

function entrada(o: Partial<EntradaMotor> = {}): EntradaMotor {
  return {
    segunda: SEG, hoje: SEG, pacotes: [PACOTE_FASE1],
    loja: {
      id: 'l', cidadeId: 'campinas', segmento: 'comercio', modo: 'turnos',
      dias: [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: dia < 6, inicio: '08:00', fim: dia === 5 ? '13:00' : '20:00' })),
      turnos: [
        { id: 'm', nome: 'Manhã', codigo: 'M', inicio: '08:00', fim: '16:20', pausaMin: 60 },
        { id: 't', nome: 'Tarde', codigo: 'T', inicio: '14:00', fim: '20:00', pausaMin: 15 },
      ],
      setores: [{ id: 'cx', nome: 'Caixa', minimo: 2, modoMinimo: 'dia' }, { id: 'ac', nome: 'Açougue', minimo: 1, modoMinimo: 'turno' }],
    },
    feriados: [{ id: 'f', data: '2027-01-06', nome: 'Feriado da cidade', abrangencia: 'MUNICIPAL', cidadeId: 'campinas', regra: 'CLOSED' }],
    colaboradores: [
      { id: 'ana', nome: 'Ana', setorId: 'cx', turnoPadraoId: 'm', sexo: 'F' },
      { id: 'bia', nome: 'Bia', setorId: 'cx', turnoPadraoId: 'm', sexo: 'F' },
      { id: 'caio', nome: 'Caio', setorId: 'ac', turnoPadraoId: 'm', sexo: 'M' },
    ],
    semanaAnterior: {}, semanaSeguinte: {}, horasExternas: {},
    semana: {
      ana: [T(), T(), F, T(), T(), T(), F],
      bia: [T(), F, F, T(), T(), T(), T()],
      caio: [T('m'), T('t'), F, T('m'), T('m'), F, F],
    },
    ...o,
  };
}

describe('diasDaSemana', () => {
  it('marca domingo fechado, feriado com a loja fechada e os turnos que cabem no horário do dia', () => {
    const dias = diasDaSemana(entrada());
    expect(dias.map(d => d.fechado)).toEqual([false, false, true, false, false, false, true]);
    expect(dias[2]?.feriado?.nome).toBe('Feriado da cidade');
    expect(dias[2]?.feriadoQueConta).toBe(false); // fechada: não é "feriado com loja aberta"
    expect(dias[5]?.turnos.map(t => t.id)).toEqual(['m']); // sábado até 13h: a tarde não cabe
    expect(dias[0]?.turnos.map(t => t.id)).toEqual(['m', 't']);
    expect(dias[0]?.modoMinimo).toEqual({ cx: 'dia', ac: 'turno' });
  });
  it('feriado com a loja aberta contando como feriado', () => {
    const e = entrada({ feriados: [{ id: 'f', data: '2027-01-06', nome: 'Aniversário', abrangencia: 'MUNICIPAL', cidadeId: 'campinas', regra: 'OPEN_COMP' }] });
    expect(diasDaSemana(e)[2]).toMatchObject({ fechado: false, feriadoQueConta: true });
  });
});

describe('faltasDaSemana', () => {
  it('mínimo por dia no caixa e por turno no açougue; dias fechados não contam', () => {
    const faltas = faltasDaSemana(entrada());
    expect(faltas).toEqual([
      { setorId: 'cx', dia: 1, falta: 1, turnoId: '' }, // terça: só a Ana
      { setorId: 'ac', dia: 0, falta: 1, turnoId: 't' }, // segunda: ninguém à tarde
      { setorId: 'ac', dia: 1, falta: 1, turnoId: 'm' }, // terça: ninguém de manhã
      { setorId: 'ac', dia: 3, falta: 1, turnoId: 't' },
      { setorId: 'ac', dia: 4, falta: 1, turnoId: 't' },
      { setorId: 'ac', dia: 5, falta: 1, turnoId: 'm' }, // sábado: só a manhã cabe
    ]);
  });
  it('quem vem de outra loja conta no setor, no dia e no turno em que cobre', () => {
    const quemVem = [{ dia: 1, turnoId: 't', setorId: 'cx' }, { dia: 0, turnoId: 't', setorId: 'ac' }, { dia: 3, turnoId: 'm', setorId: 'ac' }];
    expect(faltasDaSemana(entrada({ quemVem }))).toEqual([
      // caixa na terça: fechou o dia. Açougue: a tarde de segunda fechou; a de quinta não (veio para a manhã).
      { setorId: 'ac', dia: 1, falta: 1, turnoId: 'm' },
      { setorId: 'ac', dia: 3, falta: 1, turnoId: 't' },
      { setorId: 'ac', dia: 4, falta: 1, turnoId: 't' },
      { setorId: 'ac', dia: 5, falta: 1, turnoId: 'm' },
    ]);
  });
  it('a montagem já conta com quem vem de outra loja e põe a equipe nos outros dias', () => {
    const so = entrada({ semana: {}, colaboradores: entrada().colaboradores.filter(c => c.id !== 'bia'), feriados: [] });
    so.loja.setores = [{ id: 'cx', nome: 'Caixa', minimo: 1, modoMinimo: 'dia' }];
    so.loja.dias = so.loja.dias.map(d => ({ ...d, fim: '20:00' }));
    const faltas = (quemVem: EntradaMotor['quemVem']) => {
      const e = { ...so, quemVem: quemVem ?? [] };
      return faltasDaSemana({ ...e, semana: montarSemana(e) });
    };
    expect(faltas([])).toHaveLength(1); // seis dias abertos, uma pessoa que trabalha cinco
    for (let dia = 0; dia < 6; dia++) expect(faltas([{ dia, turnoId: 'm', setorId: 'cx' }])).toEqual([]);
  });
  it('loja que não trabalha por turnos conta o mínimo do dia, mesmo com o setor por turno', () => {
    const e = entrada();
    e.loja.modo = 'unico';
    expect(faltasDaSemana(e).filter(f => f.setorId === 'ac').map(f => [f.dia, f.turnoId])).toEqual([[5, '']]);
  });
  it('setor sem ninguém escalado na semana não aparece', () => {
    expect(faltasDaSemana(entrada({ semana: { ana: [T(), T(), F, T(), T(), T(), F] } })).every(f => f.setorId === 'cx')).toBe(true);
  });
});
